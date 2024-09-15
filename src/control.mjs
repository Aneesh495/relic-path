import {encode} from './engine.mjs';
import {readFrame} from './instrument.mjs';
import {LANE} from './profiles.mjs';

export const Tuning = Object.freeze({look:124, gate:218, sweep:162, lead:6, brake:1.6, deadband:10});

export function choose(reading, policy, tuning = Tuning) {
  if (!reading) return 0;
  const {x, vx, speed, mode, hazard, hazardDistance, hazardLane, coinDistance,
         coinLane, turnDistance, fork, turnChosen} = reading;
  let target = 0;
  if (policy === 'collect' && coinDistance > 0 && coinDistance <= tuning.look && Math.abs(coinLane) === 1) {
    target = LANE * coinLane;
  }
  if (hazardDistance > 0 && hazardDistance <= (policy === 'avoid' ? 113 : tuning.gate) && hazard === 'gate') {
    // In Avoid, clear the inner edge of the gate and leave room to brake
    // before the next coin, including on current-assisted rafts.
    target = (policy === 'avoid' ? LANE - 24 : LANE) * hazardLane;
  }
  if (hazardDistance > 0 && hazardDistance <= tuning.sweep && hazard === 'sweep') {
    target = 0;
  }
  const offset = target - x - tuning.brake * vx;
  const deadband = ['sail','raft'].includes(mode) ? Math.min(tuning.deadband, 6) : tuning.deadband;
  const steer = offset > deadband ? 1 : offset < -deadband ? -1 : 0;
  const near = hazardDistance > 0 && hazardDistance <= speed * tuning.lead;
  const turn = turnDistance <= 110 && !turnChosen ? fork || (policy === 'collect' ? 1 : -1) : 0;
  return encode({steer, jump:near && hazard === 'gap', slide:near && hazard === 'beam', turn});
}

export class FrameController {
  constructor(policy, tuning = Tuning) {
    this.policy = policy;
    this.tuning = tuning;
    this.previous = null;
    this.confidence = 0;
    this.fallbacks = 0;
  }

  act(frame) {
    const {observation, confidence} = readFrame(frame);
    this.confidence = confidence;
    if (!observation) {
      this.fallbacks++;
      return 0;
    }
    if (confidence < 1) {
      this.fallbacks++;
      if (this.previous && this.previous.hazardDistance > observation.speed) {
        observation.hazard = this.previous.hazard;
        observation.hazardLane = this.previous.hazardLane;
        observation.hazardDistance = this.previous.hazardDistance - observation.speed;
      }
    }
    this.previous = observation;
    return choose(observation, this.policy, this.tuning);
  }
}

export function baseline(reading) {
  const near = reading.hazardDistance > 0 && reading.hazardDistance <= reading.speed * 5;
  return encode({
    jump:near && reading.hazard === 'gap', slide:near && reading.hazard === 'beam',
    turn:reading.turnDistance <= 80 && !reading.turnChosen ? reading.fork || 1 : 0,
  });
}
