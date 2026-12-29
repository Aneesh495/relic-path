import {World, modeText} from './world.mjs';
import {Sound} from './audio.mjs';
import {choose, FrameController} from './control.mjs';
import {options} from './course.mjs';
import {Runner} from './engine.mjs';
import {PlayInput, playCue, runExit} from './play-input.mjs';
import {GAUGES, HEIGHT, WIDTH, rasterize} from './instrument.mjs';
import {observe} from './observation.mjs';
import {bank, openJournal, SHELF} from './journal.mjs';
import {LIMIT_TICKS, PROFILES, TICK_HZ} from './profiles.mjs';
import {replay} from './replay.mjs';
import {Recorder} from './trace.mjs';

const get = (id) => document.getElementById(id);
const player = new World(get('world'));
const screening = new World(get('replay-world'));
const sound = new Sound();
const modes = {manual:'Manual', structured:'Structured', frame:'Frame'};
const increment = 1000 / TICK_HZ;
const controls = {KeyA:'left',KeyD:'right',ArrowUp:'jump',KeyW:'jump',Space:'jump',
  ArrowDown:'slide',KeyS:'slide',ArrowLeft:'turnLeft',ArrowRight:'turnRight'};
const input = new PlayInput();
const contacts = new Map();
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let countdownUntil = 0;
let pauseHint = '';
let previous = null;
const frameImage = new ImageData(WIDTH, HEIGHT);
get('instrument').width = WIDTH;
get('instrument').height = HEIGHT;
const instrument = get('instrument').getContext('2d', {willReadFrequently:true});
const format = new Intl.NumberFormat('en-US');
const storageKey = 'relic-path/session-v1';
const journalKey = 'relic-path/journal-v1';
let source = 'unbound';
let panel = 'expedition';
let state = 'ready';
let driver = 'manual';
let recorder;
let last;
let preview = new Runner();
let frameController;
let screeningRecord;
let verificationWorker;
let expeditionTickAt = 0;
let replayTickAt = 0;
let recent = [];
let journal = openJournal(null);
try { journal = openJournal(localStorage.getItem(journalKey)); } catch {}


function text(id, value) {
  const node = get(id);
  const label = String(value);
  if (node.textContent !== label) node.textContent = label;
}

function configuration() {
  return options({
    profile:get('profile').value, speed:get('speed').value, policy:get('policy').value,
    seed:get('seed').valueAsNumber, itinerary:get('itinerary').value,
  });
}

function runId() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)),byte=>byte.toString(16).padStart(2,'0')).join('');
}

function manualActive() {
  return panel === 'expedition' && state === 'running' && driver === 'manual' && !countdownUntil;
}

function clearInput() {
  input.clear();
  contacts.clear();
}

function focusGame() {
  const world = get('world');
  const bounds = world.getBoundingClientRect();
  if (bounds.top < 0 || bounds.bottom > innerHeight) world.scrollIntoView({block:'nearest'});
  world.focus({preventScroll:true});
}

function paintInstrument(runner) {
  rasterize(observe(runner),frameImage.data);
  instrument.putImageData(frameImage,0,0);
}

function setOverlay(current) {
  const p = current.segment.profile;
  const messages = {
    ready:['STARTING TRAIL', p.name, p.detail, 'Begin run'],
    paused:['EXPEDITION PAUSED','Paused',pauseHint || 'Resume from the current position.','Resume run'],
    ended:['EXPEDITION ENDED','Run ended',runExit(current.terminal), 'Run again'],
  };
  get('welcome').hidden = state === 'running';
  if (state === 'running') return;
  const [kicker, title, description, button] = messages[state];
  text('welcome-kicker', kicker);
  text('welcome-title', title);
  text('welcome-detail', description);
  text('primary-action', '▶  ' + button);
}

