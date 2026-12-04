import fs from 'node:fs';
import assert from 'node:assert/strict';
const read = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const nexotp = read('../netlify/functions/admin-nexotp-order-create.mjs');
const redi = read('../netlify/functions/admin-rediprofiles-order-create.mjs');
const sql = read('../supabase/migrations/20261204020000_admin_wallet_supplier_state_hardening.sql');
assert.match(nexotp, /if\(!o\.id\)[\s\S]*?p_status:'supplier_pending'[\s\S]*?return json\(202/,
  'Admin NexOTP missing order IDs must remain pending for reconciliation');
assert.match(redi, /definitiveRejection=\[400,401,403,422\]\.includes\(result\.status\)/,
  'Admin RediProfiles must refund only explicit hard rejections');
assert.match(redi, /if\(!definitiveRejection\)[\s\S]*?reconcile\(reference,key\)/,
  'Admin RediProfiles ambiguous responses must be reconciled');
assert.match(sql, /v_purchase\.status in \('completed','failed','refunded'\)[\s\S]*?p_status <> v_purchase\.status[\s\S]*?stale_update_ignored/,
  'Terminal admin purchase states must reject stale cross-state updates');
assert.match(sql, /ADMIN_SUPPLIER_ORDER_ID_CONFLICT/,
  'Supplier order IDs must not be replaceable after reservation');
assert.match(sql, /where reference = v_refund_reference/,
  'Admin refunds must be idempotent by immutable ledger reference');
console.log('Admin wallet supplier-state hardening contract passed.');
