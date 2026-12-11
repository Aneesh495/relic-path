import {Oracle} from './oracle.mjs';
import {certifyClock, validateEncoding} from './trace.mjs';

function same(want, got) {
  if (want === got) return true;
  if (!want || !got || typeof want !== 'object' || typeof got !== 'object') return false;
  const keys = Object.keys(want);
  return keys.length === Object.keys(got).length && keys.every(k => Object.hasOwn(got, k) && same(want[k], got[k]));
}

export function replay(trace, expectations = {}) {
  const count = validateEncoding(trace);
  if (expectations.source && trace.source !== expectations.source) throw new Error('Source identity mismatch');
  if (expectations.config && !same(trace.config, expectations.config)) throw new Error('Course identity mismatch');
  if (expectations.driver && trace.driver !== expectations.driver) throw new Error('Controller identity mismatch');
  const oracle = new Oracle(trace.config);
  let index = 0;
  for (const [input, ticks] of trace.actions) {
    for (let i = 0; i < ticks; i++) {
      oracle.apply(input);
      for (const event of oracle.events) {
        if (!same(event, trace.events[index++])) throw new Error(`Event replay mismatch at tick ${event.tick}: ${event.type}`);
      }
    }
  }
  if (index !== trace.events.length) throw new Error('Withheld or extra recorded events');
  if (!same(oracle.state, trace.summary)) throw new Error('Final physics state mismatch');
  if (trace.purpose === 'soak' && !trace.goal?.coinPolicy) throw new Error('Missing soak coin objective');
  if (trace.goal?.sections && (oracle.state.turns !== trace.goal.sections || oracle.state.terminal)) {
    throw new Error('Section objective failed');
  }
  if (trace.goal?.terminal && oracle.state.terminal !== trace.goal.terminal) throw new Error('Terminal objective mismatch');
  if (trace.goal?.coinPolicy) {
    const policy = trace.goal.coinPolicy;
    if (policy !== trace.config.policy) throw new Error('Coin policy identity mismatch');
    if (oracle.state.opportunities <= 0 ||
        (policy === 'avoid' ? oracle.state.coins !== 0 : oracle.state.coins <= 0)) {
      throw new Error('Coin objective failed');
    }
  }
  const duration = certifyClock(trace, oracle.state);
  return {state:{...oracle.state}, actions:count, events:index, duration};
}
