// All Ads Manager — read-only Rediprofiles catalogue.
// The supplier key is read only from Netlify server-side environment variables.
const json = (statusCode, body) => ({
  statusCode,
  headers: {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  },
  body: JSON.stringify(body)
});

export async function handler(event) {
  if (event.httpMethod !== "GET") {
    return json(405, { ok: false, error: "Method not allowed." });
  }

  const token=String(event.queryStringParameters?.token||'');
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(token))return json(401,{ok:false,error:'Please sign in again.'});
  const supabaseUrl=String(process.env.SUPABASE_URL||'').replace(/\/$/,'');
  const serviceKey=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!supabaseUrl||!serviceKey)return json(503,{ok:false,error:'The account catalogue is temporarily unavailable.'});
  const sessionHeaders={apikey:serviceKey,...(serviceKey.startsWith('sb_secret_')?{}:{Authorization:`Bearer ${serviceKey}`})};
  const expires=encodeURIComponent(new Date().toISOString());
  const sessionUrl=supabaseUrl+'/rest/v1/';
  const [customerSession,adminSession]=await Promise.all([
    fetch(sessionUrl+'customer_sessions?select=token&token=eq.'+encodeURIComponent(token)+'&expires_at=gt.'+expires+'&limit=1',{headers:sessionHeaders,cache:'no-store'}),
    fetch(sessionUrl+'admin_sessions?select=token&token=eq.'+encodeURIComponent(token)+'&expires_at=gt.'+expires+'&limit=1',{headers:sessionHeaders,cache:'no-store'})
  ]);
  if(!customerSession.ok||!adminSession.ok)return json(503,{ok:false,error:'Could not verify your account session. Please try again.'});
  const [customerRows,adminRows]=await Promise.all([customerSession.json(),adminSession.json()]);
  if(!Array.isArray(customerRows)||!Array.isArray(adminRows)||(!customerRows.length&&!adminRows.length))return json(401,{ok:false,error:'Your session has expired. Please sign in again.'});

  const apiKey = process.env.REDIPROFILES_API_KEY;
  if (!apiKey) {
    return json(503, {
      ok: false,
      error: "The social account service is not connected yet. Check the private All Ads Manager service settings."
    });
  }

  function isEmailAccount(item) {
  const text = [item.category_name, item.category?.name, item.category, item.type, item.name, item.description]
    .filter(Boolean).join(" ").toLowerCase();
  return /\b(email|mailbox|hotmail|gmail|yahoo|gmx|mail\.com|rambler)\b/.test(text);
}

const base = "https://rediprofiles.com/api/v1";
  const options = {
    method: "GET",
    headers: {
      "X-API-Key": apiKey,
      "X-Currency": "NGN",
      "Accept": "application/json"
    },
    signal: AbortSignal.timeout(15000)
  };

  try {
    const [servicesResponse, categoriesResponse] = await Promise.all([
      fetch(`${base}/services/?currency=ngn`, options),
      fetch(`${base}/categories/`, options)
    ]);

    const servicesPayload = await servicesResponse.json().catch(() => null);
    const categoriesPayload = await categoriesResponse.json().catch(() => null);

    if (!servicesResponse.ok) {
      return json(servicesResponse.status, {
        ok: false,
        error: servicesResponse.status === 401 || servicesResponse.status === 403
          ? "The social account service rejected its private connection key."
          : "The social account service could not return the catalogue."
      });
    }

    const services = Array.isArray(servicesPayload)
      ? servicesPayload
      : Array.isArray(servicesPayload?.services)
        ? servicesPayload.services
        : Array.isArray(servicesPayload?.results)
          ? servicesPayload.results
          : [];

    const categories = categoriesResponse.ok
      ? (Array.isArray(categoriesPayload)
          ? categoriesPayload
          : Array.isArray(categoriesPayload?.categories)
            ? categoriesPayload.categories
            : [])
      : [];

    // Keep catalogue display identical to the amount charged by rediprofiles-order.mjs.
    // Social accounts and VPN: +₦700. Email accounts: no added markup.
    const pricedServices = services.map(item => {
      const supplierValue = item.price_ngn ?? (String(item.currency || "").toUpperCase() === "NGN" ? item.price : null);
      const supplierPrice = Number(supplierValue);
      if (!Number.isFinite(supplierPrice) || supplierPrice <= 0) return item;
      return {
        ...item,
        supplier_price_ngn: supplierPrice,
        customer_price_ngn: Math.round((supplierPrice + (isEmailAccount(item) ? 0 : 700)) * 100) / 100
      };
    });

    return json(200, {
      ok: true,
      services: pricedServices,
      categories,
      currency: "NGN",
      pricing_rule: "social accounts/VPN: supplier price + ₦700; email accounts: supplier price",
      count: pricedServices.length
    });
  } catch (error) {
    return json(502, {
      ok: false,
      error: "Could not reach the social account service. Please try again shortly."
    });
  }
}
