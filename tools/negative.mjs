import assert from 'node:assert/strict';
import {cp, mkdir, mkdtemp, readFile, rm, unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {parseToolArgs,atomic,digest,json,sourceIdentity} from './common.mjs';

const {values} = parseToolArgs('negative controls', {options:{input:{type:'string'},report:{type:'string',default:'.evidence/negative.json'}}});
if (!values.input) throw new Error('Pass a verified quick bundle with --input');
const source = sourceIdentity();
const read = async file => JSON.parse(await readFile(file,'utf8'));
const manifest = await read(join(values.input,'manifest.json'));
assert.equal(manifest.level,'quick','Use the bounded quick bundle for mutation cases');
assert.equal(manifest.source,source);
const selected = 'route-ember-ridge-standard-avoid-13007.json';
const cases = [
  {id:'changed-final-coins',file:selected, expected:'Final physics state mismatch', edit:doc=>doc.summary.coins++},
  {id:'collapsed-map-identity',file:selected, expected:'Course identity mismatch',edit:doc=>doc.config.profile='rime-bank'},
  {id:'withheld-unavoidable-coin',file:'fixture-unavoidable.json',expected:'Event replay mismatch',
    edit:doc=>doc.events.splice(doc.events.findIndex(e=>e.type==='coin'),1)},
  {id:'inserted-restore',file:selected,expected:'Campaign trace identity or lifecycle mismatch',
    edit:doc=>doc.lifecycle.push({tick:4,type:'restore',detail:'hidden checkpoint'})},
  {id:'suppressed-failure',file:'rollup.json', expected:'Rollup does not match raw outcomes',
    edit:doc=>{doc.totals.diagnosticDeaths--;}},
  {id:'replaced-input',file:selected, expected:'Frozen pilot input mismatch',
    edit:doc=>{const [input,count]=doc.actions[0]; assert(count>1); doc.actions.splice(0,1,[input | 16,1],[input,count-1]);}},
  {id:'false-revivals',file:'fixture-impossible.json',expected:'Trace continues after death',
    edit:doc=>{doc.actions.at(-1)[1]++;}},
  {id:'corrupt-bytes',file:selected,expected:'Trace corrupted',hash:false,
    edit:doc=>doc.summary.turns++},
  {id:'omitted-record',file:selected,expected:'Manifest workload entries mismatch',remove:true},
];
await mkdir('.evidence',{recursive:true});
const scratch = await mkdtemp(join('.evidence','mutation-'));
const outcomes = [];
function invoke(dir) {
  return spawnSync(process.execPath,['tools/verify.mjs','--bundle','--source',source,dir],{
    encoding:'utf8',timeout:40_000,maxBuffer:1_000_000,
  });
}
try {
  const good = invoke(values.input);
  assert.equal(good.status,0,good.stderr);
  for (const entry of cases) {
    const dir = join(scratch,entry.id);
    await cp(values.input,dir,{recursive:true});
    const manifestFile = join(dir,'manifest.json');
    const changed = await read(manifestFile);
    const input = join(dir,entry.file);
    if (entry.remove) {
      await unlink(input);
      delete changed.files[entry.file];
    } else {
      const parsed = await read(input);
      entry.edit(parsed);
      const bytes = json(parsed);
      await atomic(input,bytes);
      if (entry.hash !== false) changed.files[entry.file] = digest(bytes);
    }
    await atomic(manifestFile,json(changed));
    const result = invoke(dir);
    const passed = result.status === 1 && result.stderr.includes(entry.expected);
    outcomes.push({case:entry.id,expected:entry.expected,code:result.status,passed,stdout:result.stdout,stderr:result.stderr});
    await rm(dir,{recursive:true});
    assert(passed,`Mutation ${entry.id} returned ${result.stderr}`);
  }
} finally {
  await atomic(values.report,json({source,attempted:cases.length,results:outcomes}));
  await rm(scratch,{recursive:true,force:true});
}
console.log(json({source,negativeControls:outcomes.length,status:'passed'}).trimEnd());
