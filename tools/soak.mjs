import {setTimeout as delay} from 'node:timers/promises';
import {parseArgs} from 'node:util';
import {performance} from 'node:perf_hooks';
import {statfs} from 'node:fs/promises';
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
const recorder = new Recorder(config,values.mode,{purpose:'soak',source,goal:{seconds,coinPolicy:values.policy}});
const pilot = controller(values.mode,values.policy);
const spanMs = 1000 / TICK_HZ;
const samples = Buffer.alloc(seconds * TICK_HZ);
const system = environment();
let interrupted = null;
for (const reason of ['SIGINT','SIGTERM']) process.once(reason,() => { interrupted = reason; });
await atomic(output + '.status.json', json({source, config, seconds, status:'starting', system}));
const used = await statfs(dirname(output),{bigint:true});
if (used.bavail * used.bsize < 128_000_000n) throw new Error('Insufficient filesystem space');
const beginWall = Date.now();
const begin = performance.now();
let elapsed = 0;
let latestWall = beginWall;
let maxLatenessMs = 0;
recorder.sample(0,beginWall);
const start = new Date(beginWall).toISOString();
console.log(json({source, config, driver:values.mode, seconds, start, system}).trimEnd());
async function status(state, problem = null) {
  await atomic(output + '.status.json', json({
    source, config, driver:values.mode, seconds, start, elapsed, maxLatenessMs, status:state,
    problem, summary:recorder.run.summary(), system,
  }));
}

let failed = null;
try {
  for (let tick = 1; tick <= samples.length; tick++) {
    const due = begin + tick * spanMs;
    while (performance.now() < due && !interrupted) await delay(Math.max(1,due - performance.now()));
    if (interrupted) { failed = interrupted; break; }
    recorder.advance(pilot.act(recorder.run));
    elapsed = Math.floor(performance.now() - begin);
    latestWall = Date.now();
    const late = elapsed - tick * spanMs;
    maxLatenessMs = Math.max(maxLatenessMs,late);
    if (late > 190 || Math.abs(latestWall - beginWall - elapsed) > 200) { failed = 'noncontinuous clock'; break; }
    samples[tick-1] = late;
    if (tick % TICK_HZ === 0) recorder.sample(elapsed,latestWall);
    if (recorder.run.terminal) { failed = recorder.run.terminal; break; }
    if (values.policy === 'avoid' && recorder.run.coins) { failed = 'coin contact'; break; }
    if (tick % (60 * TICK_HZ) === 0) await status('running');
  }
  const timing = {start, end:new Date(latestWall).toISOString(), wallDurationMs:elapsed,maxLatenessMs,
    lateness:samples.subarray(0,recorder.run.tick).toString('base64'), system};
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