function metrics() {
  const current = state === 'ready' ? preview : recorder.run;
  if (state !== 'running' || reducedMotion.matches) player.draw(current);
  text('view-status', state === 'running' ? countdownUntil ? 'GET READY' : `${modes[driver].toUpperCase()} LIVE` : state.toUpperCase());
  text('view-profile', current.segment.profile.name.toUpperCase());
  text('view-mode', modeText(current));
  text('view-tick','TICK ' + String(current.tick).padStart(6,'0'));
  text('distance',format.format(Math.floor(current.distance / 10)));
  text('coins',format.format(current.coins));
  text('opportunities','/ ' + format.format(current.opportunities));
  text('relics',format.format(current.relics));
  text('turns',format.format(current.turns));
  text('handoffs',current.handoffs);
  const cue = state === 'running' && !countdownUntil ? driver === 'manual' ? input.cue(current) : playCue(current) : null;
  get('cue').hidden = !cue;
  if (cue) {
    get('cue').dataset.status = cue.status;
    text('cue-action',cue.instruction);
    text('cue-detail',cue.detail);
  }
  get('countdown').hidden = !countdownUntil;
  get('race-view').classList.toggle('manual-active',manualActive());
  for (const button of get('touch').children) {
    const name = button.dataset.control;
    button.disabled = !manualActive();
    button.classList.toggle('suggested', cue?.control === name || cue?.control === 'turn' && name.startsWith('turn'));
  }
  text('telemetry-pilot',modes[driver]);
  text('telemetry-speed',current.segment.speed + ' u/t');
  text('confidence',driver === 'frame' && frameController ? Math.round(frameController.confidence * 100) + '%' : 'n/a');
  get('pause').disabled = !['running','paused'].includes(state);
  text('pause',state === 'paused' ? 'Resume' : 'Pause');
  const canvasPause = get('scene-pause');
  canvasPause.hidden = state !== 'running';
  get('setup-launch').hidden = state === 'running' || state === 'paused';
  text('setup-launch',state === 'ended' ? 'Run again' : 'Begin run');
  get('reset').disabled = !['running','paused'].includes(state);
  const hasTrace = Boolean((state !== 'ready' && recorder?.run.tick > 0) || last?.summary.tick > 0);
  get('save').disabled = !hasTrace;
  get('replay-last').disabled = !hasTrace;
  setOverlay(current);
}

function renderJournal() {
  const panel = get('journal');
  const best = journal.accounts[get('profile').value];
  const title = document.createElement('strong');
  title.textContent = 'Explorer journal';
  const summary = document.createElement('span');
  summary.textContent = best ? `Best manual run · ${Math.floor(best.distance / 10)} m · ${best.turns} turns`
    : 'Finish a manual run to log a trail record.';
  const relics = document.createElement('div');
  relics.className = 'relics';
  for (const relic of SHELF) {
    const item = document.createElement('span');
    const unlocked = relic.need <= journal.relics;
    item.textContent = unlocked ? '◆ ' + relic.name : '◇ ' + relic.need + (relic.need === 1 ? ' relic' : ' relics');
    item.title = relic.name;
    if (unlocked) item.className = 'unlocked';
    relics.append(item);
  }
  panel.replaceChildren(title, summary, relics);
}

function storeJournal(trace) {
  try { journal = openJournal(localStorage.getItem(journalKey)); } catch {}
  journal = bank(journal,trace);
  try { localStorage.setItem(journalKey,JSON.stringify(journal)); } catch {}
  renderJournal();
}

function applySelection() {
  for (const card of get('trail-grid').children) {
    const active = card.dataset.profile === get('profile').value;
    card.classList.toggle('active', active);
    card.setAttribute('aria-pressed', String(active));
  }
  renderJournal();
  if (state === 'ready') {
    try { preview = new Runner(configuration()); } catch { return; }
    driver = get('driver').value;
    metrics();
  }
}

function enableSettings() {
  const active = ['running','paused'].includes(state);
  for (const id of ['profile','policy','speed','seed','itinerary']) get(id).disabled = active;
  for (const card of get('trail-grid').children) card.disabled = active;
}

