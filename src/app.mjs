import {World, formatCue, modeText} from './world.mjs';
import {Sound} from './audio.mjs';
import {choose, FrameController} from './control.mjs';
import {options} from './course.mjs';
import {encode, Runner} from './engine.mjs';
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
const controls = {KeyA:'left',KeyD:'right',ArrowUp:'jump',ArrowDown:'slide',ArrowLeft:'turnLeft',ArrowRight:'turnRight'};
const sets = {held:new Set(), pending:new Set()};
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


function text(id, value) { get(id).textContent = value; }

function configuration() {
  return options({
    profile:get('profile').value, speed:get('speed').value, policy:get('policy').value,
    seed:get('seed').valueAsNumber, itinerary:get('itinerary').value,
  });
}

function permittedInput() {
  const isDown = (key) => sets.held.has(key) || sets.pending.has(key);
  const left = isDown('left');
  const right = isDown('right');
  const jump = isDown('jump');
  const slide = isDown('slide');
  const tl = isDown('turnLeft');
  const tr = isDown('turnRight');
  sets.pending.clear();
  return encode({
    steer:Number(right) - Number(left), jump:jump && !slide, slide:slide && !jump,
    turn:Number(tr) - Number(tl),
  });
}

function setOverlay(current) {
  const p = current.segment.profile;
  const messages = {
    ready:['STARTING TRAIL', p.name, p.detail, 'Begin run'],
    paused:['EXPEDITION PAUSED','Paused','Resume from the current position.','Resume run'],
    ended:['EXPEDITION ENDED','Run ended', current.terminal ? current.terminal.replaceAll('-',' ') : 'Download the trace to inspect this run.', 'Run again'],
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
  player.draw(current);
  text('view-status', state === 'running' ? `${modes[driver].toUpperCase()} LIVE` : state.toUpperCase());
  text('view-profile', current.segment.profile.name.toUpperCase());
  text('view-mode', modeText(current));
  text('view-tick','TICK ' + String(current.tick).padStart(6,'0'));
  text('distance',format.format(Math.floor(current.distance / 10)));
  text('coins',format.format(current.coins));
  text('opportunities','/ ' + format.format(current.opportunities));
  text('relics',format.format(current.relics));
  text('turns',format.format(current.turns));
  text('handoffs',current.handoffs);
  text('cue',state === 'running' ? formatCue(current) : '');
  text('telemetry-pilot',modes[driver]);
  text('telemetry-speed',current.segment.speed + ' u/t');
  text('confidence',driver === 'frame' && frameController ? Math.round(frameController.confidence * 100) + '%' : 'n/a');
  get('pause').disabled = !['running','paused'].includes(state);
  text('pause',state === 'paused' ? 'Resume' : 'Pause');
  get('reset').disabled = !['running','paused'].includes(state);
  get('save').disabled = !((state !== 'ready' && recorder?.run.tick > 0) || last?.summary.tick > 0);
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
    item.textContent = unlocked ? '◆ ' + relic.name : '◇ ' + relic.need + ' relics';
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
  if (!get('settings').reportValidity()) return;
  try {
    const config = configuration();
    driver = get('driver').value;
    recorder = new Recorder(config, driver, {source});
    recorder.trace.runId = crypto.randomUUID();
    frameController = new FrameController(config.policy);
    state = 'running';
    recent = [];
    get('events').replaceChildren();
    setTimeout(() => get('primary-action').blur(), 0);
    expeditionTickAt = performance.now();
    get('form-error').hidden = true;
    text('live-message','Expedition started');
    enableSettings();
    metrics();
  } catch (error) {
    get('form-error').hidden = false;
    text('form-error',error.message);
  }
}

function pause(reason = 'pause') {
  if (state !== 'running') return;
  state = 'paused';
  recorder.audit(reason);
  sets.held.clear();
  sets.pending.clear();
  checkpoint();
  metrics();
  text('live-message','Expedition paused');
}

function resume() {
  if (state !== 'paused') return;
  recorder.audit('resume');
  state = 'running';
  expeditionTickAt = performance.now();
  metrics();
  text('live-message','Expedition resumed');
}

function end(terminal) {
  if (!terminal) recorder.audit('restart', 'ended before death');
  last = recorder.finish();
  storeJournal(last);
  state = 'ended';
  checkpoint();
  sets.held.clear();
  sets.pending.clear();
  metrics();
  enableSettings();
  text('live-message', 'Expedition ended');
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
    recorder.trace.runId = trace.runId ?? crypto.randomUUID();
    for (const [input,count] of trace.actions) for (let i=0; i<count; i++) recorder.advance(input);
    recorder.trace.lifecycle.push(...trace.lifecycle);
    recorder.audit('restore');
    for (const name of ['profile','policy','speed','seed','itinerary']) get(name).value = trace.config[name];
    const rotations = trace.lifecycle.filter(e => e.type === 'switch');
    driver = rotations.at(-1)?.detail ?? trace.driver;
    get('driver').value = driver;
    frameController = new FrameController(trace.config.policy);
    state = 'paused';
    enableSettings();
    text('live-message','Checkpoint restored. Resume to continue a segmented run.');
  } catch { /* Ignore unavailable or unverified local recovery. */ }
}

