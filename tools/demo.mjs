import {parseArgs} from 'node:util';
import {options} from '../src/course.mjs';
import {replay} from '../src/replay.mjs';
import {atomic,json,sourceIdentity} from './common.mjs';
import {runCase} from './run-case.mjs';

const {values} = parseArgs({options:{out:{type:'string',default:'.evidence/expedition-demo.json'}}});
const source = sourceIdentity();
const configuration = options({seed:42057,profile:'razor-bend',policy:'collect',speed:'high'});
const trace = runCase({id:'integrated-demo',config:configuration,driver:'frame',sections:14},source,'recording');
const result = replay(trace,{source,config:configuration});
if (result.state.turns !== 14 || result.state.terminal || result.state.handoffs < 2 || result.state.coins <= 0) {
  throw new Error('Demonstration did not complete its required traversal');
}
await atomic(values.out,json(trace));
console.log(json({path:values.out,source,result,firstTransitions:trace.events.filter(e=>e.type==='turn'||e.type==='handoff').slice(0,9)}));
