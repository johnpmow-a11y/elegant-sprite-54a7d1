import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
assert.ok(html.includes('id="dashboardBalance" class="dashboard-balance">₦—'));
assert.ok(!html.includes('id="dashboardBalance" class="dashboard-balance">Loading'));
assert.ok(html.includes("localStorage.getItem('allAdsWalletBalance:'+c.id)"));
assert.ok(html.includes("refreshCustomerWalletBalance(sessionStorage.getItem('btToken'),c.id)"));
assert.ok(html.includes("localStorage.setItem('allAdsWalletBalance:'+customerId,String(amount))"));
console.log('Dashboard balance renders immediately from the cached wallet amount, then refreshes in the background; no blocking Loading label.');
