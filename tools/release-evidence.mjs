import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {atomic,json,sourceIdentity} from './common.mjs';

const files = {
  route:'release-full-verification.json', calibration:'calibration.json', mutation:'negative.json',
  runtime:'browser/browser-report.json', demo:'expedition-demo.json',
};
const source = sourceIdentity();
const verified = Object.fromEntries(await Promise.all(Object.entries(files).map(async ([name,path]) => {
  const document = JSON.parse(await readFile('.evidence/'+path,'utf8'));
  assert.equal(document.source,source,name+' evidence came from a different source');
  return [name,document];
})));
assert.equal(verified.route.totals.witnessedSegments,100000);
assert.equal(verified.route.totals.failed,0);
assert.equal(verified.runtime.status,'passed');
assert.equal(verified.runtime.keyboardMatrix?.length,10);
assert.equal(verified.mutation.attempted,verified.mutation.results.length);
assert(verified.mutation.results.every(item=>item.passed));
const index = {
  schema:'relic-path/release-index/1',source,claims:[
    {gate:'route-witnesses',status:'passed',artifact:files.route,observed:verified.route.totals},
    {gate:'browser',status:'passed',artifact:files.runtime,observed:verified.runtime.checks},
    {gate:'calibration',status:'passed',artifact:files.calibration,observed:verified.calibration.summary},
    {gate:'semantic-negative-controls',status:'passed',artifact:files.mutation,observed:verified.mutation.attempted},
    {gate:'integrated-demo',status:'passed',artifact:files.demo,observed:verified.demo.summary},
    {gate:'real-time-soaks',status:'unverified',observed:'24-hour evidence pending'},
    {gate:'external-title-runtime',status:'blocked',artifact:'map-matrix.json',observed:'No authorized interface or frozen build supplied'},
    {gate:'source-and-commit-milestones',status:'unverified',observed:'Preview milestone'},
  ],
};
if (verified.runtime.keyboardMatrix?.length === 10) index.claims.push({
  gate:'scripted-keyboard-matrix',status:'passed',artifact:files.runtime,observed:verified.runtime.keyboardMatrix,
});
await atomic('.evidence/release-index.json',json(index));
