import {encode} from './engine.mjs';
import {LANE, TURN_WINDOW} from './profiles.mjs';

const APPROACH = 195;
const TURN_APPROACH = 212;
const gestureFor = {gap:'jump', beam:'slide'};
const gestures = {jump:['↑','Jump','Broken span',10], slide:['↓','Slide','Low beam',11]};
const steerKeys = ['left','right'];
const turnKeys = ['turnLeft','turnRight'];

function target(runner) {
  const {segment,z} = runner;
  const hazard = segment.hazards.find(mark => mark.at > z && mark.at - z <= APPROACH);
  if (hazard) return {kind:hazard.kind, at:hazard.at, lane:hazard.lane, distance:hazard.at-z};
  const distance = segment.length - z;
  if (distance <= TURN_APPROACH) return {kind:'turn', at:segment.length, lane:segment.fork,distance};
  return null;
}

function canStart(runner, cue, control) {
  const speed = runner.segment.speed;
  if (cue.kind === 'turn') return cue.distance <= TURN_WINDOW + speed;
  return cue.distance <= gestures[control][3] * speed && runner.cooldown <= 1 && runner.air <= 1 && runner.slide <= 1;
}

function matching(control, cue) {
  return cue && (control === gestureFor[cue.kind] || cue.kind === 'turn' && turnKeys.includes(control));
}

export function playCue(runner, queued = null) {
  const cue = target(runner);
  if (!cue) return null;
  const pending = queued?.section === runner.segment.index && queued.at === cue.at && matching(queued.control,cue);
  const distance = Math.ceil(cue.distance / 10);
  if (cue.kind === 'turn') {
    const branch = runner.branch || cue.lane;
    const instruction = branch < 0 ? '← Turn left' : branch > 0 ? 'Turn right →' : '← Choose a fork →';
    const control = branch < 0 ? 'turnLeft' : branch > 0 ? 'turnRight' : 'turn';
    if (runner.branch) return {instruction:branch < 0 ? '← Left turn locked' : 'Right turn locked →', detail:'Stay on the path', control, status:'locked'};
    if (pending) return {instruction:queued.control === 'turnLeft' ? '← Turn left' : 'Turn right →',detail:'Turn queued',control:queued.control,status:'queued'};
    return {instruction,detail:canStart(runner,cue,control) ? 'Turn now' : 'Corner in '+distance+' m',control,
      status:canStart(runner,cue,control) ? 'now' : 'approach'};
  }
  const control = gestureFor[cue.kind];
  if (control) {
    const [key,action,name] = gestures[control];
    const ticks = Math.ceil(cue.distance / runner.segment.speed);
    const covered = control === 'jump' ? runner.air >= ticks+3 : runner.slide >= ticks+1;
    if (covered) return {instruction:control === 'jump' ? 'Jump in progress' : 'Slide in progress',detail:name,control,status:'locked'};
    if (pending) return {instruction:key+' '+action, detail:action+' queued',control,status:'queued'};
    const now = canStart(runner,cue,control);
    return {instruction:key+' '+action,detail:now ? name+' · Now' : name+' in '+distance+' m',control,status:now ? 'now' : 'approach'};
  }
  if (cue.kind === 'gate') {
    const displacement = LANE * cue.lane - runner.x;
    const direction = displacement < 0 ? 'left' : 'right';
    const aligned = Math.abs(displacement) <= 32;
    return {instruction:aligned ? 'Hold this lane' : direction === 'left' ? 'A · Drift left' : 'Drift right · D',
      detail:'Open gate in '+distance+' m',control:aligned ? null : direction,status:aligned ? 'locked':'now'};
  }
  if (cue.kind === 'sweep') {
    return {instruction:'Stay in the middle',detail:'Swinging arm in '+distance+' m',control:null,status:'approach'};
  }
  return {instruction:'Blocked path',detail:'Wall in '+distance+' m',control:null,status:'now'};
}

export function runExit(terminal) {
  switch (terminal) {
    case 'gap': return 'You fell at a broken span. Tap jump when the span cue appears to queue your jump.';
    case 'beam': return 'You hit a low beam. Tap slide when the beam cue appears.';
    case 'gate': return 'You missed the open lane. Follow the lit lane at the gate.';
    case 'sweep': return 'The arm caught you. Stay in the middle when it crosses.';
    case 'wrong-turn': return 'You chose the closed corner. Follow the marked arrow.';
    case 'missed-turn': return 'You reached the corner without turning. Tap its arrow to queue the turn.';
    case 'wall': return 'A wall blocked the trail.';
    default: return 'Download a trace to replay this expedition.';
  }
}

export class PlayInput {
  constructor() {
    this.held = new Map();
    this.pressed = new Map();
    this.queued = null;
  }

  hold(source, control) {
    if (this.held.has(source)) return;
    this.held.set(source,control);
    this.pressed.set(source,control);
  }

  tap(source, control) {
    this.pressed.set(source,control);
  }

  release(source, cancelled = false) {
    this.held.delete(source);
    if (cancelled) {
      this.pressed.delete(source);
      if (this.queued?.sources.delete(source) && this.queued.sources.size === 0) this.queued = null;
    }
  }

  captureLost(source) {
    // Pointerup and pointercancel release the held source before implicit
    // capture loss. An unexpected loss while still held is a cancellation.
    if (this.held.has(source)) this.release(source,true);
  }

  clear() {
    this.held.clear();
    this.pressed.clear();
    this.queued = null;
  }

  next(runner) {
    const cue = target(runner);
    const pressed = [...this.pressed.entries()];
    const active = new Set([...this.held.values(),...this.pressed.values()]);
    this.pressed.clear();
    const steer = Number(active.has(steerKeys[1])) - Number(active.has(steerKeys[0]));
    let gesture = null;
    let turn = 0;
    if (this.queued && (this.queued.section !== runner.segment.index || this.queued.at !== cue?.at)) this.queued = null;
    // A fresh opposite input during the preview can replace a queued choice
    // until the simulator actually latches it.
    for (const [source,control] of pressed) {
      if (matching(control,cue)) {
        if (this.queued?.control === control) this.queued.sources.add(source);
        else this.queued = {control,section:runner.segment.index,at:cue.at,sources:new Set([source])};
      } else if (control === 'jump' || control === 'slide') {
        gesture = control;
      }
    }
    if (this.queued && canStart(runner,cue,this.queued.control)) {
      const {control} = this.queued;
      if (cue.kind === 'turn') turn = control === 'turnLeft' ? -1 : 1;
      else gesture = control;
      this.queued = null;
    }
    return encode({steer,jump:gesture === 'jump',slide:gesture === 'slide',turn});
  }

  cue(runner) {
    return playCue(runner,this.queued);
  }
}
