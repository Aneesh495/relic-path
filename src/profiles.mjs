export const TICK_HZ = 20;
export const LENGTH = 960;
export const LANE = 92;
export const TURN_WINDOW = 120;
export const LIMIT_TICKS = 86_400 * TICK_HZ + 1200;

export const MODES = Object.freeze({
  foot: Object.freeze({name: 'Foot', grip: 4, drift: 0}),
  sail: Object.freeze({name: 'Wind sail', grip: 3, drift: 1}),
  cart: Object.freeze({name: 'Rail cart', grip: 7, drift: 0}),
  raft: Object.freeze({name: 'Flood skiff', grip: 3, drift: 2}),
  cable: Object.freeze({name: 'Zip cable', grip: 6, drift: 0}),
});

export const PROFILES = [
  {id:'ember-ridge', name:'Ember Ridge', type:'Fast ridge', mode:'foot', speed:9, grip:4, grade:3, view:4, weather:'ash', hue:'#a9563c', detail:'A scorched causeway suspended over the caldera.', hazards:['gap','beam','sweep']},
  {id:'rime-bank', name:'Rime Bank', type:'Icy bank', mode:'foot', speed:7, grip:2, grade:-3, view:-12, weather:'snow', hue:'#93bace', detail:'Low traction on a frozen mountain shelf.', hazards:['sweep','gap','beam']},
  {id:'cedar-vault', name:'Cedar Vault', type:'Canopy', mode:'cable', speed:8, grip:4, grade:4, view:9, weather:'leaves', hue:'#719d68', detail:'A moving cable cuts through an old-growth canopy.', hazards:['beam','gate','gap']},
  {id:'echo-grotto', name:'Echo Grotto', type:'Cave', mode:'foot', speed:7, grip:3, grade:-2, view:-5, weather:'dust', hue:'#9b84b6', detail:'Dark limestone and low ceilings beneath the ridge.', hazards:['beam','sweep','gap']},
  {id:'copperworks', name:'Copperworks', type:'Industrial cart', mode:'cart', speed:9, grip:5, grade:1, view:5, weather:'sparks', hue:'#b97a44', detail:'Choose the tracks through a ruined ore refinery.', hazards:['gate','sweep','beam']},
  {id:'siltwater', name:'Siltwater', type:'Water crossing', mode:'raft', speed:8, grip:3, grade:0, view:-5, weather:'rain', hue:'#539ca8', detail:'A skiff rides the pull of the flooded spillway.', hazards:['gate','beam','sweep']},
  {id:'moon-archive', name:'Moon Archive', type:'Night visibility', mode:'foot', speed:7, grip:4, grade:0, view:11, weather:'moths', hue:'#7b9acf', detail:'Follow the beacons between shelves of dark stone.', hazards:['sweep','beam','gap']},
  {id:'razor-bend', name:'Razor Bend', type:'Cliff turn', mode:'foot', speed:8, grip:3, grade:-4, view:20, weather:'ash', hue:'#ab8e63', detail:'A hard corner hides at the end of the cliff bridge.', hazards:['gap','sweep','beam']},
  {id:'twin-arches', name:'Twin Arches', type:'Mixed fork', mode:'cable', speed:8, grip:4, grade:2, view:-15, weather:'dust', hue:'#6da899', detail:'Two arches lead to different biomes and route seeds.', hazards:['sweep','gate','beam']},
  {id:'kite-spire', name:'Kite Spire', type:'Precision landing', mode:'sail', speed:7, grip:4, grade:5, view:18, weather:'snow', hue:'#a2acb9', detail:'Glide past wind shear toward a narrow landing gate.', hazards:['gate','beam','gap']},
].map(profile => Object.freeze({...profile, hazards:Object.freeze(profile.hazards)}));
Object.freeze(PROFILES);
export const PROFILE_BY_ID = Object.freeze(Object.fromEntries(PROFILES.map(p => [p.id, p])));
export const SPEEDS = Object.freeze(['standard','high']);
export const POLICIES = Object.freeze(['collect','avoid']);
export const FIXTURES = Object.freeze(['normal','impossible','unavoidable','unsafe-fork','occluded']);
export const Certified = Object.freeze({profile:'ember-ridge', seed:24680, speed:'standard', itinerary:'fixed', fixture:'normal'});
