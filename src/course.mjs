import {FIXTURES, LENGTH, POLICIES, PROFILES, PROFILE_BY_ID, SPEEDS} from './profiles.mjs';

export function options(input = {}) {
  const result = {
    profile: input.profile ?? PROFILES[0].id,
    seed: input.seed ?? 42057,
    speed: input.speed ?? 'standard',
    policy: input.policy ?? 'collect',
    itinerary: input.itinerary ?? 'expedition',
    fixture: input.fixture ?? 'normal',
  };
  if (!Object.hasOwn(PROFILE_BY_ID, result.profile) || !Number.isInteger(result.seed) ||
      result.seed < 0 || result.seed > 0xffffffff || !SPEEDS.includes(result.speed) ||
      !POLICIES.includes(result.policy) || !['fixed','expedition'].includes(result.itinerary) ||
      !FIXTURES.includes(result.fixture)) throw new RangeError('Invalid course configuration');
  return result;
}

export function mix(value) {
  let n = value >>> 0;
  n = Math.imul(n ^ (n >>> 16), 0x21f0aaad);
  n = Math.imul(n ^ (n >>> 15), 0x735a2d97);
  return (n ^ (n >>> 15)) >>> 0;
}

export function course(config, profileId, index, path) {
  const profile = PROFILE_BY_ID[profileId];
  const identity = mix(config.seed ^ path ^ Math.imul(index + 1, 0x9e3779b1));
  const sign = (bit) => ((identity >>> bit) & 1) ? 1 : -1;
  const variation = (bit) => ((identity >>> bit) & 15) - 7;
  const hazards = profile.hazards.map((kind, i) => Object.freeze({
    kind,
    at: [272, 482, 692][i] + variation(i * 4),
    lane: sign(14 + i),
  }));
  const coins = [128, 373, 785, 902].map((at, i) => Object.freeze({
    at: at + variation(i * 3),
    lane: config.fixture === 'unavoidable' && i === 0 ? 2 : sign(20 + i),
  }));
  if (config.fixture === 'impossible') hazards[1] = Object.freeze({kind:'wall', at:482, lane:0});
  const fork = config.fixture === 'unsafe-fork' ? 0 : index % 3 === 2 ? 0 : sign(17);
  return Object.freeze({
    profile, index, path, identity, speed:profile.speed + (config.speed === 'high' ? 3 : 0),
    hazards:Object.freeze(hazards), coins:Object.freeze(coins), fork, length:LENGTH,
    allowed:config.fixture === 'unsafe-fork' ? sign(17) : fork,
    occluded:config.fixture === 'occluded',
  });
}

export function continueRoute(config, segment, branch) {
  const current = PROFILES.indexOf(segment.profile);
  const profile = config.itinerary === 'fixed'
    ? segment.profile : PROFILES[(current + (branch === -1 ? 1 : 2)) % PROFILES.length];
  const path = mix(segment.path ^ (branch === -1 ? 0x593ae851 : 0xa73fb189) ^ segment.identity);
  return course(config, profile.id, segment.index + 1, path);
}
