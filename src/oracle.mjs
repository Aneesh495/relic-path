// Independent replay uses the public profile definitions as the input spec.
// It has no dependency on the course generator, live runner or controllers.
import {PROFILES} from './profiles.mjs';

const definitions = new Map(PROFILES.map((profile, index) => [profile.id, {profile, index}]));
const lateral = {foot:[0, 0], sail:[3, 1], cable:[6, 0], cart:[7, 0], raft:[3, 2]};
const sign = (word, position) => (word & (1 << position)) === 0 ? -1 : 1;

function hash32(integer) {
  let v = integer | 0;
  v = Math.imul(v ^ (v >>> 16), 0x21f0aaad);
  v = Math.imul(v ^ (v >>> 15), 0x735a2d97);
  return (v ^ (v >>> 15)) >>> 0;
}

function piece(config, stage, state) {
  const spec = definitions.get(state.profile).profile;
  const salt = hash32(config.seed ^ state.path ^ Math.imul(stage + 1, 0x9e3779b1));
  const nibble = (offset) => ((salt >>> offset) % 16) - 7;
  const obstructions = [272,482,692].map((base, i) => ({
    z:base + nibble(4 * i), kind:spec.hazards[i], side:sign(salt, 14 + i),
  }));
  if (config.fixture === 'impossible') obstructions[1] = {z:482, kind:'wall', side:0};
  const pickup = [128,373,785,902].map((base, i) => ({
    z:base + nibble(i * 3), side:i === 0 && config.fixture === 'unavoidable' ? 2 : sign(salt, 20 + i),
  }));
  const forced = config.fixture === 'unsafe-fork' || stage % 3 !== 2 ? sign(salt, 17) : 0;
  return {spec, salt, obstructions, pickup, forced, pace:spec.speed + (config.speed === 'high' ? 3 : 0)};
}

function stops(item, state, lateralPosition) {
  if (item.kind === 'wall') return true;
  if (item.kind === 'gap') return state.air <= 2;
  if (item.kind === 'beam') return state.slide === 0;
  if (item.kind === 'gate') return Math.abs(lateralPosition - item.side * 92) >= 49;
  if (item.kind === 'sweep') {
    const phase = Math.floor((state.z + 108) / 36) % 2;
    return Math.abs(lateralPosition - (phase ? 92 : -92) * item.side) <= 45;
  }
  throw new Error('Unknown oracle obstacle');
}

export class Oracle {
  constructor(config) {
    this.config = config;
    this.state = {
      tick:0, distance:0, section:0, z:0, x:0, vx:0, mode:'foot', air:0, slide:0,
      cooldown:0, branch:0, heading:0, camera:0, path:0, profile:config.profile,
      coins:0, opportunities:0, relics:0, handoffs:0, turns:0, deaths:0, terminal:null,
    };
    this.layout = piece(config, 0, this.state);
    this.events = [];
  }

  record(type, details) {
    this.events.push({type, tick:this.state.tick, section:this.state.section, ...details});
  }

  die(cause, mark) {
    this.state.terminal = cause;
    this.state.deaths = 1;
    this.record('death', {cause, mark, z:this.state.z, x:this.state.x});
  }

  apply(input) {
    const s = this.state;
    if (s.terminal) throw new Error('Trace continues after death');
    if (!Number.isInteger(input) || input < 0 || input > 63 ||
        input % 4 === 3 || ((input >> 2) & 3) === 3 || (input >> 4) === 3) {
      throw new Error('Trace uses illegal control');
    }
    this.events.length = 0;
    const {spec, salt, pace, forced, obstructions, pickup} = this.layout;
    const oldZ = s.z;
    const oldX = s.x;
    s.tick += 1;
    s.z += pace;
    s.distance += pace;
    const mode = s.z < 200 || s.z >= 765 ? 'foot' : spec.mode;
    if (s.mode !== mode) {
      this.record('handoff', {from:s.mode, to:mode});
      s.handoffs++;
      s.mode = mode;
    }

    const command = input >> 4;
    if (!s.branch && command && s.z >= 840) {
      const branch = command === 1 ? -1 : 1;
      if (forced && branch !== forced) return this.die('wrong-turn', 960);
      s.branch = branch;
    }

    const [baseGrip, drift] = lateral[mode];
    const grip = baseGrip || spec.grip;
    const steer = [0,-1,1][input % 4];
    const delta = (steer * 13 + sign(salt, 12) * drift) - s.vx;
    s.vx += Math.sign(delta) * Math.min(Math.abs(delta), grip);
    s.x += s.vx;
    if (Math.abs(s.x) > 136) {
      s.x = Math.sign(s.x) * 136;
      s.vx = 0;
    }
    if (s.cooldown) s.cooldown--;
    if (s.air) s.air--;
    if (s.slide) s.slide--;
    if (s.cooldown + s.air + s.slide === 0) {
      const gesture = (input >> 2) & 3;
      if (gesture === 1) s.air = mode === 'sail' ? 18 : 15;
      if (gesture === 2) s.slide = 14;
      if (gesture) s.cooldown = 21;
    }

    const perspective = s.z < 830 ? 0 : s.z > 950 ? 40 : (s.z - 830) / 3;
    s.camera = Math.trunc((3 * s.camera + spec.view + s.branch * perspective) / 4);
    const offset = s.branch << 2;
    for (const mark of obstructions) {
      if (mark.z > oldZ && mark.z <= s.z && stops(mark, s, s.x + offset)) return this.die(mark.kind, mark.z);
    }
    for (const mark of pickup) {
      if (mark.z <= oldZ || mark.z > s.z) continue;
      s.opportunities++;
      // Cross multiplication keeps the interaction test exact on the sweep.
      const error = (oldX + offset - 92 * mark.side) * pace + (s.x - oldX) * (mark.z - oldZ);
      if (mark.side === 2 || Math.abs(error) <= 34 * pace) {
        s.coins++;
        this.record('coin', {at:mark.z, lane:mark.side});
      }
    }

    if (s.z < 960) return;
    if (!s.branch) return this.die('missed-turn', 960);
    s.turns++;
    s.heading = (s.heading + s.branch + 4) & 3;
    if (s.turns % 5 === 0) {
      s.relics++;
      this.record('relic', {count:s.relics});
    }
    const oldIndex = definitions.get(s.profile).index;
    if (this.config.itinerary === 'expedition') {
      s.profile = PROFILES[(oldIndex + (s.branch === -1 ? 1 : 2)) % PROFILES.length].id;
    }
    s.path = hash32(s.path ^ salt ^ (s.branch === -1 ? 0x593ae851 : 0xa73fb189));
    this.record('turn', {branch:s.branch, heading:s.heading, next:s.profile, path:s.path});
    s.z -= 960;
    s.branch = 0;
    s.section++;
    this.layout = piece(this.config, s.section, s);
  }
}
