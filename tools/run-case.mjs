import {Recorder} from '../src/trace.mjs';
import {controller} from './common.mjs';

export function runCase(spec, source, purpose = 'stress', tuning) {
  const recorder = new Recorder(spec.config,spec.driver,{source,purpose});
  const pilot = controller(spec.driver,spec.config.policy,tuning);
  const limit = (spec.sections + 1) * 160;
  const start = performance.now();
  let controlCpuMs = 0;
  while (!recorder.run.terminal && recorder.run.turns < spec.sections && recorder.run.tick < limit) {
    const t0 = performance.now();
    const input = pilot.act(recorder.run);
    controlCpuMs += performance.now() - t0;
    recorder.advance(input);
  }
  return {...recorder.finish(), runId:spec.id,
    measurement:{elapsedMs:Number((performance.now()-start).toFixed(6)),
      controlCpuMs:Number(controlCpuMs.toFixed(6)),uncertainTicks:pilot.sensor?.fallbacks ?? 0}};
}
