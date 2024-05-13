import {options} from '../src/course.mjs';
import {POLICIES, PROFILES, SPEEDS} from '../src/profiles.mjs';

export const PLAN = 'relic-path/campaign/1';
const SEEDS = [13007,27011,55411,68041,90359];
const HELD_OUT = [33791,39551,77999];

function item(id, input, driver, expect, sections) {
  return {id, config:options(input), driver, expect, sections};
}

export function campaign(level) {
  if (!['quick','full'].includes(level)) throw new RangeError('Unknown campaign level');
  const cases = [];
  const seeds = level === 'full' ? SEEDS : SEEDS.slice(0,1);
  for (const {id:profile} of PROFILES) for (const speed of SPEEDS) for (const policy of POLICIES) {
    for (const seed of seeds) cases.push(item(`route-${profile}-${speed}-${policy}-${seed}`,
      {profile,speed,policy,seed,itinerary:'fixed'},'structured','viable',level === 'full' ? 500 : 3));
    for (const seed of level === 'full' ? HELD_OUT : HELD_OUT.slice(0,1)) {
      cases.push(item(`frame-${profile}-${speed}-${policy}-${seed}`,
        {profile,speed,policy,seed,itinerary:'fixed'},'frame','viable',level === 'full' ? 8 : 2));
      cases.push(item(`occluded-${profile}-${speed}-${policy}-${seed}`,
        {profile,speed,policy,seed,itinerary:'fixed',fixture:'occluded'},'frame','diagnostic',level === 'full' ? 8 : 2));
    }
  }
  for (const [fixture, expect, driver] of [
    ['impossible','wall','structured'], ['unavoidable','coin','structured'],
    ['unsafe-fork','wrong-turn','structured'], ['normal','gap','idle'],
  ]) {
    cases.push(item('fixture-'+fixture,{seed:fixture === 'unsafe-fork' ? 1 : 513007, fixture,policy:'avoid'},
      driver,expect,1));
  }
  for (const profile of PROFILES) {
    cases.push(item('baseline-'+profile.id,{seed:HELD_OUT[0],profile:profile.id,policy:'collect',speed:'high'},
      'baseline','diagnostic',8));
  }
  cases.push(item('integrated-demo',{seed:42057,profile:'razor-bend',policy:'collect',speed:'high'},'frame','viable',14));
  return cases;
}

export function expectedOutcome(spec, state) {
  if (spec.expect === 'diagnostic') return state.terminal ? 'observed-death' : 'observed-survival';
  if (spec.expect === 'coin') return state.coins > 0 && !state.terminal ? 'rejected' : 'failed';
  if (spec.expect !== 'viable') return state.terminal === spec.expect ? 'rejected' : 'failed';
  if (state.terminal || state.turns !== spec.sections || state.opportunities <= 0 ||
      (spec.config.policy === 'avoid' ? state.coins !== 0 : state.coins === 0)) return 'failed';
  return 'passed';
}

export function rollup(rows) {
  const totals = {attempted:rows.length, verified:0, passed:0, failed:0, rejected:0,
    diagnosed:0, plannedSegments:0, witnessedSegments:0, frameSegments:0, survivalFailures:0,
    diagnosticDeaths:0, elapsedMs:0};
  const profiles = {};
  for (const row of rows) {
    const {spec, state, outcome, timing} = row;
    totals.verified++;
    totals.elapsedMs += timing.elapsedMs;
    if (spec.id.startsWith('route-')) totals.plannedSegments += spec.sections;
    if (outcome === 'passed') {
      totals.passed++;
      if (spec.id.startsWith('route-')) totals.witnessedSegments += state.turns;
      if (spec.driver === 'frame') totals.frameSegments += state.turns;
    } else if (outcome === 'failed') {
      totals.failed++;
      if (spec.expect === 'viable') totals.survivalFailures++;
    } else if (outcome === 'rejected') totals.rejected++;
    else {
      totals.diagnosed++;
      if (state.terminal) totals.diagnosticDeaths++;
    }
    const key = [spec.config.profile,spec.config.speed,spec.config.policy,spec.driver,spec.config.fixture].join('/');
    const group = profiles[key] ??= {attempts:0, success:0, sections:0, ticks:0, deaths:0,
      coins:0, opportunities:0, handoffs:0, missedHandoffs:0, uncertainTicks:0, controlCpuMs:0};
    group.attempts++;
    if (outcome === 'passed' || outcome === 'observed-survival') group.success++;
    group.sections += state.turns;
    group.ticks += state.tick;
    group.deaths += state.deaths;
    group.coins += state.coins;
    group.opportunities += state.opportunities;
    group.handoffs += state.handoffs;
    group.missedHandoffs += row.missedHandoffs;
    group.uncertainTicks += timing.uncertainTicks;
    group.controlCpuMs += timing.controlCpuMs;
  }
  for (const group of Object.values(profiles)) group.controlCpuMs = Number(group.controlCpuMs.toFixed(6));
  totals.elapsedMs = Number(totals.elapsedMs.toFixed(6));
  return {totals,profiles};
}
