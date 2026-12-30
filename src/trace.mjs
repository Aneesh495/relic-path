import {options} from './course.mjs';
import {Runner, legal} from './engine.mjs';
import {LIMIT_TICKS, TICK_HZ} from './profiles.mjs';

export const SCHEMA = 'relic-path/trace/1';
export const DRIVERS = Object.freeze(['manual','structured','frame','baseline','idle']);
export const PURPOSES = Object.freeze(['recording','diagnostic','stress','soak']);
export const LIFECYCLE = Object.freeze(['pause','resume','disconnect','restart','restore','switch']);
export const MAX_TRACE_BYTES = 48_000_000;
export const MAX_AUDIT = LIMIT_TICKS;
export const MAX_EVENTS = 250_000;

export class Recorder {
  constructor(config, driver, {purpose = 'recording', source = 'unbound', goal = null} = {}) {
    if (!DRIVERS.includes(driver) || !PURPOSES.includes(purpose)) throw new RangeError('Unknown trace mode');
    this.run = new Runner(config);
    this.trace = {
      schema:SCHEMA, source, config:this.run.config, driver, purpose, goal:structuredClone(goal),
      actions:[], events:[], lifecycle:[], clock:[], summary:null,
    };
  }

  advance(input) {
    this.run.step(input);
    const last = this.trace.actions.at(-1);
    if (last && last[0] === input) last[1]++;
    else this.trace.actions.push([input, 1]);
    this.trace.events.push(...this.run.events);
    return this.run;
  }

  audit(type, detail = null) {
    if (!LIFECYCLE.includes(type) || this.trace.lifecycle.length >= MAX_AUDIT) throw new RangeError('Invalid lifecycle record');
    this.trace.lifecycle.push({tick:this.run.tick, type, detail:structuredClone(detail)});
  }

  sample(elapsed, wall) {
    const previous = this.trace.clock.at(-1);
    if (previous && previous[0] === this.run.tick) throw new RangeError('Duplicate clock tick');
    this.trace.clock.push([this.run.tick, elapsed, wall]);
  }

  finish(timing = null) {
    // Persisting a recording must not retain aliases to run-length pairs,
    // nested lifecycle details, or timing evidence that can change later.
    return structuredClone({...this.trace, summary:this.run.summary(), timing});
  }
}

export function validateEncoding(trace) {
  const {schema, source, config, driver, purpose, actions, events, lifecycle, clock, summary} = trace ?? {};
  if (schema !== SCHEMA || typeof source !== 'string' || !source || source.length > 80) throw new Error('Unknown trace format or source');
  if (!config || !DRIVERS.includes(driver) || !PURPOSES.includes(purpose)) throw new Error('Invalid trace identity');
  const canonical = options(config);
  for (const [key, value] of Object.entries(canonical)) if (config[key] !== value) throw new Error('Noncanonical run configuration');
  if (!Array.isArray(actions) || !Array.isArray(events) || !Array.isArray(lifecycle) || !Array.isArray(clock) ||
      events.length > MAX_EVENTS || lifecycle.length > MAX_AUDIT || clock.length > MAX_AUDIT || !summary) {
    throw new Error('Invalid trace records');
  }
  let count = 0;
  let previous = -1;
  for (const row of actions) {
    if (!Array.isArray(row) || row.length !== 2 || !legal(row[0]) || !Number.isInteger(row[1]) ||
        row[0] === previous || row[1] <= 0 || (count += row[1]) > LIMIT_TICKS) {
      throw new Error('Invalid player input stream');
    }
    previous = row[0];
  }
  let tick = 0;
  for (const event of lifecycle) {
    if (!LIFECYCLE.includes(event?.type) || !Number.isInteger(event.tick) || event.tick < tick || event.tick > count) {
      throw new Error('Invalid lifecycle timing');
    }
    tick = event.tick;
  }
  return count;
}

export function certifyClock(trace, observed) {
  if (trace.purpose !== 'soak') return null;
  const {clock, timing, lifecycle} = trace;
  const secs = trace.goal?.seconds;
  if (!Number.isInteger(secs) || secs < 1 || observed.tick !== TICK_HZ * secs || observed.terminal || lifecycle.length) {
    throw new Error('Soak continuity or terminal state failed');
  }
  if (!timing || !Number.isFinite(timing.maxLatenessMs) || timing.maxLatenessMs < 0 || timing.maxLatenessMs > 250 ||
      timing.wallDurationMs < secs * 1000 || timing.wallDurationMs > secs * 1000 + 250) {
    throw new Error('Soak timing bounds failed');
  }
  if (clock.length !== secs + 1 || !Array.isArray(clock[0]) || clock[0].length !== 3 ||
      clock[0][0] !== 0 || clock[0][1] !== 0 || !Number.isSafeInteger(clock[0][2]) ||
      clock.at(-1)[1] !== timing.wallDurationMs || typeof timing.lateness !== 'string' ||
      timing.lateness.length !== 4 * Math.ceil(observed.tick / 3)) throw new Error('Incomplete clock stream');
  const delays = Uint8Array.from(atob(timing.lateness), char => char.charCodeAt(0));
  if (delays.length !== observed.tick) throw new Error('Clock sample count mismatch');
  const start = clock[0][2];
  let previous = 0;
  let maximum = 0;
  for (let tick = 1; tick <= observed.tick; tick++) {
    const delay = delays[tick - 1];
    const elapsed = tick * 1000 / TICK_HZ + delay;
    if (elapsed <= previous || elapsed - previous > 250) throw new Error('Clock progress gap');
    maximum = Math.max(maximum, delay);
    previous = elapsed;
    if (tick % TICK_HZ !== 0) continue;
    const row = clock[tick / TICK_HZ];
    if (!Array.isArray(row) || row.length !== 3 || row[0] !== tick || row[1] !== elapsed ||
        !Number.isInteger(row[2]) || Math.abs(row[2] - start - elapsed) > 250) {
      throw new Error('Invalid monotonic or wall clock sample');
    }
  }
  if (maximum !== timing.maxLatenessMs) throw new Error('Clock maximum mismatch');
  if (observed.distance <= 0 || observed.turns <= 0 || observed.opportunities <= 0) throw new Error('Missing scored progress');
  return secs >= 86_400 ? '24-hour' : 'diagnostic';
}