function oneTick() {
  const current = recorder.run;
  const observation = observe(current);
  let input = 0;
  if (driver === 'frame') {
    rasterize(observation, frameImage.data);
    instrument.putImageData(frameImage, 0, 0);
    input = frameController.act(instrument.getImageData(0,0,WIDTH,HEIGHT));
  } else {
    input = driver === 'manual' ? permittedInput() : choose(observation, current.config.policy);
    if (get('telemetry').open) {
      rasterize(observation, frameImage.data);
      instrument.putImageData(frameImage, 0, 0);
    }
  }
  recorder.advance(input);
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

function download() {
  const artifact = state === 'ready' ? last : recorder.finish();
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
  screeningRecord.playing = false;
  replayDisplay();
}

function replayDisplay() {
  if (!screeningRecord) return;
  const {runner, result, playing} = screeningRecord;
  screening.draw(runner);
  text('replay-toggle', playing ? 'Pause replay' : 'Play replay');
  text('replay-position',`Tick ${runner.tick} / ${result.actions} · ${runner.coins} coins · ${runner.turns} turns`);
  text('replay-status', runner.tick === result.actions ? 'PLAYBACK COMPLETE' : playing ? 'PLAYING' : 'VERIFIED');
}

function stepReplay() {
  const item = screeningRecord;
  if (!item?.playing) return;
  const [control, count] = item.trace.actions[item.row];
  item.runner.step(control);
  if (++item.used === count) {item.used = 0; item.row++;}
  if (item.runner.tick === item.result.actions) item.playing = false;
  replayDisplay();
}

function animate(now) {
  if (state === 'running' && now >= expeditionTickAt + increment) {
    if (now - expeditionTickAt > 350) pause('disconnect');
    else {
      while (state === 'running' && now >= expeditionTickAt + increment) {
        expeditionTickAt += increment;
        oneTick();
      }
      metrics();
    }
  }
  if (panel === 'replay' && screeningRecord?.playing && now >= replayTickAt + increment) {
    replayTickAt = now;
    stepReplay();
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
  const matches = rows.filter(entry => [entry.edition,entry.map,entry.access,entry.build].join(' ').toLowerCase().includes(query));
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
get('settings').addEventListener('submit',event => { event.preventDefault(); begin(); });
get('pause').addEventListener('click',() => state === 'paused' ? resume() : pause());
get('reset').addEventListener('click',() => end(false));
get('save').addEventListener('click',download);
get('settings').addEventListener('change',({target}) => {
  if (target.id === 'driver' && ['running','paused'].includes(state)) {
    driver = target.value;
    frameController = new FrameController(recorder.run.config.policy);
    recorder.audit('switch',driver);
    sets.held.clear();
    sets.pending.clear();
    metrics();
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
  if (panel !== 'expedition' || /^(INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName)) return;
  if (event.code === 'Escape') {
    if (state === 'paused') resume();
    else pause();
    return;
  }
  const control = controls[event.code];
  if (!control || state !== 'running' || driver !== 'manual') return;
  event.preventDefault();
  sets.held.add(control);
  sets.pending.add(control);
});
document.addEventListener('keyup',event => sets.held.delete(controls[event.code]));
for (const button of get('touch').children) {
  const control = button.dataset.control;
  button.addEventListener('pointerdown',event => {
    button.setPointerCapture(event.pointerId);
    sets.held.add(control);
    sets.pending.add(control);
  });
  for (const type of ['pointerup','pointercancel','lostpointercapture']) {
    button.addEventListener(type,() => sets.held.delete(control));
  }
}
document.addEventListener('visibilitychange',() => { if (document.hidden) pause('disconnect'); });
window.addEventListener('pagehide',() => { if (state === 'running') recorder.audit('disconnect'); checkpoint(); });
window.addEventListener('resize',() => { if (panel === 'expedition') metrics(); if (panel === 'replay') replayDisplay(); });
for (const button of document.querySelectorAll('[data-panel]')) button.addEventListener('click',() => show(button.dataset.panel));
get('catalog-filter').addEventListener('input',filter);
get('trace-file').addEventListener('change',({target}) => {
  verificationWorker?.terminate();
  verificationWorker = null;
  get('replay-toggle').disabled = true;
  get('replay-reset').disabled = true;
  screeningRecord = null;
  const file = target.files[0];
  text('replay-status',file ? 'VERIFYING' : 'AWAITING TRACE');
  text('replay-message',file ? 'Checking trace…' : '');
  if (!file) return;
  const worker = new Worker(new URL('./replay-worker.mjs',import.meta.url), {type:'module'});
  verificationWorker = worker;
  function fail(message) {
    text('replay-status','REJECTED');
    text('replay-message',message);
    worker.terminate();
  }
  worker.onmessage = ({data}) => {
    if (data.error) return fail(data.error);
    const {trace, result} = data;
    screeningRecord = {trace,result};
    rewind();
    get('replay-toggle').disabled = result.actions === 0;
    get('replay-reset').disabled = false;
    text('replay-message',`Verified ${result.actions} controls and ${result.events} events.`);
    worker.terminate();
  };
  worker.onerror = () => fail('Verification worker stopped.');
  worker.postMessage(file);
});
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
  if (build?.source) source = build.source;
}).catch(() => {});
requestAnimationFrame(animate);
