import {setTimeout as delay} from 'node:timers/promises';
import {parseArgs} from 'node:util';
import {performance} from 'node:perf_hooks';
import {mkdir, open, statfs} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {dirname} from 'node:path';
import {Certified, POLICIES, TICK_HZ} from '../src/profiles.mjs';
import {Recorder} from '../src/trace.mjs';
import {replay} from '../src/replay.mjs';
import {atomic, controller, environment, json, sourceIdentity} from './common.mjs';

const {values} = parseArgs({options:{
  mode:{type:'string', default:'frame'}, policy:{type:'string', default:'avoid'},
  seconds:{type:'string', default:'86400'}, out:{type:'string'},
}});
const seconds = Number(values.seconds);
if (!Number.isInteger(seconds) || seconds < 5 || seconds > 86_400 ||
    !['frame','structured'].includes(values.mode) || !POLICIES.includes(values.policy)) {
  throw new Error('Expected a bounded duration (5..86400 s), controller and policy');
}
const source = sourceIdentity();
if (!/^[0-9a-f]{40}$/.test(source)) throw new Error('Soak requires a clean tagged or committed source');
const output = values.out ?? `.evidence/soak-${values.mode}-${values.policy}.json`;
const config = {...Certified, policy:values.policy};
const runId = randomUUID();
await mkdir(dirname(output),{recursive:true});
const claim = await open(output + '.attempt.json','wx');
try { await claim.writeFile(json({source,config,driver:values.mode,seconds,runId})); }
finally { await claim.close(); }
const recorder = new Recorder(config,values.mode,{purpose:'soak',source,goal:{seconds,coinPolicy:values.policy}});
recorder.trace.runId = runId;
const pilot = controller(values.mode,values.policy);
const spanMs = 1000 / TICK_HZ;
const samples = Buffer.alloc(seconds * TICK_HZ);
const system = environment();
let interrupted = null;
for (const reason of ['SIGINT','SIGTERM']) process.once(reason,() => { interrupted = reason; });
await atomic(output + '.status.json', json({source, config, driver:values.mode, seconds, runId, status:'starting', system}));
const used = await statfs(dirname(output),{bigint:true});
if (used.bavail * used.bsize < 128_000_000n) throw new Error('Insufficient filesystem space');
const beginWall = Date.now();
const begin = performance.now();
let elapsed = 0;
let latestWall = beginWall;
let maxLatenessMs = 0;
let recordedSamples = 0;
let violation = null;
let statusWrite = Promise.resolve();
let writeError = null;
recorder.sample(0,beginWall);
const start = new Date(beginWall).toISOString();
console.log(json({source, config, driver:values.mode, seconds, start, system}).trimEnd());
async function status(state, problem = null) {
  await atomic(output + '.status.json', json({
    source, config, driver:values.mode, seconds, runId, start, elapsed, maxLatenessMs, status:state,
    problem, violation, summary:recorder.run.summary(), system,
  }));
}

let failed = null;
try {
  for (let tick = 1; tick <= samples.length; tick++) {
    const previousElapsed = elapsed;
    const due = begin + Math.max(tick * spanMs, previousElapsed + 1);
    while (performance.now() < due && !interrupted) await delay(Math.max(1,due - performance.now()));
    if (interrupted) { failed = interrupted; break; }
    if (writeError) throw writeError;
    recorder.advance(pilot.act(recorder.run));
    elapsed = Math.floor(performance.now() - begin);
    latestWall = Date.now();
    const late = elapsed - tick * spanMs;
    maxLatenessMs = Math.max(maxLatenessMs,late);
    const drift = latestWall - beginWall - elapsed;
    if (late > 190 || Math.abs(drift) > 200 || elapsed-previousElapsed>250 || elapsed<=previousElapsed) {
      violation = {tick,scheduledMs:tick*spanMs,monotonicMs:elapsed,wallElapsedMs:latestWall-beginWall,
        previousElapsedMs:previousElapsed,latenessMs:late,wallDriftMs:drift};
      failed = 'noncontinuous clock';
      break;
    }
    samples[tick-1] = late;
    recordedSamples = tick;
    if (tick % TICK_HZ === 0) recorder.sample(elapsed,latestWall);
    if (recorder.run.terminal) { failed = recorder.run.terminal; break; }
    if (values.policy === 'avoid' && recorder.run.coins) { failed = 'coin contact'; break; }
    if (tick % (60 * TICK_HZ) === 0) {
      statusWrite = statusWrite.then(()=>status('running')).catch(error=>{writeError = error;});
    }
  }
  await statusWrite;
  if (writeError) throw writeError;
  const timing = {start, end:new Date(latestWall).toISOString(), wallDurationMs:elapsed,maxLatenessMs,
    lateness:samples.subarray(0,recordedSamples).toString('base64'), system, violation};
  const record = recorder.finish(timing);
  if (failed) {
    await atomic(output + '.failed.json',json({...record, purpose:'diagnostic', problem:failed}));
    await status('failed',failed);
    process.exitCode = 1;
  } else {
    const result = replay(record,{source});
    await atomic(output,json(record));
    await status('passed');
    console.log(json({duration:result.duration, result:result.state}).trimEnd());
  }
} catch (error) {
  await atomic(output + '.failed.json',json({...recorder.finish(), purpose:'diagnostic', problem:error.message}));
  await status('failed',error.message);
  throw error;
}
