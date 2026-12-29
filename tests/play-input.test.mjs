import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Runner,Actions} from '../src/engine.mjs';
import {PlayInput,playCue} from '../src/play-input.mjs';
import {PROFILES} from '../src/profiles.mjs';

test('following early hazard and corner cues works at both paces in every profile',()=>{
  for (const profile of PROFILES) for (const speed of ['standard','high']) {
    const input = new PlayInput();
    const r = new Runner({profile:profile.id,speed,itinerary:'fixed'});
    let earlier = '';
    for (let tick=0;tick<480 && !r.terminal && r.turns<2;tick++) {
      const cue = input.cue(r);
      const target = cue?.control;
      const lane = target === 'left' || target === 'right';
      // Steering corrects to center before non-gate marks, as a player would.
      const offset = (lane ? (target === 'left' ? -92 : 92) : cue?.instruction === 'Hold this lane' ? Math.sign(r.x)*92 : 0) - r.x - r.vx*1.6;
      if (Math.abs(offset)>13) input.tap('drift',offset<0?'left':'right');
      if (target && !lane && cue.status === 'approach' && target !== earlier) {
        input.tap('pressed',target === 'turn' ? 'turnLeft' : target);
        earlier = target;
      }
      if (!cue) earlier = '';
      r.step(input.next(r));
    }
    assert.equal(r.terminal,null,profile.id+' '+speed);
    assert.equal(r.turns,2,profile.id+' '+speed);
  }
});

test('a held gesture fires once and independently held drift survives a release',()=>{
  const r = new Runner();
  const input = new PlayInput();
  input.hold('keyboard-A','left');
  input.hold('touch-1','left');
  input.hold('keyboard-up','jump');
  assert.equal(input.next(r),1|Actions.JUMP);
  input.release('touch-1',true);
  assert.equal(input.next(r),1);
  input.release('keyboard-A');
  assert.equal(input.next(r),0);
});

test('cancelled tap and pause cannot carry a gesture into a later tick',()=>{
  const r = new Runner();
  const input = new PlayInput();
  input.hold('pointer-2','jump');
  input.release('pointer-2',true);
  assert.equal(input.next(r),0);
  while (!input.cue(r)) r.step(0);
  input.tap('jump','jump');
  assert.equal(input.next(r),0);
  input.clear();
  while (r.z<r.segment.hazards[0].at-9) r.step(input.next(r));
  assert.equal(input.next(r),0);
});

test('pointer cancellation removes a queued jump, but normal release preserves it',()=>{
  for (const cancelled of [true,false]) {
    const r = new Runner();
    const input = new PlayInput();
    while (!input.cue(r)) r.step(0);
    assert.equal(input.cue(r).status,'approach');
    input.hold('pointer-1','jump');
    assert.equal(input.next(r),0);
    assert.equal(input.cue(r).status,'queued');
    input.release('pointer-1',cancelled);
    assert.equal(input.cue(r).status,cancelled?'approach':'queued');
    let jumped=false;
    while(r.z<r.segment.hazards[0].at-9){
      const action=input.next(r);
      jumped ||= Boolean(action&Actions.JUMP);
      r.step(action);
    }
    assert.equal(jumped,!cancelled);
  }
});

test('cancelling one of two queued jump sources preserves the other',()=>{
  const r=new Runner(), input=new PlayInput();
  while (!input.cue(r)) r.step(0);
  input.hold('pointer-1','jump');
  input.hold('pointer-2','jump');
  input.next(r);
  input.release('pointer-2',true);
  assert.equal(input.cue(r).status,'queued');
  input.release('pointer-1',true);
  assert.equal(input.cue(r).status,'approach');
});

test('queued turn cue describes the chosen direction and ignores stale sections',()=>{
  const r=new Runner();
  r.z=r.segment.length-180;
  r.branch=0;
  const direction=r.segment.fork < 0 ? 'turnRight' : 'turnLeft';
  const queued={section:r.segment.index,at:r.segment.length,control:direction};
  const next=playCue(r,queued);
  assert.equal(next.status,'queued');
  assert.equal(next.control,direction);
  assert.equal(next.instruction,direction==='turnLeft'?'← Turn left':'Turn right →');
  const stale=playCue(r,{...queued,section:r.segment.index-1});
  assert.notEqual(stale.status,'queued');
});

test('gate drift cues correct overshoot on either side instead of steering farther away',()=>{
  let checked=0;
  const lanes=new Set();
  for (const profile of PROFILES) for (const seed of [0,2,5]) {
    const r=new Runner({profile:profile.id,seed,speed:'standard',itinerary:'fixed'});
    const gate=r.segment.hazards.find(item=>item.kind==='gate');
    if (!gate) continue;
    r.z=gate.at-20;
    r.x=gate.lane*136;
    const overshot=playCue(r);
    assert.equal(overshot.control,gate.lane<0?'right':'left',profile.id);
    assert.match(overshot.instruction,gate.lane<0?/Drift right/:/Drift left/);
    r.x=0;
    assert.equal(playCue(r).control,gate.lane<0?'left':'right',profile.id);
    r.x=gate.lane*92;
    assert.equal(playCue(r).instruction,'Hold this lane');
    lanes.add(gate.lane);
    checked++;
  }
  assert.ok(checked>=6);
  assert.deepEqual([...lanes].sort(),[-1,1]);
});

test('unexpected capture loss cancels a held button but implicit loss after pointerup preserves queue',()=>{
  for (const released of [false,true]) {
    const input=new PlayInput(), r=new Runner();
    while (!input.cue(r)) r.step(0);
    input.hold('button-1','jump');
    assert.equal(input.next(r),0);
    assert.equal(input.cue(r).status,'queued');
    if (released) input.release('button-1');
    input.captureLost('button-1');
    assert.equal(input.cue(r).status,released?'queued':'approach');
  }
  const input=new PlayInput(), r=new Runner();
  input.hold('button-2','jump');
  input.captureLost('button-2');
  assert.equal(input.next(r),0,'loss before the next tick must remove a pending gesture');
});
