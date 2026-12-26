import {cp, mkdir, readFile, rename, rm} from 'node:fs/promises';
import {resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {atomic,json,sourceIdentity} from './common.mjs';

try {

const {values} = parseArgs({options:{out:{type:'string',default:'dist/site'}}});
const root = resolve(import.meta.dirname,'..');
const output = resolve(values.out);
const parent = resolve(root,'dist');
if (!output.startsWith(parent + '/')) throw new Error('Build output must be under dist/');
const temp = output + '.build-' + process.pid;
const source = sourceIdentity();
await mkdir(temp,{recursive:true});
try {
  await cp(resolve(root,'public'),temp,{recursive:true});
  await cp(resolve(root,'src'),resolve(temp,'src'),{recursive:true});
  const {version} = JSON.parse(await readFile(resolve(root,'package.json'),'utf8'));
  await atomic(resolve(temp,'build.json'),json({source,version}));
  await rm(output,{recursive:true,force:true});
  await rename(temp,output);
} finally { await rm(temp,{recursive:true,force:true}); }
console.log(json({output,source}).trimEnd());
} catch (error) {
  const reason = error && error.message ? error.message : String(error);
  console.error('Relic Path build: ' + reason);
  process.exitCode = 1;
}
