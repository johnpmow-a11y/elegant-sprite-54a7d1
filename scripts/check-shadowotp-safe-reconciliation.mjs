import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const sms=readFileSync(new URL('../netlify/functions/shadowotp-sms-order.mjs',import.meta.url),'utf8');
const email=readFileSync(new URL('../netlify/functions/shadowotp-email-create.mjs',import.meta.url),'utf8');
const adminEmail=readFileSync(new URL('../netlify/functions/admin-shadowotp-email-create.mjs',import.meta.url),'utf8');
const migrations=readFileSync(new URL('../supabase/migrations/20261129150000_shadowotp_sms_numbers.sql',import.meta.url),'utf8')+readFileSync(new URL('../supabase/migrations/20261114_shadowotp_email_wallet.sql',import.meta.url),'utf8');
assert.ok(sms.includes('const definitiveNoIssue=/^(?:NO_NUMBERS|NO_BALANCE|BAD_KEY|BAD_ACTION|BAD_SERVICE|BAD_COUNTRY|WRONG_SERVICE|NO_KEY|ACCOUNT_INACTIVE|CHANNELS_LIMIT|ACCESS_DEACTIVATED|NO_ACTIVATION)$/'));
assert.ok(sms.includes("p_status:'supplier_pending'"));
assert.ok(sms.includes('Supplier confirmation is uncertain. Your funds remain held'));
assert.ok(email.includes("p_status:'supplier_pending'"));
assert.ok(email.includes('Supplier confirmation is uncertain. Your wallet funds remain held safely'));
assert.ok(adminEmail.includes("p_status:safeStatus"));
assert.ok(adminEmail.includes("'refund_pending':'" )===false); // unknown provider outcomes must not be treated as failed/refunded
assert.ok(migrations.includes("'supplier_pending'"));
console.log('Shadow OTP uncertain-result reconciliation checks passed.');
