import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const tool = name => fileURLToPath(new URL('../tools/' + name + '.mjs', import.meta.url));
const run = (name, ...args) => spawnSync(process.execPath, [tool(name), ...args], { encoding: 'utf8', timeout: 20000 });

const tools = [
  ['demo', 'demo'],
  ['campaign', 'campaign'],
  ['calibrate', 'calibration'],
  ['negative', 'negative controls'],
  ['verify', 'verify'],
  ['soak', 'soak'],
  ['browser', 'browser'],
];

for (const [name, label] of tools) {
  test(name + ' reports an unknown option on one line', () => {
    const result = run(name, '--bogus-flag');
    assert.equal(result.status, 1, result.stderr);
    assert.ok(result.stderr.startsWith('Relic Path ' + label + ': Unknown option'), result.stderr);
    assert.doesNotMatch(result.stderr, /\n\s+at /);
  });
}

for (const name of ['demo', 'campaign', 'calibrate', 'soak', 'browser']) {
  test(name + ' reports a missing --out value on one line', () => {
    const result = run(name, '--out');
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /^Relic Path .+: Option '--out <value>' argument missing/);
    assert.doesNotMatch(result.stderr, /\n\s+at /);
  });

  test(name + ' rejects an empty --out value', () => {
    const result = run(name, '--out=');
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /^Relic Path .+: --out needs a non-empty value/);
    assert.doesNotMatch(result.stderr, /\n\s+at /);
  });
}

test('demo still writes its recording with a valid --out', () => {
  const result = run('demo', '--out', '.evidence/cli-args-demo.json');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /"path":"\.evidence\/cli-args-demo\.json"/);
});

test('verify reports a missing trace on one line', () => {
  const result = run('verify', '/no/such');
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /^Relic Path verify: ENOENT/);
  assert.doesNotMatch(result.stderr, /\n\s+at /);
});

test('build reports an unexpected positional argument on one line', () => {
  const result = run('build', '/no/such/dir/out');
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /^Relic Path build: Unexpected argument/);
  assert.doesNotMatch(result.stderr, /\n\s+at /);
});
