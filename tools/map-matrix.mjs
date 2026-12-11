import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PROFILES} from '../src/profiles.mjs';
import {json} from './common.mjs';

const matrix = JSON.parse(await readFile(new URL('../public/catalog.json',import.meta.url),'utf8'));
assert.equal(matrix.schema,'relic-path/catalog/1');
const ids = new Set();
for (const row of matrix.entries) {
  assert(!ids.has(row.id),'Duplicate map/build identity: '+row.id);
  ids.add(row.id);
  assert.equal(new URL(row.source).protocol,'https:');
  assert.equal(row.verifiedRuns,0);
  assert(row.nextCheck && row.map && row.build && row.interface);
}
console.log(json({...matrix,original:PROFILES.map(({id,name,type,mode})=>({id,name,type,mode}))}).trimEnd());
