import {continueRoute, course, options} from './course.mjs';
import {LANE, LIMIT_TICKS, MODES, TURN_WINDOW} from './profiles.mjs';

export const Actions = Object.freeze({JUMP:4, SLIDE:8, LEFT:16, RIGHT:32});
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

export function encode({steer = 0, jump = false, slide = false, turn = 0} = {}) {
  return (steer < 0 ? 1 : steer > 0 ? 2 : 0) |
    (jump ? Actions.JUMP : 0) | (slide ? Actions.SLIDE : 0) |
    (turn < 0 ? Actions.LEFT : turn > 0 ? Actions.RIGHT : 0);
}

export function legal(action) {
  return Number.isInteger(action) && action >= 0 && action < 64 &&
    (action & 3) !== 3 && (action & 12) !== 12 && (action & 48) !== 48;
}

export function activeMode(segment, z) {
  return z >= 200 && z < 765 ? segment.profile.mode : 'foot';
}

export function sweepLane(z, hazard) {
  return ((Math.floor((z + 108) / 36) & 1) ? 1 : -1) * hazard.lane;
}

export function blocked(kind, x, z, hazard, air, slide) {
  switch (kind) {
    case 'gap': return air < 3;
    case 'beam': return slide < 1;
    case 'gate': return Math.abs(x - LANE * hazard.lane) > 48;
    case 'sweep': return Math.abs(x - LANE * sweepLane(z, hazard)) < 46;
    case 'wall': return true;
    default: throw new TypeError('Unknown obstruction');
  }
}

export class Runner {
  constructor(configuration) {
    this.config = Object.freeze(options(configuration));
    this.segment = course(this.config, this.config.profile, 0, 0);
    this.tick = this.z = this.x = this.vx = this.air = this.slide = this.cooldown = 0;
    this.branch = this.heading = this.camera = this.coins = this.opportunities = this.distance = 0;
    this.handoffs = this.turns = this.relics = this.deaths = 0;
    this.mode = 'foot';
    this.terminal = null;
    this.events = [];
  }

  event(type, detail = {}) {
    this.events.push({type, tick:this.tick, section:this.segment.index, ...detail});
  }

  end(cause, mark) {
    this.terminal = cause;
    this.deaths++;
    this.event('death', {cause, mark, z:this.z, x:this.x});
    return this;
  }

  step(action = 0) {
    if (!legal(action)) throw new TypeError('Illegal player action');
    if (this.terminal || this.tick >= LIMIT_TICKS) throw new RangeError('Run is closed');
    this.tick++;
    this.events.length = 0;
    const segment = this.segment;
    const oldZ = this.z;
    const oldX = this.x;
    this.z += segment.speed;
    this.distance += segment.speed;
    this.mode = activeMode(segment, this.z);
    const previousMode = activeMode(segment, oldZ);
    if (previousMode !== this.mode) {
      this.handoffs++;
      this.event('handoff', {from:previousMode, to:this.mode});
    }

    const steer = (action & 1) ? -1 : (action & 2) ? 1 : 0;
    const turn = (action & Actions.LEFT) ? -1 : (action & Actions.RIGHT) ? 1 : 0;
    if (turn && this.z >= segment.length - TURN_WINDOW) {
      if (!this.branch && segment.allowed && turn !== segment.allowed) return this.end('wrong-turn', segment.length);
      this.branch ||= turn;
    }
    const grip = this.mode === 'foot' ? segment.profile.grip : MODES[this.mode].grip;
    const drift = MODES[this.mode].drift * (((segment.identity >>> 12) & 1) ? 1 : -1);
    const target = steer * 13 + drift;
    const raw = this.x + (this.vx += clamp(target - this.vx, -grip, grip));
    this.x = clamp(raw, -136, 136);
    if (raw !== this.x) this.vx = 0;

    this.air = Math.max(0, this.air - 1);
    this.slide = Math.max(0, this.slide - 1);
    this.cooldown = Math.max(0, this.cooldown - 1);
    if (!this.cooldown && !this.air && !this.slide && (action & 12)) {
      this.air = (action & Actions.JUMP) ? (this.mode === 'sail' ? 18 : 15) : 0;
      this.slide = (action & Actions.SLIDE) ? 14 : 0;
      this.cooldown = 21;
    }
    const lean = this.branch * 4;
    const band = Math.min(40, Math.max(0, (this.z - 830) / 3));
    this.camera = Math.trunc((this.camera * 3 + segment.profile.view + this.branch * band) / 4);
    for (const hazard of segment.hazards) {
      if (oldZ < hazard.at && this.z >= hazard.at &&
          blocked(hazard.kind, this.x + lean, this.z, hazard, this.air, this.slide)) {
        return this.end(hazard.kind, hazard.at);
      }
    }
    for (const coin of segment.coins) {
      if (oldZ >= coin.at || this.z < coin.at) continue;
      this.opportunities++;
      const crossing = (oldX + lean - coin.lane * LANE) * segment.speed + (this.x - oldX) * (coin.at - oldZ);
      if (coin.lane === 2 || Math.abs(crossing) <= 34 * segment.speed) {
        this.coins++;
        this.event('coin', {at:coin.at, lane:coin.lane});
      }
    }

    if (this.z >= segment.length) {
      if (!this.branch) return this.end('missed-turn', segment.length);
      this.turns++;
      this.heading = (this.heading + this.branch + 4) % 4;
      if (this.turns % 5 === 0) {
        this.relics++;
        this.event('relic', {count:this.relics});
      }
      const next = continueRoute(this.config, segment, this.branch);
      this.event('turn', {branch:this.branch, heading:this.heading, next:next.profile.id, path:next.path});
      this.z -= segment.length;
      this.segment = next;
      this.branch = 0;
    }
    return this;
  }

  summary() {
    return {
      tick:this.tick, distance:this.distance, section:this.segment.index, z:this.z, x:this.x,
      vx:this.vx, mode:this.mode, air:this.air, slide:this.slide, cooldown:this.cooldown,
      branch:this.branch, heading:this.heading, camera:this.camera, path:this.segment.path,
      profile:this.segment.profile.id, coins:this.coins, opportunities:this.opportunities,
      relics:this.relics, handoffs:this.handoffs, turns:this.turns, deaths:this.deaths,
      terminal:this.terminal,
    };
  }
}
