import {readFile, readdir, lstat} from 'node:fs/promises';
import {join} from 'node:path';
import {isDeepStrictEqual} from 'node:util';
import {MAX_TRACE_BYTES} from '../src/trace.mjs';
import {replay} from '../src/replay.mjs';
import {campaign, expectedOutcome, PLAN, rollup} from './plan.mjs';
import {digest} from './common.mjs';
import {verifyPilot} from './pilot-verify.mjs';

const MAX_BUNDLE_BYTES = 140_000_000;
export const traceFile = id => `${id}.json`;

export function missedHandoffs(trace) {
  let active = 'foot';
  let count = 0;
  for (const event of trace.events) {
    if (event.type === 'handoff') active = event.to;
    if (event.type === 'death' && active !== 'foot') count++;
  }
  return count;
}

export async function boundedRead(file, limit) {
  const info = await lstat(file);
  if (!info.isFile() || info.size > limit) throw new Error('Evidence file invalid or oversized: '+ file);
  return readFile(file);
}

function measured(trace) {
  const value = trace.measurement;
  if (!value || !Number.isFinite(value.elapsedMs) || value.elapsedMs < 0 ||
      !Number.isFinite(value.controlCpuMs) || value.controlCpuMs < 0 ||
      value.controlCpuMs > value.elapsedMs ||
      !Number.isInteger(value.uncertainTicks) || value.uncertainTicks < 0 || value.uncertainTicks > trace.summary.tick) {
    throw new Error('Invalid per-run timing measurement');
  }
  return value;
}

export async function verifyBundle(dir, expectedSource) {
  const manifest = JSON.parse(await boundedRead(join(dir,'manifest.json'),1_000_000));
  if (manifest.schema !== PLAN || !/^[0-9a-f]{40}$/.test(manifest.source)) throw new Error('Bundle source or schema invalid');
  if (expectedSource && manifest.source !== expectedSource) throw new Error('Bundle source identity mismatch');
  const required = campaign(manifest.level);
  const files = required.map(spec => traceFile(spec.id));
  const names = Object.keys(manifest.files ?? {}).sort();
  if (!isDeepStrictEqual(names,[...files,'rollup.json'].sort())) throw new Error('Manifest workload entries mismatch');
  if (!isDeepStrictEqual((await readdir(dir)).sort(),[...names,'manifest.json'].sort())) throw new Error('Disk workload entries mismatch');
  if (required.length !== manifest.attempted || required.length !== manifest.completed) throw new Error('Attempted workload mismatch');
  const start = performance.now();
  const rows = [];
  let totalBytes = 0;
  for (const spec of required) {
    const file = traceFile(spec.id);
    const bytes = await boundedRead(join(dir,file),MAX_TRACE_BYTES);
    totalBytes += bytes.length;
    if (totalBytes > MAX_BUNDLE_BYTES) throw new Error('Bundle byte limit exceeded');
    if (digest(bytes) !== manifest.files[file]) throw new Error('Trace corrupted: ' + file);
    const trace = JSON.parse(bytes);
    if (trace.purpose !== 'stress' || trace.lifecycle.length || trace.clock.length ||
        trace.goal !== null || trace.runId !== spec.id) throw new Error('Campaign trace identity or lifecycle mismatch: '+file);
    const {state} = replay(trace,{source:manifest.source,config:spec.config,driver:spec.driver});
    verifyPilot(trace);
    const outcome = expectedOutcome(spec,state);
    if (outcome !== trace.outcome) throw new Error('Run outcome mismatch: '+file);
    rows.push({spec,state,outcome,missedHandoffs:missedHandoffs(trace),timing:measured(trace)});
  }
  const bytes = await boundedRead(join(dir,'rollup.json'),4_000_000);
  if (digest(bytes) !== manifest.files['rollup.json']) throw new Error('Rollup corrupted');
  const actual = rollup(rows);
  if (!isDeepStrictEqual(actual,JSON.parse(bytes))) throw new Error('Rollup does not match raw outcomes');
  return {...actual,source:manifest.source,level:manifest.level,verifyMs:performance.now()-start};
}
