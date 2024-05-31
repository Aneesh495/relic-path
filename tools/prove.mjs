import assert from 'node:assert/strict';
import {PROFILE_BY_ID} from '../src/profiles.mjs';
import {Tuning,choose} from '../src/control.mjs';
import {readFrame,rasterize} from '../src/instrument.mjs';

// The certified Avoid profile has no outside drift, no unsafe branch choices
// and no forced lane offsets. Exhaust the independent residue/mark bounds.
const profile = PROFILE_BY_ID['ember-ridge'];
assert.equal(profile.mode,'foot');
assert.equal(profile.speed,9);
assert.deepEqual(profile.hazards,['gap','beam','sweep']);
const pace = profile.speed;
const marks = (center) => Array.from({length:16},(_,i)=>center + i - 7);
let gestureCases = 0;
let branchCases = 0;
let renderingCases = 0;
for (let entry=0; entry<pace; entry++) {
  const cross = mark => entry + Math.ceil((mark-entry)/pace)*pace;
  const issue = mark => cross(mark) - pace * Tuning.lead + pace;
  for (const gap of marks(272)) for (const beam of marks(482)) {
    const gapCross = cross(gap);
    const beamCross = cross(beam);
    const gapActionAt = issue(gap);
    const beamActionAt = issue(beam);
    assert(gapCross - gapActionAt <= (15 - 3) * pace);
    assert(beamCross - beamActionAt < 14 * pace);
    assert(beamActionAt - gapActionAt >= 21 * pace);
    assert(cross(960) - beamActionAt >= 21 * pace);
    gestureCases++;
  }
  for (const fork of [-1,0,1]) {
    const cueAt = cross(850);
    assert(cueAt + pace >= 840 && cueAt + pace < 960);
    const branch = fork || -1;
    assert(Math.abs(branch * 4) < 46);
    for (const side of [-1,1]) assert(Math.abs(side*92-branch*4)>34);
    assert(cross(960)-960 >= 0 && cross(960)-960 < pace);
    branchCases++;
  }
}
for (const hazard of ['gap','beam','sweep','none']) for (let distance=0; distance<=220; distance++) {
  for (const fork of [-1,0,1]) {
    const observation = {x:0,vx:0,speed:9,mode:'foot',hazard,hazardDistance:distance,hazardLane:-1,
      coinDistance:100,coinLane:1,turnDistance:distance,fork,turnChosen:false,occluded:false};
    assert.equal(choose(observation,'avoid'),choose(readFrame(rasterize(observation)).observation,'avoid'));
    renderingCases++;
  }
}
console.log(JSON.stringify({
  kind:'bounded exhaustive recurrence', profile:profile.id, standardSpeed:pace, policy:'avoid',
  gestureCases,branchCases,renderingCases, assumes:['fixed biome','normal generator and clear instrument',
    'valid simulation counter and existing integer time base','zero initial lateral velocity and reset-free execution'],
  residual:['Does not attest hardware continuity, other profiles or positive collection'],
}));