function begin() {
  if (state === 'paused') return resume();
  if (state === 'running' || !get('settings').reportValidity()) return;
  try {
    const config = configuration();
    driver = get('driver').value;
    recorder = new Recorder(config, driver, {source});
    recorder.trace.runId = runId();
    frameController = new FrameController(config.policy);
    state = 'running';
    countdownUntil = driver === 'manual' ? performance.now() + 900 : 0;
    clearInput();
    pauseHint = '';
    previous = null;
    player.draw(recorder.run);
    recent = [];
    get('events').replaceChildren();
    expeditionTickAt = countdownUntil || performance.now();
    get('form-error').hidden = true;
    text('live-message','Expedition started');
    enableSettings();
    metrics();
    focusGame();
  } catch (error) {
    get('form-error').hidden = false;
    text('form-error',error.message);
  }
}

function pause(reason = 'pause') {
  if (state !== 'running') return;
  state = 'paused';
  countdownUntil = 0;
  previous = null;
  pauseHint = reason === 'disconnect' ? 'The game paused when the preview lost focus or stalled.' : '';
  recorder.audit(reason);
  clearInput();
  checkpoint();
  metrics();
  text('live-message','Expedition paused');
}

function resume() {
  if (state !== 'paused') return;
  recorder.audit('resume');
  state = 'running';
  expeditionTickAt = performance.now();
  clearInput();
  metrics();
  focusGame();
  text('live-message','Expedition resumed');
}

function end(terminal) {
  if (state !== 'running' && state !== 'paused') return;
  if (!terminal) recorder.audit('restart', 'ended before death');
  const completed = recorder.finish();
  if (completed.summary.tick) {
    last = completed;
    storeJournal(last);
    checkpoint();
  }
  state = 'ended';
  countdownUntil = 0;
  previous = null;
  clearInput();
  metrics();
  enableSettings();
  text('live-message',terminal ? runExit(recorder.run.terminal) : 'Expedition ended');
}

function checkpoint() {
  if (!recorder?.run.tick) return;
  try {
    const raw = JSON.stringify(recorder.finish());
    if (raw.length < 1_000_000) localStorage.setItem(storageKey, raw);
    else localStorage.removeItem(storageKey);
  } catch {
    // Recovery storage is optional in a restricted or private browser.
  }
}

function restore() {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return;
    const trace = JSON.parse(raw);
    replay(trace);
    last = trace;
    if (trace.summary.terminal || trace.lifecycle.at(-1)?.type === 'restart') { storeJournal(trace); return; }
    recorder = new Recorder(trace.config, trace.driver, {source:trace.source});
    recorder.trace.runId = trace.runId ?? runId();
    for (const [input,count] of trace.actions) for (let i=0; i<count; i++) recorder.advance(input);
    recorder.trace.lifecycle.push(...trace.lifecycle);
    recorder.audit('restore');
    for (const name of ['profile','policy','speed','seed','itinerary']) get(name).value = trace.config[name];
    const rotations = trace.lifecycle.filter(e => e.type === 'switch');
    driver = rotations.at(-1)?.detail ?? trace.driver;
    get('driver').value = driver;
    frameController = new FrameController(trace.config.policy);
    state = 'paused';
    pauseHint = 'Checkpoint recovered. Resume when ready.';
    enableSettings();
    text('live-message','Checkpoint restored. Resume to continue a segmented run.');
  } catch { /* Ignore unavailable or unverified local recovery. */ }
}

function visualState(runner) {
  const {segment,z,x,vx,air,slide,camera,distance,tick} = runner;
  return {index:segment.index,z,x,vx,air,slide,camera,distance,tick};
}

function oneTick() {
  const current = recorder.run;
  let action;
  if (driver === 'frame') {
    paintInstrument(current);
    action = frameController.act(instrument.getImageData(0,0,WIDTH,HEIGHT));
  } else {
    action = driver === 'manual' ? input.next(current) : choose(observe(current),current.config.policy);
    if (get('telemetry').open) paintInstrument(current);
  }
  previous = visualState(current);
  recorder.advance(action);
  if (current.events.length) {
    for (const event of current.events) sound.play(event.type);
    recent = [...current.events].reverse().concat(recent).slice(0,6);
    get('events').replaceChildren(...recent.map(event => {
      const li = document.createElement('li');
      const detail = event.next ?? event.to ?? event.cause ?? '';
      li.textContent = `T${event.tick} · ${event.type} ${detail}`;
      return li;
    }));
  }
  if (current.terminal || current.tick >= LIMIT_TICKS) end(Boolean(current.terminal));
}

