import assert from 'node:assert/strict';
import test from 'node:test';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const server = fileURLToPath(new URL('../tools/server.mjs', import.meta.url));

for (const value of ['abc', '0', '-1', '70000', '1.5']) {
  // A separate argument starting with '-' is read by parseArgs as another option,
  // so negative ports are passed in the --port=VALUE form.
  const flag = value.startsWith('-') ? ['--port=' + value] : ['--port', value];
  test('server rejects --port ' + value + ' without a stack trace', () => {
    const result = spawnSync(process.execPath, [server, ...flag], { encoding: 'utf8', timeout: 5000 });
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /^Relic Path server: Invalid loopback port: /);
    assert.doesNotMatch(result.stderr, /\n\s+at /);
  });
}

test('server reports an unknown option without a stack trace', () => {
  const result = spawnSync(process.execPath, [server, '--bogus'], { encoding: 'utf8', timeout: 5000 });
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /^Relic Path server: /);
  assert.doesNotMatch(result.stderr, /\n\s+at /);
});

test('server still starts on a valid --port', async () => {
  const child = spawn(process.execPath, [server, '--port', '43918']);
  try {
    const line = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('server did not start')), 5000);
      child.stdout.on('data', chunk => { clearTimeout(timer); resolve(String(chunk)); });
      child.on('exit', code => { clearTimeout(timer); reject(new Error('exited ' + code)); });
    });
    assert.match(line, /127\.0\.0\.1:43918/);
  } finally {
    child.kill();
  }
});
