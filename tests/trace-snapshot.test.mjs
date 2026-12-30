import test from 'node:test';
import assert from 'node:assert/strict';
import {Recorder, validateEncoding} from '../src/trace.mjs';

test('finished traces are independent snapshots of later actions and nested metadata', () => {
  const goal={labels:['first']};
  const rec=new Recorder({},'manual',{goal});
  rec.advance(0);
  rec.audit('pause',{notes:['before']});
  const timing={samples:[1]};
  const saved=rec.finish(timing);
  const prior=JSON.stringify(saved);
  rec.advance(0); // same action mutates the last run-length pair
  rec.trace.lifecycle[0].detail.notes.push('after');
  goal.labels.push('second');
  timing.samples.push(2);
  assert.equal(JSON.stringify(saved),prior);
  assert.equal(validateEncoding(saved),1);
  const second=rec.finish();
  assert.equal(validateEncoding(second),2);
  second.actions[0][1]=999;
  assert.equal(validateEncoding(rec.finish()),2);
});

test('recorded goal and lifecycle metadata capture their values at recording time', () => {
  const goal = { labels: ['original'] };
  const detail = { notes: ['paused'] };
  const rec = new Recorder({}, 'manual', {goal});
  rec.advance(0);
  rec.audit('pause', detail);
  goal.labels.push('later edit');
  detail.notes.push('later edit');
  const saved = rec.finish();
  assert.deepEqual(saved.goal, {labels:['original']});
  assert.deepEqual(saved.lifecycle[0].detail, {notes:['paused']});
  rec.audit('resume', detail);
  detail.notes[0] = 'changed';
  assert.deepEqual(rec.finish().lifecycle[1].detail, {notes:['paused','later edit']});
});
