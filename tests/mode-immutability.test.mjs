import assert from 'node:assert/strict';
import test from 'node:test';
import { MODES } from '../src/profiles.mjs';

test('pinned mode definitions cannot change between simulated expeditions', () => {
  const original = MODES.foot.grip;
  try {
    assert.throws(() => { MODES.foot.grip = original + 1; }, TypeError);
    assert.equal(MODES.foot.grip, original);
    for (const mode of Object.values(MODES)) assert.ok(Object.isFrozen(mode));
  } finally {
    if (MODES.foot.grip !== original) MODES.foot.grip = original;
  }
});
