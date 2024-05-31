import {Runner} from '../src/engine.mjs';
import {controller} from './common.mjs';

export function verifyPilot(trace) {
  const machine = new Runner(trace.config);
  const driver = controller(trace.driver,trace.config.policy);
  for (const [input,count] of trace.actions) for (let i=0; i<count; i++) {
    if (driver.act(machine) !== input) throw new Error(`Frozen pilot input mismatch at tick ${machine.tick+1}`);
    machine.step(input);
  }
  if (trace.measurement && (driver.sensor?.fallbacks ?? 0) !== trace.measurement.uncertainTicks) {
    throw new Error('Frame uncertainty count mismatch');
  }
}
