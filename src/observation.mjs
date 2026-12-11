import {LANE, LENGTH} from './profiles.mjs';

export const KINDS = Object.freeze(['none','gap','beam','gate','sweep','wall']);
export const MODE_NAMES = Object.freeze(['foot','sail','cart','raft','cable']);

export function observe(runner) {
  const segment = runner.segment;
  const z = runner.z;
  const hazard = segment.hazards.find(item => item.at > z);
  const coin = segment.coins.find(item => item.at > z);
  return {
    x:runner.x, vx:runner.vx, speed:segment.speed, mode:runner.mode,
    hazard:hazard?.kind ?? 'none', hazardDistance:hazard ? hazard.at - z : 0,
    hazardLane:hazard?.lane ?? 0,
    coinDistance:coin ? coin.at - z : 0, coinLane:coin?.lane ?? 0,
    turnDistance:LENGTH - z, fork:segment.fork, turnChosen:!!runner.branch,
    occluded:segment.occluded && z % 73 < 27,
  };
}

export function projectedLane(x) {
  return Math.round(x / LANE);
}
