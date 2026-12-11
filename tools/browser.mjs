import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir, mkdtemp, readFile, readdir, rm} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {parseArgs} from 'node:util';
import {atomic, controller, digest, json, sourceIdentity} from './common.mjs';
import {replay} from '../src/replay.mjs';
import {Runner} from '../src/engine.mjs';
import {PROFILES} from '../src/profiles.mjs';

const {values} = parseArgs({options:{
  chrome:{type:'string', default:process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome'},
  port:{type:'string',default:'4173'}, out:{type:'string',default:'.evidence/browser'}, matrix:{type:'boolean'},
}});
const address = `http://127.0.0.1:${Number(values.port)}/`;
const source = sourceIdentity();
const catalog = JSON.parse(await readFile(new URL('../public/catalog.json',import.meta.url),'utf8'));
const catalogCount = catalog.entries.length;
const built = await fetch(address + 'build.json').then(res => res.json());
assert.equal(built.source,source,'Browser server source mismatch');
const output = resolve(values.out);
await mkdir(output,{recursive:true});
const temp = await mkdtemp(join(output,'browser-tmp-'));
const downloads = join(temp,'verified-downloads');
await mkdir(downloads);
const browser = spawn(values.chrome, [
  '--headless','--disable-extensions','--disable-background-networking','--disable-component-update',
  '--disable-sync','--disable-breakpad','--no-first-run','--no-default-browser-check',
  '--remote-debugging-address=127.0.0.1','--remote-debugging-port=0',
  '--user-data-dir='+temp,'about:blank',
], {stdio:['ignore','ignore','pipe']});
const closed = once(browser,'exit');
closed.catch(()=>{});
const report = {source,address,checks:[],screenshots:{},consoleErrors:[],failedRequests:[]};
let socket;
let browserFailed;
let browserStderr = '';
browser.stderr.setEncoding('utf8');
browser.stderr.on('data',text=>{ browserStderr=(browserStderr+text).slice(-3500); });
browser.once('exit',(code,signal)=>{
  if (!socket) browserFailed = new Error('Chrome startup exited '+(signal ?? code)+' '+browserStderr);
});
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

async function browserMatrix() {
  const codebook = [
    [1,'KeyA','a'], [2,'KeyD','d'], [4,'ArrowUp','ArrowUp'], [8,'ArrowDown','ArrowDown'],
    [16,'ArrowLeft','ArrowLeft'], [32,'ArrowRight','ArrowRight'],
  ];
  report.keyboardMatrix = [];
  for (const profile of PROFILES) {
    const config = {profile:profile.id,seed:42057,itinerary:'fixed',speed:'standard',policy:'avoid'};
    const route = new Runner(config);
    const pilot = controller('structured','avoid');
    const inputs = [];
    while (!route.terminal && !route.turns) {
      const input = pilot.act(route);
      inputs.push(input);
      route.step(input);
    }
    assert.equal(route.terminal,null);
    await select('profile',profile.id);
    await select('driver','manual');
    await select('itinerary','fixed');
    await select('policy','avoid');
    const before = await readdir(downloads);
    // Schedule against the visible tick. The application receives only the
    // same keydown/keyup events used by a manual player.
    await js(`(() => {
      const inputs=${JSON.stringify(inputs)}, keys=${JSON.stringify(codebook)};
      let previous=0;
      const ticker=document.getElementById('view-tick');
      const read=()=>Number(ticker.textContent.split(' ').at(-1));
      const send=(value)=> {
        for (const [bit,code,key] of keys) if ((value^previous)&bit) {
          document.body.dispatchEvent(new KeyboardEvent(value&bit?'keydown':'keyup',{key,code,bubbles:true}));
        }
        previous=value;
      };
      const observer=new MutationObserver(()=>{
        if(document.getElementById('view-status').textContent!=='MANUAL LIVE') return;
        const index=read();
        send(inputs[index]??0);
        if(index>=inputs.length) observer.disconnect();
      });
      observer.observe(ticker,{childList:true});
    })()`);
    await click('#primary-action');
    await waitFor('completed keyboard section '+profile.id,async()=> Number(await read('turns')) >= 1,11000);
    await click('#reset');
    await waitFor('run ended',async()=> (await read('view-status'))==='ENDED');
    await click('#save');
    let file;
    await waitFor('keyboard trace '+profile.id,async()=> {
      file = (await readdir(downloads)).find(name=>!before.includes(name) && /^relic-path-.*\.json$/.test(name));
      return Boolean(file);
    });
    const bytes = await readFile(join(downloads,file));
    const trace = JSON.parse(bytes);
    const proof = replay(trace,{source,driver:'manual',config:route.config});
    assert.equal(proof.state.terminal,null);
    assert.equal(proof.state.coins,0);
    await atomic(join(output,file),bytes);
    report.keyboardMatrix.push({profile:profile.id,sectionCount:proof.state.turns,inputs:proof.actions,
      file,sha256:digest(bytes)});
  }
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
  await method('Page.setDownloadBehavior',{behavior:'allow',downloadPath:downloads});
  await method('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  await navigate();
  await waitFor('ravine image',()=>js('document.fonts.ready.then(()=>true)'));
  await snapshot('expedition-desktop.png');

  await click('[data-panel=catalog]');
  await waitFor('title rows',async()=> (await read('catalog-status')) === `${catalogCount} of ${catalogCount} scope entries`);
  await js(`${val('catalog-filter')}.value='Gold Edition';${val('catalog-filter')}.dispatchEvent(new Event('input'))`);
  assert.equal(await read('catalog-status'),`2 of ${catalogCount} scope entries`);
  report.checks.push('Catalog loaded and filtered to both distinct Gold Editions');

  await click('[data-panel=expedition]');
  await select('seed','-1');
  await click('#primary-action');
  assert.equal(await read('view-status'),'READY');
  await select('seed','42057');
  await click('#primary-action');
  await waitFor('manual live',async()=> (await read('view-status')) === 'MANUAL LIVE');
  await key('KeyA','a');
  await waitFor('advance jump cue',async()=> (await read('cue-detail')).startsWith('Broken span in'));
  await key('KeyW','w',70);
  await waitFor('advance slide cue',async()=> (await read('cue-detail')).startsWith('Low beam in'));
  await key('KeyS','s',70);
  await waitFor('advance turn cue',async()=> (await read('cue-detail')).startsWith('Corner in'));
  const leftCorner = (await read('cue-action')).includes('left');
  await key(leftCorner?'ArrowLeft':'ArrowRight',leftCorner?'ArrowLeft':'ArrowRight',70);
  await waitFor('manual cue-driven first turn',async()=> Number(await read('turns')) === 1);
  await key('Escape','Escape',25);
  await waitFor('pause',async()=> (await read('view-status')) === 'PAUSED');
  const frozen = await read('view-tick');
  await delay(180);
  assert.equal(await read('view-tick'),frozen);
  report.checks.push('Out-of-range seed rejected; early jump, slide and turn inputs cleared the first trail at visible cues');
  await navigate();
  assert.equal(await read('view-status'),'PAUSED');
  report.checks.push('Reload recovered a paused, independently replayed checkpoint');
  const manualTurns = Number(await read('turns'));
  await select('driver','frame');
  await click('#pause');
  await click('#telemetry summary');
  await waitFor('frame agent turn',async()=>Number(await read('turns')) > manualTurns && await read('confidence') === '100%');
  await snapshot('expedition-frame-agent.png');
  await click('#pause');
  await click('#save');
  let download;
  await waitFor('trace download',async()=> {
    download = (await readdir(downloads)).find(name => /^relic-path-.*\.json$/.test(name));
    return Boolean(download);
  });
  const bytes = await readFile(join(downloads,download));
  const downloaded = join(output,download);
  const trace = JSON.parse(bytes);
  const verified = replay(trace,{source});
  assert(trace.actions.some(([action])=>action & 1));
  assert(trace.actions.some(([action])=>action & 4));
  assert(trace.actions.some(([action])=>action & 8));
  for (const type of ['pause','restore','switch','resume']) assert(trace.lifecycle.some(item=>item.type === type));
  report.checks.push('Frame pilot survives the first turn after recovery and exports verified manual and switched controls');
  await atomic(downloaded,bytes);
  report.download = {download,actions:verified.actions,events:verified.events,hash:digest(bytes)};

  await click('#replay-last');
  await waitFor('direct replay verified',async()=> (await read('replay-status')) === 'VERIFIED');
  report.checks.push('Direct run replay used the independent worker without a file round trip');
  const bad = join(temp,'bad.json');
  await atomic(bad,'{}');
  await fileInput(bad);
  await waitFor('invalid trace rejected',async()=> (await read('replay-status')) === 'REJECTED');
  await fileInput(downloaded);
  await waitFor('trace independently verified',async()=> (await read('replay-status')) === 'VERIFIED');
  await fileInput(downloaded);
  await waitFor('same file reload',async()=> (await read('replay-status')) === 'VERIFIED');
  await click('#replay-toggle');
  const replayStarted = performance.now();
  await waitFor('replay completion',async()=> (await read('replay-status')) === 'PLAYBACK COMPLETE',25000);
  const playbackElapsed = performance.now()-replayStarted;
  const expectedElapsed = verified.actions * 50;
  assert(Math.abs(playbackElapsed-expectedElapsed)<750,'Replay drifted from the fixed tick clock');
  report.playback = {expectedMs:expectedElapsed,observedMs:Math.round(playbackElapsed)};

  await click('#replay-reset');
  assert((await read('replay-position')).startsWith('Tick 0'));
  report.checks.push('Invalid replay rejected; same-file upload revalidated, played at the recorded pace, and rewound');

  await click('[data-panel=expedition]');
  await click('#reset');
  await waitFor('close the earlier expedition',async()=> (await read('view-status'))==='ENDED');
  if (values.matrix) await browserMatrix();
  report.viewportChecks = [];
  for (const [width,height,mobile] of [[320,568,true],[768,1024,true],[844,390,true],[1140,790,false]]) {
    await method('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1.25,mobile});
    await method('Emulation.setPageScaleFactor',{pageScaleFactor:1});
    const actual = await js(`(() => {
      const [scene,panel]=[document.querySelector('#race-view'),document.querySelector('.layout .settings')]
        .map(node=>node.getBoundingClientRect());
      return {page:document.documentElement.scrollWidth,client:document.documentElement.clientWidth,visual:visualViewport.width,
        separated:scene.right<=panel.left+1 || scene.bottom<=panel.top+1};
    })()`);
    assert(actual.separated,`Game and controls overlap at ${width} × ${height}`);
    if (mobile) assert.equal(actual.client,width);
    assert.equal(actual.page,actual.client,`Horizontal overflow at ${width} × ${height}`);
    report.viewportChecks.push({width,height,mobile,...actual});
  }
  await method('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await method('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  await method('Emulation.setPageScaleFactor',{pageScaleFactor:1});
  await navigate();
  assert.equal(await read('view-status'),'READY');
  await js('window.scrollTo(0,0)');
  const geometry = await js('({vw:innerWidth,sw:document.documentElement.scrollWidth,x:scrollX,y:scrollY,visual:visualViewport.width,scale:visualViewport.scale})');
  report.mobileViewport = geometry;
  assert.deepEqual(geometry,{vw:390,sw:390,x:0,y:0,visual:390,scale:1});
  await snapshot('expedition-mobile.png');
  const tap = async selector => {
    const location = await point(selector);
    await method('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[location]});
    await delay(62);
    await method('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  };
  await tap('#primary-action');
  await waitFor('touch start',async()=> (await read('view-status'))==='MANUAL LIVE');
  const touch = await point('[data-control=right]');
  await method('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[touch]});
  await delay(135);
  await method('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await waitFor('mobile jump cue',async()=> (await read('cue-detail')).startsWith('Broken span in'));
  const trail = await point('#world');
  await method('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[trail]});
  await method('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:trail.x,y:trail.y-46}]});
  await method('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await waitFor('mobile swiped past the gap',async()=> (await read('cue-detail')).startsWith('Low beam in'));
  await tap('#scene-pause');
  await waitFor('in-view touch pause',async()=> (await read('view-status')) === 'PAUSED');
  const pausedTrace = await js("JSON.parse(localStorage.getItem('relic-path/session-v1'))");
  assert(pausedTrace.actions.some(([action])=>action & 4),'Touch swipe jump missing from actual trace');
  assert(pausedTrace.actions.some(([action])=>action & 2),'Touch drift missing from actual trace');
  assert.equal(pausedTrace.summary.terminal,null);
  await tap('#reset');
  await waitFor('touch cancel',async()=> (await read('view-status')) === 'ENDED');
  const phoneTrace = await js("JSON.parse(localStorage.getItem('relic-path/session-v1'))");
  assert.equal(phoneTrace.lifecycle.at(-1).type,'restart');
  report.checks.push('320px through desktop, landscape fit, touch drift, swipe jump and in-view pause verified');
  assert.deepEqual(report.consoleErrors,[]);
  assert.deepEqual(report.failedRequests,[]);
  report.status = 'passed';
} catch (error) {
  report.status = 'failed';
  report.problem = error.message;
  if (browserStderr) report.browserStderr = browserStderr;
  if (!socket && browserStderr) console.error(browserStderr);
  throw error;
} finally {
  await atomic(join(output,'browser-report.json'),json(report));
  socket?.close();
  browser.kill('SIGTERM');
  await Promise.race([closed.catch(()=>{}),delay(3400)]);
  await rm(temp,{recursive:true,force:true,maxRetries:2});
}
