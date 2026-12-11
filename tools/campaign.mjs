import {mkdir, readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {parseArgs} from 'node:util';
import {campaign, expectedOutcome, PLAN, rollup} from './plan.mjs';
import {missedHandoffs,traceFile} from './bundle.mjs';
import {atomic,digest,environment,json,sourceIdentity} from './common.mjs';
import {runCase} from './run-case.mjs';

const {values} = parseArgs({options:{
  level:{type:'string',default:'quick'}, out:{type:'string'},
}});
const source = sourceIdentity();
if (!/^[0-9a-f]{40}$/.test(source)) throw new Error('Campaign requires a clean source commit');
const dir = values.out ?? `.evidence/${values.level}-${source.slice(0,12)}`;
await mkdir(dir,{recursive:true});
if ((await readdir(dir)).length) throw new Error('Campaign output directory already contains evidence');
const specs = campaign(values.level);
const started = new Date().toISOString();
const t0 = performance.now();
const files = {};
const rows = [];
console.log(json({source,level:values.level,started,attempted:specs.length,system:environment()}).trimEnd());
for (const spec of specs) {
  const trace = runCase(spec,source);
  trace.outcome = expectedOutcome(spec,trace.summary);
  const bytes = json(trace);
  const file = traceFile(spec.id);
  files[file] = digest(bytes);
  await atomic(join(dir,file),bytes);
  rows.push({spec,state:trace.summary,outcome:trace.outcome,
    missedHandoffs:missedHandoffs(trace),timing:trace.measurement});
  if (rows.length % 50 === 0 || trace.outcome === 'failed') {
    console.log(json({run:spec.id,completed:rows.length,outcome:trace.outcome,terminal:trace.summary.terminal}).trimEnd());
  }
}
const summary = rollup(rows);
const report = json(summary);
await atomic(join(dir,'rollup.json'),report);
files['rollup.json'] = digest(report);
await atomic(join(dir,'manifest.json'),json({schema:PLAN,source,level:values.level,attempted:specs.length,
  completed:rows.length,started,ended:new Date().toISOString(),wallMs:performance.now()-t0,
  system:environment(),files}));
console.log(json({dir,...summary.totals}).trimEnd());
if (summary.totals.failed) process.exitCode = 1;
