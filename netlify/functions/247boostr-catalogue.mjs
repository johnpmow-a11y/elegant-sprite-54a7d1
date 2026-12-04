import { boostr, json, accountMarkup, growthMarkup, naira } from './_247boostr.mjs';

const list = value => Array.isArray(value) ? value : [];
async function validAdmin(token) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(token)) return false;
  const base = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) throw new Error('Supabase server configuration is missing.');
  const response = await fetch(`${base}/rest/v1/admin_sessions?select=token&token=eq.${encodeURIComponent(token)}&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&limit=1`, { headers: { apikey: key, ...(key.startsWith('sb_secret_') ? {} : { Authorization: `Bearer ${key}` }) } });
  if (!response.ok) throw new Error('Could not verify administrator session.');
  const rows = await response.json().catch(() => []);
  return Array.isArray(rows) && rows.length === 1;
}
const stockOf = item => {
  const raw = item.available ?? item.stock ?? item.quantity_in_stock ?? item.count;
  if (raw === undefined || raw === null || raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.max(0, n) : null;
};
const platformOf = (item,categoryMap) => { const raw=String(item.platform||item.category_name||item.category?.name||item.category||categoryMap.get(String(item.category_id||''))||'').trim(); if(raw)return raw; const title=String(item.title||item.name||'').toLowerCase(); return ['Instagram','TikTok','YouTube','Facebook','Twitter/X','Gmail','Outlook','Telegram'].find(x=>title.includes(x.toLowerCase()))||'Social media account'; };

export async function handler(event) {
  if (event.httpMethod !== 'GET') return json(405, { ok: false, error: 'Method not allowed.' });
  try {
    if (!await validAdmin(String(event.queryStringParameters?.token || ''))) return json(401, { ok: false, error: 'Administrator session expired.' });
    const section = String(event.queryStringParameters?.section || 'all');
    if (section === 'number-prices') {
      const country = Number(event.queryStringParameters?.country);
      const service = String(event.queryStringParameters?.service || '').trim();
      if (!Number.isSafeInteger(country) || country < 1 || !service) return json(400, { ok: false, error: 'Choose a valid country and number service.' });
      const d = await boostr('vn_prices', { country, service });
      return json(200, { ok: true, tiers: list(d.tiers).map(x => ({ ...x, supplier_price_ngn: naira(x.price_ngn), customer_price_ngn: naira(Number(x.price_ngn) + 4200), markup_ngn: 4200, available: stockOf(x) })), currency: 'NGN' });
    }
    if (section === 'rent-prices') {
      const country = event.queryStringParameters?.country;
      const time = event.queryStringParameters?.time;
      const fields = {};
      if (country) fields.country = Number(country);
      if (time) fields.time = Number(time);
      const d = await boostr('vn_rent_info', fields);
      return json(200, { ok: true, ...d, services: list(d.services).map(x => ({ ...x, supplier_price_ngn: naira(x.price_ngn), customer_price_ngn: naira(Number(x.price_ngn) + 4200), markup_ngn: 4200, available: stockOf(x) })), currency: 'NGN' });
    }
    const [growth, categories, accounts, countries, numberServices] = await Promise.all([
      boostr('services'), boostr('mp_categories'), boostr('mp_items'), boostr('vn_countries'), boostr('vn_services')
    ]);
    const growthServices = list(growth.services).map(item => {
      const rawRate = naira(item.rate);
      const supplierPrice = rawRate !== null && rawRate > 0 ? rawRate : null;
      const markup = growthMarkup(item.platform, item.name);
      const available = stockOf(item);
      return { ...item, supplier_rate_ngn: supplierPrice, rate_ngn: supplierPrice, markup_ngn: markup, customer_price_ngn: supplierPrice, available, in_stock: supplierPrice !== null && (available === null ? Number(item.max || 0) > 0 : available > 0) };
    });
    const categoryMap=new Map(list(categories.categories).map(x=>[String(x.id),String(x.name||'')]));
    const accountItems = list(accounts.items).map(item => {
      const platform=platformOf(item,categoryMap);
      const rawPrice = naira(item.price);
      const supplierPrice = rawPrice !== null && rawPrice > 0 ? rawPrice : null;
      const markup = accountMarkup(platform, item.title || item.name);
      const available = stockOf(item);
      return { ...item, platform, supplier_price_ngn: supplierPrice, markup_ngn: markup, customer_price_ngn: supplierPrice === null || markup === null ? null : naira(supplierPrice + markup), available, in_stock: supplierPrice !== null && markup !== null && available !== null && available > 0, price_pending: markup === null };
    });
    return json(200, {
      ok: true,
      supplier: 'All Ads Manager · Individual Number 3',
      growth_services: growthServices,
      account_categories: list(categories.categories),
      account_items: accountItems,
      virtual_number_countries: list(countries.countries),
      virtual_number_services: list(numberServices.services),
      virtual_number_markup_ngn: 4200,
      stock_note: 'Out-of-stock items remain marked unavailable; refresh the catalogue to detect when stock returns.',
      currency: 'NGN'
    });
  } catch (error) {
    const status = Number(error.status) >= 400 && Number(error.status) < 600 ? Number(error.status) : 502;
    return json(status, { ok: false, error: error.message || 'Could not load the Individual Number 3 catalogue.' });
  }
}
