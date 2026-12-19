import {parseArgs} from 'node:util';
import {createHash, randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {mkdir, open, rename, stat, unlink} from 'node:fs/promises';
import {dirname} from 'node:path';
import os from 'node:os';
import {choose, baseline, FrameController} from '../src/control.mjs';
import {observe} from '../src/observation.mjs';
import {HEIGHT, rasterize, WIDTH} from '../src/instrument.mjs';

export const digest = bytes => createHash('sha256').update(bytes).digest('hex');
export const environment = () => ({node:process.version, platform:os.platform(), release:os.release(),
  architecture:os.arch(), cpu:os.cpus()[0]?.model ?? 'unknown', threads:os.availableParallelism()});

export function sourceIdentity() {
  if (process.env.RELIC_SOURCE) {
    if (/^[0-9a-f]{40}$/.test(process.env.RELIC_SOURCE)) return process.env.RELIC_SOURCE;
    throw new Error('Invalid RELIC_SOURCE');
  }
  let commit;
  try {
    commit = execFileSync('git',['rev-parse','HEAD'], {encoding:'utf8', stdio:['ignore','pipe','ignore']}).trim();
  } catch {
    try {
      const metadata = JSON.parse(readFileSync(new URL('../BUILD.json',import.meta.url),'utf8'));
      return /^[0-9a-f]{40}$/.test(metadata.source) ? metadata.source : 'unbound';
    } catch { return 'unbound'; }
  }
  const state = execFileSync('git',['status','--porcelain'],{encoding:'utf8'});
  return state ? `dirty-${commit}` : commit;
}

export async function atomic(destination, bytes) {
  await mkdir(dirname(destination),{recursive:true});
  const temp = destination + '.' + randomUUID() + '.tmp';
  try {
    const file = await open(temp,'wx',0o644);
    try { await file.writeFile(bytes); await file.sync(); }
    finally { await file.close(); }
    await rename(temp,destination);
  } catch (error) {
    await unlink(temp).catch(() => {});
    throw error;
  }
}

export async function sizeBelow(file, bytes) {
  const info = await stat(file);
  if (!info.isFile() || info.size > bytes) throw new Error('Input file is missing or oversized: ' + file);
}

export const json = value => JSON.stringify(value) + '\n';

export function controller(driver, policy, tuning) {
  if (driver === 'idle') return {act:() => 0};
  if (driver === 'baseline') return {act:runner => baseline(observe(runner))};
  if (driver === 'structured') return {act:runner => choose(observe(runner),policy,tuning)};
  if (driver !== 'frame') throw new RangeError('Unknown automated pilot');
  const frame = new FrameController(policy,tuning);
  const pixels = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
  return {act:runner => frame.act(rasterize(observe(runner),pixels)), sensor:frame};
}

// Command-line tools report a bad argument as one line that names the tool,
// instead of the stack trace Node prints for an uncaught parseArgs error.
export function parseToolArgs(tool, config) {
  let parsed;
  try {
    parsed = parseArgs(config);
  } catch (error) {
    console.error('Relic Path ' + tool + ': ' + error.message);
    process.exit(1);
  }
  for (const [name, value] of Object.entries(parsed.values)) {
    if (typeof value === 'string' && value.trim() === '') {
      console.error('Relic Path ' + tool + ': --' + name + ' needs a non-empty value');
      process.exit(1);
    }
  }
  return parsed;
}
