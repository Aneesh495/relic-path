import {replay} from '../src/replay.mjs';
import {MAX_TRACE_BYTES} from '../src/trace.mjs';
import {boundedRead,verifyBundle} from './bundle.mjs';
import {parseToolArgs,json,sourceIdentity} from './common.mjs';
import {verifyPilot} from './pilot-verify.mjs';

try {

const {values,positionals} = parseToolArgs('verify', {allowPositionals:true,options:{
  bundle:{type:'boolean'},source:{type:'string'},allowForeign:{type:'boolean'},
}});
if (positionals.length !== 1) throw new Error('Usage: node tools/verify.mjs [--bundle] [--source SHA] TRACE_OR_DIRECTORY');
const source = values.allowForeign ? values.source : values.source ?? sourceIdentity();
let result;
if (values.bundle) result = await verifyBundle(positionals[0],source);
else {
  const trace = JSON.parse(await boundedRead(positionals[0],MAX_TRACE_BYTES));
  result = replay(trace,{source});
  if (trace.purpose === 'soak') verifyPilot(trace);
}
console.log(json(values.bundle ? {source:result.source,level:result.level,totals:result.totals,verifyMs:result.verifyMs} : result).trimEnd());
if (result.totals?.failed) process.exitCode = 1;
} catch (error) {
  const reason = error && error.code ? error.code : (error && error.message ? error.message : String(error));
  console.error('Relic Path verify: ' + reason);
  process.exitCode = 1;
}
