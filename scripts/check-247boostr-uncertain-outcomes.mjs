import fs from 'node:fs';
import assert from 'node:assert/strict';
const source=fs.readFileSync(new URL('../netlify/functions/247boostr-order.mjs',import.meta.url),'utf8');
assert.match(source,/function isDefinitiveSupplierRejection\(error\)\{return \[400,401,403,404,422\]\.includes\(Number\(error\?\.status\)\);\}/);
assert.equal((source.match(/if\(!isDefinitiveSupplierRejection\(error\)\)\{await pending\(orderRef,error\);/g)||[]).length,4,'All four 247Boostr supplier purchase paths must hold funds for ambiguous outcomes');
assert.doesNotMatch(source,/if\(Number\(error\.status\)>=500\|\|!error\.status\)/,'No supplier path should refund 4xx ambiguous outcomes by default');
console.log('247Boostr ambiguous supplier outcome checks passed.');
