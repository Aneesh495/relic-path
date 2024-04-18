import {replay} from './replay.mjs';
import {MAX_TRACE_BYTES} from './trace.mjs';

globalThis.onmessage = async ({data:file}) => {
  try {
    if (file.size > MAX_TRACE_BYTES) throw new Error('Trace exceeds the input limit');
    const trace = JSON.parse(await file.text());
    const result = replay(trace);
    globalThis.postMessage({trace, result});
  } catch (error) {
    globalThis.postMessage({error:error.message});
  }
};
