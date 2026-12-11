import {PROFILE_BY_ID} from './profiles.mjs';

export const SHELF = Object.freeze([
  {id:'surveyor', need:1, name:'Surveyor’s Seal'},
  {id:'wind-glass', need:3, name:'Wind Glass'},
  {id:'sun-wheel', need:8, name:'Sun Wheel'},
  {id:'vault-compass', need:16, name:'Vault Compass'},
]);

export function openJournal(raw) {
  const empty = {version:1, accounts:{}, relics:0, runs:[]};
  if (!raw) return empty;
  try {
    const saved = JSON.parse(raw);
    if (saved?.version !== 1 || !Number.isSafeInteger(saved.relics) || !Array.isArray(saved.runs)
        || !saved.accounts || Array.isArray(saved.accounts)) return empty;
    const accounts = {};
    for (const [id,row] of Object.entries(saved.accounts)) {
      if (Object.hasOwn(PROFILE_BY_ID,id) && [row.distance,row.turns,row.coins].every(n => Number.isSafeInteger(n) && n >= 0)) accounts[id] = row;
    }
    return {version:1,accounts,relics:Math.max(0,saved.relics),
      runs:saved.runs.filter(id => typeof id === 'string' && id.length <= 80).slice(-64)};
  } catch { return empty; }
}

export function bank(journal, trace) {
  const pilotSwitched = trace.lifecycle.some(event => event.type === 'switch');
  if (!trace.runId || trace.driver !== 'manual' || pilotSwitched || journal.runs.includes(trace.runId)) return journal;
  const {profile} = trace.config;
  if (!Object.hasOwn(PROFILE_BY_ID,profile)) return journal;
  const {distance,turns,coins,relics,tick} = trace.summary;
  if (tick < 1) return journal;
  const previous = journal.accounts[profile] ?? {distance:0,turns:0,coins:0};
  const best = Object.fromEntries(Object.entries({distance,turns,coins}).map(([key,value])=>[key,Math.max(previous[key],value)]));
  return {...journal, accounts:{...journal.accounts,[profile]:best},
    relics:journal.relics+relics, runs:[...journal.runs,trace.runId].slice(-64)};
}
