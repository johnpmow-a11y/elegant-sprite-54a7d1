import fs from 'node:fs';
import assert from 'node:assert/strict';
const html=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const start=html.indexOf('function serviceButtons(){'),end=html.indexOf('function carKeyCardArt(',start),block=html.slice(start,end);
const known=new Set([...html.matchAll(/(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/g)].map(m=>m[1]));
const missing=[];
for(const m of block.matchAll(/onclick="([^"]+)"/g)){
 const code=m[1];
 if(code.startsWith('location.href='))continue;
 const fn=code.match(/^\s*([A-Za-z_$][\w$]*)\s*\(/)?.[1];
 if(fn&&!known.has(fn))missing.push({fn,code});
}
assert.deepEqual(missing,[],'Tool button handlers must point to functions defined in the deployed page.');
assert.ok(known.has('readyAccountsShortcut'));
console.log('PASS: every direct Tools button points to a defined page action or a carrier route.');
