import fs from 'node:fs';
import assert from 'node:assert/strict';
const ui=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const sw=fs.readFileSync(new URL('../public/sw.js',import.meta.url),'utf8');
assert.match(ui,/social\.css\?v=20261204-all-successful-cleanup/);
assert.match(ui,/social\.js\?v=20261204-full-tools-fix/);
assert.match(sw,/all-ads-manager-shell-v91-20261204-all-successful-cleanup/);
console.log('PASS: page assets and service-worker cache are versioned for the 59-button catalogue.');
