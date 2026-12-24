import {PROFILE_BY_ID} from "../src/profiles.mjs";
import assert from 'node:assert/strict';
import test from 'node:test';
import {Runner, Actions, encode} from '../src/engine.mjs';
import {Certified, PROFILES} from '../src/profiles.mjs';
import {rasterize,readFrame} from '../src/instrument.mjs';
import {observe} from '../src/observation.mjs';
import {FrameController} from '../src/control.mjs';
import {bank,openJournal} from '../src/journal.mjs';
import {Recorder,certifyClock} from '../src/trace.mjs';
import {replay} from '../src/replay.mjs';
import {controller} from '../tools/common.mjs';

test('branch choice and drift change independent axes',()=>{
  const r = new Runner();
  r.step(encode({turn:1,steer:-1}));
  assert.equal(r.branch,0);
  assert(r.x < 0);
  assert.equal(r.heading,0);
  assert.throws(()=>r.step(3),/Illegal player action/);
});

test('wrong turn and missed turn are terminal, cannot accept revives',()=>{
  const r = new Runner();
  const pilot = controller('structured','collect');
  while (r.z < 840) r.step(pilot.act(r)&15);
  r.step(r.segment.fork < 0 ? Actions.RIGHT : Actions.LEFT);
  assert.equal(r.terminal,'wrong-turn');
  assert.throws(()=>r.step(0),/Run is closed/);
  const missed = new Runner();
  while (!missed.terminal) missed.step(pilot.act(missed)&15);
  assert.equal(missed.terminal,'missed-turn');
});

for (const {id:profile} of PROFILES) test(`independent replay preserves ${profile} at both speeds`,()=>{
  for (const speed of ['standard','high']) for (const policy of ['avoid','collect']) {
    const r = new Recorder({profile,speed,policy,itinerary:'fixed'},'frame');
    const actor = controller('frame',policy);
    while (!r.run.terminal && r.run.turns < 3) r.advance(actor.act(r.run));
    const assessment = replay(r.finish());
    assert.equal(assessment.state.terminal,null);
    assert.equal(assessment.state.turns,3);
    if (policy === 'avoid') assert.equal(assessment.state.coins,0);
    else assert(assessment.state.coins>0);
  }
});

test('switched sensor provides uncertainty for masked or invalid frames',()=>{
  const r = new Runner({...Certified,fixture:'occluded'});
  const reading = readFrame(rasterize(observe(r)));
  assert.equal(reading.confidence,.75);
  const pilot = new FrameController('avoid');
  assert.equal(pilot.act({data:[],width:3,height:3}),0);
  assert.equal(pilot.confidence,0);
});

test('restore or death disqualifies a continuous soak',()=>{
  const r = new Recorder(Certified,'structured',{purpose:'soak',goal:{seconds:1}});
  r.audit('restore');
  assert.throws(()=>certifyClock(r.finish(),{tick:20,terminal:null}),/continuity/);
});

test('local journal deduplicates an ended manual run and discards invalid saved data',()=>{
  const journal = openJournal('{"version":9}');
  const trace = new Recorder({profile:'rime-bank'},'manual');
  trace.trace.runId = 'unique-a';
  trace.advance(0);
  const first = bank(journal,trace.finish());
  assert.equal(first.accounts['rime-bank'].distance,7);
  assert.equal(bank(first,trace.finish()),first);
  trace.audit('switch','frame');
  trace.trace.runId = 'unique-b';
  assert.equal(bank(first,trace.finish()),first);
});

test('pause and restore are preserved in portable recording',()=>{
  const r = new Recorder({},'structured');
  const pilot = controller('structured','collect');
  while (r.run.turns<1) r.advance(pilot.act(r.run));
  r.audit('pause');
  r.audit('restore');
  const trace = r.finish();
  assert.equal(replay(trace).state.turns,1);
  assert.deepEqual(trace.lifecycle.map(item=>item.type),['pause','restore']);
});

test('Avoid clears a fast raft gate without brushing the following coin',()=>{
  for(const driver of ['structured','frame']) {
    const r = new Recorder({profile:'ember-ridge',speed:'high',policy:'avoid',seed:187},driver);
    const agent = controller(driver,'avoid');
    while (!r.run.terminal && r.run.turns<153 && !r.run.coins) r.advance(agent.act(r.run));
    const assessment = replay(r.finish());
    assert.equal(assessment.state.turns,153);
    assert.equal(assessment.state.coins,0);
    assert.equal(assessment.state.terminal,null);
  }
});

test('journal preserves valid accounts beside malformed ones and rejects invalid awards', () => {
  const data = {version:1,relics:Number.MAX_SAFE_INTEGER,runs:['previous'],
    accounts:{'rime-bank':{distance:7,turns:2,coins:1},'sunken-ruins':null}};
  // Pick a second real profile regardless of its display name.
  data.accounts['rime-bank'] = null;
  const valid = {distance:8,turns:3,coins:2};
  const profiles = Object.keys(PROFILE_BY_ID);
  data.accounts[profiles.find(id=>id!=='rime-bank')] = valid;
  const journal = openJournal(JSON.stringify(data));
  assert.equal(journal.relics,Number.MAX_SAFE_INTEGER);
  assert.deepEqual(journal.accounts[profiles.find(id=>id!=='rime-bank')],valid);
  assert.equal(Object.hasOwn(journal.accounts,'rime-bank'),false);
  const trace = {runId:'new',driver:'manual',lifecycle:[],config:{profile:'rime-bank'},
    summary:{distance:1,turns:0,coins:1,relics:1,tick:1}};
  assert.equal(bank(journal,trace),journal);
  const safe = openJournal(null);
  for (const value of [-1,NaN,Infinity,0.5]) {
    assert.equal(bank(safe,{...trace,summary:{...trace.summary,relics:value}}),safe);
  }
  assert.equal(bank(safe,{...trace,runId:'x'.repeat(81)}),safe);
  assert.equal(bank(safe,trace).relics,1);
});

test('soak certification rejects malformed initial wall-clock anchors', () => {
  const observed = {tick:20, terminal:null, distance:1, turns:1, opportunities:1};
  const trace = {purpose:'soak', goal:{seconds:1}, lifecycle:[],
    clock:[[0,0,10000],[20,1000,11000]],
    timing:{maxLatenessMs:0,wallDurationMs:1000,lateness:btoa(String.fromCharCode(...Array(20).fill(0)))}};
  assert.equal(certifyClock(trace,observed),'diagnostic');
  for (const anchor of [[0,0], [0,0,'invalid'], [0,0,10000,0], [0,0,10000.5], {0:0,1:0,2:10000}]) {
    assert.throws(()=>certifyClock({...trace,clock:[anchor,trace.clock[1]]},observed),/clock/i);
  }
});
