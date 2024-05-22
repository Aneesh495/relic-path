import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir, mkdtemp, readFile, readdir, rm} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {parseArgs} from 'node:util';
import {atomic, digest, json, sourceIdentity} from './common.mjs';
import {replay} from '../src/replay.mjs';

const {values} = parseArgs({options:{
  chrome:{type:'string', default:process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome'},
  port:{type:'string',default:'4173'}, out:{type:'string',default:'.evidence/browser'},
}});
const address = `http://127.0.0.1:${Number(values.port)}/`;
const source = sourceIdentity();
const built = await fetch(address + 'build.json').then(res => res.json());
assert.equal(built.source,source,'Browser server source mismatch');
const output = resolve(values.out);
await mkdir(output,{recursive:true});
const temp = await mkdtemp(join(output,'browser-tmp-'));
const browser = spawn(values.chrome, [
  '--headless','--disable-extensions','--disable-background-networking','--disable-component-update',
  '--disable-sync','--disable-breakpad','--no-first-run','--no-default-browser-check',
  '--remote-debugging-address=127.0.0.1','--remote-debugging-port=0',
  '--user-data-dir='+temp,'about:blank',
], {stdio:'ignore'});
const closed = once(browser,'exit');
closed.catch(()=>{});
const report = {source,address,checks:[],screenshots:{},consoleErrors:[],failedRequests:[]};
let socket;
let browserFailed;
browser.on('error',error => {browserFailed=error;});
let id = 0;
const pending = new Map();

async function waitFor(check, predicate, timeout = 12_000) {
  const end = performance.now() + timeout;
  while (performance.now() < end) {
    if (browserFailed) throw browserFailed;
    if (await predicate()) return;
    await delay(40);
  }
  throw new Error('Timed out: '+check);
}

function method(method,params = {}) {
  const message = {id:++id,method,params};
  return new Promise((resolve,reject) => {
    const timeout = setTimeout(() => {pending.delete(message.id); reject(new Error('Browser command timeout: '+method));},8000);
    pending.set(message.id,{resolve,reject,timeout});
    socket.send(json(message));
  });
}

async function js(expression) {
  const result = await method('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? 'Browser evaluation failed');
  return result.result.value;
}

const val = id => `document.getElementById(${JSON.stringify(id)})`;
const read = id => js(val(id)+'.textContent');
async function point(selector) {
  return js(`(() => {const el=document.querySelector(${JSON.stringify(selector)}); el.scrollIntoView({block:'center',inline:'center'});const r=el.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
}

async function click(selector) {
  const p = await point(selector);
  await method('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',clickCount:1});
  await method('Input.dispatchMouseEvent',{type:'mouseReleased',...p,button:'left',clickCount:1});
}

async function key(code, key, duration = 85) {
  await method('Input.dispatchKeyEvent',{type:'keyDown',code,key});
  await delay(duration);
  await method('Input.dispatchKeyEvent',{type:'keyUp',code,key});
}

async function select(id, value) {
  await js(`(() => {const e=${val(id)};e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('change',{bubbles:true}));return e.value})()`);
}

async function snapshot(name) {
  const result = await method('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
  const bytes = Buffer.from(result.data,'base64');
  await atomic(join(output,name),bytes);
  report.screenshots[name] = digest(bytes);
}

async function navigate() {
  await method('Page.navigate',{url:address});
  await waitFor('trails ready',async()=> (await js('document.querySelectorAll(".trail-card").length')) === 10);
}

async function fileInput(path) {
  const {root} = await method('DOM.getDocument');
  const {nodeId} = await method('DOM.querySelector',{nodeId:root.nodeId,selector:'#trace-file'});
  await method('DOM.setFileInputFiles',{nodeId,files:[path]});
}

try {
  let port;
  await waitFor('Chrome debugging port',async () => {
    try { port = Number((await readFile(join(temp,'DevToolsActivePort'),'utf8')).split('\n')[0]); } catch {}
    return port > 0;
  });
  const cdp = `http://127.0.0.1:${port}/json/`;
  const version = await fetch(cdp+'version').then(res=>res.json());
  report.chrome = version.Browser;
  const tab = (await fetch(cdp+'list').then(res=>res.json())).find(target => target.type === 'page');
  socket = new WebSocket(tab.webSocketDebuggerUrl);
  await once(socket,'open');
  socket.onmessage = ({data}) => {
    const message = JSON.parse(data);
    if (message.method === 'Runtime.exceptionThrown') report.consoleErrors.push(message.params.exceptionDetails.exception?.description ?? 'Page exception');
    if (message.method === 'Network.loadingFailed' && !message.params.canceled) report.failedRequests.push(message.params.errorText);
    if (!pending.has(message.id)) return;
    const request = pending.get(message.id);
    clearTimeout(request.timeout);
    pending.delete(message.id);
    if (message.error) request.reject(new Error(message.error.message));
    else request.resolve(message.result);
  };
  await method('Runtime.enable');
  await method('Page.enable');
  await method('Network.enable');
  await method('Page.setDownloadBehavior',{behavior:'allow',downloadPath:output});
  await method('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  await navigate();
  await waitFor('ravine image',()=>js('document.fonts.ready.then(()=>true)'));
  await snapshot('expedition-desktop.png');

  await click('[data-panel=catalog]');
  await waitFor('title rows',async()=> (await read('catalog-status')).includes('49 of 49'));
  await js(`${val('catalog-filter')}.value='Gold Edition';${val('catalog-filter')}.dispatchEvent(new Event('input'))`);
  assert.equal(await read('catalog-status'),'2 of 49 scope entries');
  report.checks.push('Catalog loaded and filtered to both distinct Gold Editions');

  await click('[data-panel=expedition]');
  await select('seed','-1');
  await click('#primary-action');
  assert.equal(await read('view-status'),'READY');
  await select('seed','42057');
  await click('#primary-action');
  await waitFor('manual live',async()=> (await read('view-status')) === 'MANUAL LIVE');
  await key('KeyA','a');
  await key('ArrowUp','ArrowUp');
  await key('ArrowDown','ArrowDown');
  await key('Escape','Escape',25);
  await waitFor('pause',async()=> (await read('view-status')) === 'PAUSED');
  const frozen = await read('view-tick');
  await delay(180);
  assert.equal(await read('view-tick'),frozen);
  report.checks.push('Out-of-range seed rejected; manual drift, jump, slide, and keyboard pause exercised');
  await navigate();
  assert.equal(await read('view-status'),'PAUSED');
  report.checks.push('Reload recovered a paused, independently replayed checkpoint');
  await select('driver','frame');
  await click('#pause');
  await click('#telemetry summary');
  await waitFor('frame agent turn',async()=>Number(await read('turns')) >= 1 && await read('confidence') === '100%');
  await snapshot('expedition-frame-agent.png');
  await click('#pause');
  await click('#save');
  let download;
  await waitFor('trace download',async()=> {
    download = (await readdir(output)).find(name => /^relic-path-.*\.json$/.test(name));
    return Boolean(download);
  });
  const downloaded = join(output,download);
  const trace = JSON.parse(await readFile(downloaded,'utf8'));
  const verified = replay(trace,{source});
  assert(trace.actions.some(([action])=>action & 1));
  assert(trace.actions.some(([action])=>action & 4));
  assert(trace.actions.some(([action])=>action & 8));
  for (const type of ['pause','restore','switch','resume']) assert(trace.lifecycle.some(item=>item.type === type));
  report.checks.push('Frame pilot survives the first turn after recovery and exports verified manual and switched controls');
  report.download = {download,actions:verified.actions,events:verified.events,hash:digest(await readFile(downloaded))};

  await click('[data-panel=replay]');
  const bad = join(temp,'bad.json');
  await atomic(bad,'{}');
  await fileInput(bad);
  await waitFor('invalid trace rejected',async()=> (await read('replay-status')) === 'REJECTED');
  await fileInput(downloaded);
  await waitFor('trace independently verified',async()=> (await read('replay-status')) === 'VERIFIED');
  await click('#replay-toggle');
  await waitFor('replay completion',async()=> (await read('replay-status')) === 'PLAYBACK COMPLETE',18000);
  await click('#replay-reset');
  assert((await read('replay-position')).startsWith('Tick 0'));
  report.checks.push('Invalid replay rejected; downloaded trace played to its recorded end and rewound');

  await method('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await method('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  await click('[data-panel=expedition]');
  await click('#reset');
  await select('driver','manual');
  await click('#primary-action');
  const touch = await point('[data-control=right]');
  await method('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[touch]});
  await delay(130);
  await method('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  assert(await js('document.documentElement.scrollWidth===innerWidth'));
  await click('#reset');
  await js('window.scrollTo(0,0)');
  await delay(150);
  await snapshot('expedition-mobile.png');
  report.checks.push('390px viewport, touch drift, and run cancellation exercised');
  assert.deepEqual(report.consoleErrors,[]);
  assert.deepEqual(report.failedRequests,[]);
  report.status = 'passed';
} catch (error) {
  report.status = 'failed';
  report.problem = error.message;
  throw error;
} finally {
  await atomic(join(output,'browser-report.json'),json(report));
  socket?.close();
  browser.kill('SIGTERM');
  await Promise.race([closed.catch(()=>{}),delay(3400)]);
  await rm(temp,{recursive:true,force:true,maxRetries:2});
}