function currentTrace() {
  return state !== 'ready' && recorder?.run.tick ? recorder.finish() : last;
}

function download() {
  const artifact = currentTrace();
  if (!artifact?.summary.tick) return;
  const href = URL.createObjectURL(new Blob([JSON.stringify(artifact) + '\n'], {type:'application/json'}));
  const anchor = document.createElement('a');
  anchor.href = href;
  anchor.download = `relic-path-${artifact.config.profile}-${artifact.summary.tick}.json`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

function rewind() {
  if (!screeningRecord?.trace) return;
  screeningRecord.runner = new Runner(screeningRecord.trace.config);
  screeningRecord.row = 0;
  screeningRecord.used = 0;
  screeningRecord.previous = null;
  screeningRecord.playing = false;
  replayDisplay();
}

function replayDisplay() {
  if (!screeningRecord) return;
  const {runner, result, playing} = screeningRecord;
  if (!playing || reducedMotion.matches) screening.draw(runner);
  text('replay-toggle', playing ? 'Pause replay' : 'Play replay');
  text('replay-position',`Tick ${runner.tick} / ${result.actions} · ${runner.coins} coins · ${runner.turns} turns`);
  text('replay-status', runner.tick === result.actions ? 'PLAYBACK COMPLETE' : playing ? 'PLAYING' : 'VERIFIED');
}

function stepReplay() {
  const item = screeningRecord;
  if (!item?.playing) return;
  const [control, count] = item.trace.actions[item.row];
  item.previous = visualState(item.runner);
  item.runner.step(control);
  if (++item.used === count) {item.used = 0; item.row++;}
  if (item.runner.tick === item.result.actions) item.playing = false;
  replayDisplay();
}

function animate(now) {
  if (state === 'running') {
    if (countdownUntil && now >= countdownUntil) {
      countdownUntil = 0;
      metrics();
    }
    if (now >= expeditionTickAt + increment) {
      if (now - expeditionTickAt > 350) pause('disconnect');
      else {
        while (state === 'running' && now >= expeditionTickAt + increment) {
          expeditionTickAt += increment;
          oneTick();
        }
        metrics();
      }
    }
    if (state === 'running' && !countdownUntil && !reducedMotion.matches) {
      player.draw(recorder.run,previous,Math.max(0,Math.min(1,(now-expeditionTickAt)/increment)));
    }
  }
  if (panel === 'replay' && screeningRecord?.playing && now >= replayTickAt + increment) {
    // Start a fresh timing interval after inactive/background frames.
    if (now-replayTickAt > 350) replayTickAt = now-increment;
    while (screeningRecord.playing && now >= replayTickAt + increment) {
      replayTickAt += increment;
      stepReplay();
    }
  }
  if (panel === 'replay' && screeningRecord?.playing && !reducedMotion.matches) {
    screening.draw(screeningRecord.runner,screeningRecord.previous,Math.max(0,Math.min(1,(now-replayTickAt)/increment)));
  }
  requestAnimationFrame(animate);
}

function show(id) {
  if (id !== 'expedition') pause();
  if (panel === 'replay' && screeningRecord) screeningRecord.playing = false;
  panel = id;
  for (const button of document.querySelectorAll('[data-panel]')) {
    button.classList.toggle('current',button.dataset.panel === id);
    if (button.dataset.panel === id) button.setAttribute('aria-current','page');
    else button.removeAttribute('aria-current');
    get(button.dataset.panel).hidden = button.dataset.panel !== id;
  }
  if (id === 'replay') replayDisplay();
  if (id === 'expedition') metrics();
  if (id === 'catalog' && !catalogLoaded) loadCatalog();
}

let rows = [];
let catalogLoaded = false;
function filter() {
  const query = get('catalog-filter').value.trim().toLowerCase();
  const matches = rows.filter(entry => [entry.edition,entry.map,entry.access,entry.build,entry.kind,entry.id,entry.notes].join(' ').toLowerCase().includes(query));
  const table = document.createDocumentFragment();
  for (const row of matches) {
    const tr = document.createElement('tr');
    for (const value of [row.edition,row.map,row.build,row.access]) {
      const td = document.createElement('td');
      td.textContent = value;
      tr.append(td);
    }
    const td = document.createElement('td');
    const link = document.createElement('a');
    link.textContent = 'Listing ↗';
    link.href = row.source;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    td.append(link);
    tr.append(td);
    table.append(tr);
  }
  get('catalog-rows').replaceChildren(table);
  text('catalog-status',`${matches.length} of ${rows.length} scope entries`);
}

async function loadCatalog() {
  text('catalog-status','Loading publisher scope…');
  try {
    const response = await fetch('./catalog.json');
    if (!response.ok) throw new Error('Catalog unavailable');
    rows = (await response.json()).entries;
    catalogLoaded = true;
    filter();
  } catch { text('catalog-status','Catalog could not be loaded.'); }
}

for (const profile of PROFILES) {
  get('profile').add(new Option(profile.name, profile.id));
  const card = document.createElement('button');
  card.className = 'trail-card';
  card.dataset.profile = profile.id;
  const name = document.createElement('b');
  name.textContent = profile.name;
  const category = document.createElement('small');
  const dot = document.createElement('i');
  dot.className = 'dot';
  dot.style.background = profile.hue;
  category.append(dot,profile.type);
  card.append(name,category);
  card.addEventListener('click',() => { if (state === 'ended') state = 'ready'; get('profile').value = profile.id; applySelection(); });
  get('trail-grid').append(card);
}
for (const gauge of GAUGES) {
  const label = document.createElement('div');
  label.textContent = gauge.title;
  get('gauge-labels').append(label);
}

get('primary-action').addEventListener('click',begin);
get('setup-launch').addEventListener('click',begin);
get('scene-pause').addEventListener('click',()=>pause());
get('telemetry').addEventListener('toggle',()=>{ if (get('telemetry').open) paintInstrument(state === 'ready' ? preview : recorder.run); });
get('settings').addEventListener('submit',event => { event.preventDefault(); begin(); });
get('pause').addEventListener('click',() => state === 'paused' ? resume() : pause());
get('reset').addEventListener('click',() => end(false));
get('save').addEventListener('click',download);
get('replay-last').addEventListener('click',()=>{
  show('replay');
  const artifact = currentTrace();
  if (artifact) verifyRecording(new Blob([JSON.stringify(artifact)],{type:'application/json'}),'current run');
});
get('settings').addEventListener('change',({target}) => {
  if (target.id === 'driver' && ['running','paused'].includes(state)) {
    driver = target.value;
    frameController = new FrameController(recorder.run.config.policy);
    recorder.audit('switch',driver);
    clearInput();
    metrics();
    if (state === 'running') focusGame();
    return;
  }
  if (state === 'ended') state = 'ready';
  applySelection();
});
get('sound').addEventListener('click',async () => {
  try { await sound.toggle(); } catch { text('live-message','Audio unavailable'); }
  get('sound').setAttribute('aria-pressed',String(sound.enabled));
  get('sound').lastElementChild.textContent = sound.enabled ? 'Sound on' : 'Sound off';
});
document.addEventListener('keydown', event => {
  if (panel !== 'expedition' || event.target.closest?.('input, select, textarea, [contenteditable]')) return;
  if (event.code === 'Escape' && !event.repeat && ['paused','running'].includes(state)) {
    event.preventDefault();
    if (state === 'paused') resume();
    else pause();
    return;
  }
  const control = controls[event.code];
  if (!control || !manualActive() || event.altKey || event.metaKey || event.ctrlKey ||
      event.code === 'Space' && event.target.closest?.('button')) return;
  event.preventDefault();
  input.hold(event.code,control);
});
document.addEventListener('keyup',event => input.release(event.code));
for (const button of get('touch').children) {
  const control = button.dataset.control;
  const source = event => 'button-'+event.pointerId;
  button.addEventListener('pointerdown',event => {
    if (!manualActive() || event.button !== 0) return;
    button.setPointerCapture(event.pointerId);
    input.hold(source(event),control);
  });
  button.addEventListener('pointerup',event=>input.release(source(event)));
  button.addEventListener('pointercancel',event=>input.release(source(event),true));
  button.addEventListener('lostpointercapture',event=>input.captureLost(source(event)));
  button.addEventListener('click',event=>{
    if (manualActive() && event.detail === 0) input.tap('button-key',control);
  });
}
const surface = get('world');
surface.addEventListener('pointerdown',event=>{
  if (!manualActive() || event.pointerType === 'mouse') return;
  surface.setPointerCapture(event.pointerId);
  contacts.set(event.pointerId,{x:event.clientX,y:event.clientY});
});
surface.addEventListener('pointerup',event=>{
  const start = contacts.get(event.pointerId);
  contacts.delete(event.pointerId);
  if (!start || !manualActive()) return;
  const dx = event.clientX-start.x;
  const dy = event.clientY-start.y;
  if (Math.max(Math.abs(dx),Math.abs(dy)) < 22) return;
  const control = Math.abs(dy) > Math.abs(dx) ? dy < 0 ? 'jump' : 'slide' : dx < 0 ? 'turnLeft' : 'turnRight';
  input.tap('swipe-'+event.pointerId,control);
});
for (const type of ['pointercancel','lostpointercapture']) surface.addEventListener(type,event=>contacts.delete(event.pointerId));
function lostFocus() {
  clearInput();
  pause('disconnect');
  if (screeningRecord?.playing) { screeningRecord.playing = false; replayDisplay(); }
}
document.addEventListener('visibilitychange',() => { if (document.hidden) lostFocus(); });
window.addEventListener('blur',lostFocus);
window.addEventListener('pagehide',()=>{
  if (state === 'running') recorder.audit('disconnect');
  checkpoint();
});
window.addEventListener('resize',() => { if (panel === 'expedition') metrics(); if (panel === 'replay') replayDisplay(); });
for (const button of document.querySelectorAll('[data-panel]')) button.addEventListener('click',() => show(button.dataset.panel));
get('catalog-filter').addEventListener('input',filter);
function cancelVerification() {
  verificationWorker?.terminate();
  verificationWorker = null;
  get('cancel-verification').hidden = true;
}

get('cancel-verification').addEventListener('click',()=>{
  cancelVerification();
  text('replay-status','AWAITING TRACE');
  text('replay-message','Verification cancelled.');
});

get('trace-file').addEventListener('change',({target}) => {
  const file = target.files[0];
  target.value = '';
  if (file) verifyRecording(file,file.name);
});

function verifyRecording(file,name) {
  cancelVerification();
  get('replay-toggle').disabled = true;
  get('replay-reset').disabled = true;
  screeningRecord = null;
  text('replay-position','');
  screening.draw(preview);
  text('replay-status','VERIFYING');
  text('replay-message','Checking '+name+'…');
  get('cancel-verification').hidden = false;
  function fail(message) {
    text('replay-status','REJECTED');
    text('replay-message',message);
    cancelVerification();
  }
  try {
    const worker = new Worker(new URL('./replay-worker.mjs',import.meta.url), {type:'module'});
    verificationWorker = worker;
    worker.onmessage = ({data}) => {
      if (worker !== verificationWorker) return;
      if (data.error) return fail(data.error);
      const {trace, result} = data;
      screeningRecord = {trace,result};
      rewind();
      get('replay-toggle').disabled = result.actions === 0;
      get('replay-reset').disabled = false;
      text('replay-message',`Verified ${result.actions} controls and ${result.events} events.`);
      cancelVerification();
    };
    worker.onerror = () => fail('Verification worker stopped.');
    worker.postMessage(file);
  } catch {
    fail('Replay verification could not start.');
  }
}
get('replay-toggle').addEventListener('click',() => {
  if (screeningRecord.runner.tick === screeningRecord.result.actions) rewind();
  screeningRecord.playing = !screeningRecord.playing;
  replayTickAt = performance.now();
  replayDisplay();
});
get('replay-reset').addEventListener('click',rewind);

restore();
applySelection();
metrics();
fetch('./build.json').then(response => response.ok ? response.json() : null).then(build => {
  if (build?.source) {
    source = build.source;
    if (recorder?.trace.source === 'unbound') recorder.trace.source = source;
  }
}).catch(() => {});
requestAnimationFrame(animate);
