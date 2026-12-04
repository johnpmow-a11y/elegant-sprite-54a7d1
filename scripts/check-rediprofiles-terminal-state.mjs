import fs from 'node:fs';
import assert from 'node:assert/strict';
const sql = fs.readFileSync(new URL('../supabase/migrations/20261204030000_rediprofiles_terminal_state_hardening.sql', import.meta.url), 'utf8');
const api = fs.readFileSync(new URL('../netlify/functions/rediprofiles-order.mjs', import.meta.url), 'utf8');
assert.match(sql, /v_order\.status in \('completed','refunded'\)[\s\S]*?p_status <> v_order\.status[\s\S]*?stale_update_ignored/);
assert.match(sql, /SUPPLIER_ORDER_ID_CONFLICT/);
assert.match(sql, /for update/);
assert.match(api, /definitiveReject = \[400, 401, 403, 422\]\.includes\(statusCode\)/);
console.log('RediProfiles terminal-state hardening contract passed.');
