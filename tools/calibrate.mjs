import {parseArgs} from 'node:util';
import {Tuning} from '../src/control.mjs';
import {options} from '../src/course.mjs';
import {PROFILES} from '../src/profiles.mjs';
import {replay} from '../src/replay.mjs';
import {atomic, digest, environment, json, sourceIdentity} from './common.mjs';
import {runCase} from './run-case.mjs';

const {values} = parseArgs({options:{out:{type:'string',default:'.evidence/calibration.json'}}});
const source = sourceIdentity();
if (!/^[0-9a-f]{40}$/.test(source)) throw new Error('Calibration requires a clean source commit');
const LEARNING = [15361,38239,54367];
const TEST = [33791,39551,77999];
const choices = [
  Tuning, {...Tuning,gate:200}, {...Tuning,gate:207,sweep:151},
  {...Tuning,deadband:8}, {...Tuning,brake:1.3}, {...Tuning,brake:2.0},
  {...Tuning,lead:5,deadband:8}, {...Tuning,lead:7,deadband:12},
];
const variants = [
  {speed:'standard',policy:'collect',fixture:'normal'},
  {speed:'high',policy:'collect',fixture:'occluded'},
  {speed:'standard',policy:'avoid',fixture:'occluded'},
  {speed:'high',policy:'avoid',fixture:'normal'},
];
function workload(p, seed, variant, driver) {
  return {id:[p,seed,variant.speed,variant.policy,variant.fixture,driver].join('/'),
    config:options({...variant,profile:p,seed,itinerary:'fixed'}),driver,sections:5};
}
function evaluate(p, seed, variant, driver, tuning, verify) {
  const specification = workload(p,seed,variant,driver);
  const trace = runCase(specification,source,'diagnostic',tuning);
  const state = verify ? replay(trace,{source}).state : trace.summary;
  const success = !state.terminal && state.turns === specification.sections &&
    (variant.policy === 'avoid' ? state.coins === 0 : state.coins > 0);
  const pickupRate = state.opportunities ? state.coins/state.opportunities : 0;
  const wear = trace.actions.length / Math.max(1,state.tick);
  // Failure dominates reward. Reward is normalized by reached pickup positions.
  const score = (success ? 20 : -100) + state.turns + (variant.policy === 'collect' ? pickupRate : -state.coins) - wear * .1;
  return {id:specification.id,success,score,summary:state,measurement:trace.measurement,
    ...(verify ? {trace} : {})};
}
const started = new Date().toISOString();
const t0 = performance.now();
const ids = PROFILES.map(item=>item.id);
const training = new Map(ids.map(profile=>[profile,choices.map(tuning=>LEARNING.flatMap(seed=>
  variants.map(variant=>evaluate(profile,seed,variant,'structured',tuning,false))))]));
const folds = ids.map(heldOut=>{
  const ranked = choices.map((tuning,index)=>({index,tuning,score:ids.filter(p=>p!==heldOut)
    .flatMap(p=>training.get(p)[index]).reduce((a,result)=>a+result.score,0)}))
    .sort((x,y)=>y.score-x.score || x.index-y.index);
  const selected = ranked[0];
  const rows = TEST.flatMap(seed=>variants.map(variant=>({
    seed,variant,tuned:evaluate(heldOut,seed,variant,'frame',selected.tuning,true),
    frozen:evaluate(heldOut,seed,variant,'frame',Tuning,true),
    baseline:evaluate(heldOut,seed,variant,'baseline',Tuning,true),
  })));
  return {heldOut,ranked,selected,rows};
});
const summary = Object.fromEntries(['tuned','frozen','baseline'].map(driver=>{
  const sets = TEST.map(seed=>{
    const records = folds.flatMap(fold=>fold.rows.filter(row=>row.seed===seed).map(row=>row[driver]));
    return {seed,succeeded:records.filter(r=>r.success).length,attempted:records.length,
      medianControlMsPerTick:records.map(r=>r.measurement.controlCpuMs/r.summary.tick).sort((x,y)=>x-y)[Math.floor(records.length/2)]};
  });
  return [driver,sets];
}));
await atomic(values.out,json({
  schema:'relic-path/leave-biome-out/1',source,system:environment(),started,elapsedMs:performance.now()-t0,
  planHash:digest(json({ids,choices,variants,LEARNING,TEST})),LEARNING,TEST,
  training:Object.fromEntries(training),folds,summary,
}));
console.log(json({source,summary}).trimEnd());
