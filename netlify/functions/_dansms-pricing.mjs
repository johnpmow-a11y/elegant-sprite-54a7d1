// The recorded final WhatsApp prices already include the additional ₦500.
// The base is final price minus ₦500; do not derive it from a USD conversion.
// Amounts are NGN. Do not derive customer prices from live USD catalogue values.
export const DANSMS_WHATSAPP_PRICES_NGN = Object.freeze({
  US:{supplier:5800,markup:500,customer:6300},
  CA:{supplier:7000,markup:500,customer:7500},
  GB:{supplier:6000,markup:500,customer:6500},
  DE:{supplier:16500,markup:500,customer:17000},
  IT:{supplier:9500,markup:500,customer:10000},
  DK:{supplier:15700,markup:500,customer:16200}
});

export const DANSMS_DEFAULT_VERIFICATION_MARKUP_NGN=500;

// Existing DanSMS account base prices plus the agreed additional ₦500 markup.
export const DANSMS_ACCOUNT_PRICE_RULES_NGN = Object.freeze({
  '711 account / 200 IPs': { supplier: 35000, markup: 500, customer: 35500 },
  'Twitter account': { supplier: 7000, markup: 500, customer: 7500 }
});

// Numeric IDs from the owner's earlier DanSMS dashboard/API details.
// Keep these for the legacy handler only; v1 uses ISO alpha-2 country codes.

export const DANSMS_SERVICE_PRICES_NGN = Object.freeze({
  US: Object.freeze({ wa: DANSMS_WHATSAPP_PRICES_NGN.US })
});

export const DANSMS_LEGACY_COUNTRY_IDS=Object.freeze({US:187,IN:22});

export function dansmsWhatsAppPrice(countryCode){
  const code=String(countryCode||'').trim().toUpperCase();
  const exact=DANSMS_WHATSAPP_PRICES_NGN[code];
  if(exact)return {...exact,currency:'NGN'};
  return {supplier:null,markup:DANSMS_DEFAULT_VERIFICATION_MARKUP_NGN,customer:null,currency:'NGN',requiresLiveSupplierPrice:true};
}
