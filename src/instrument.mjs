import {KINDS, MODE_NAMES} from './observation.mjs';

// This RGB raster is the visible trail instrument. Each row is a gauge with
// a common left origin. Browser and headless users see the identical pixels.
export const WIDTH = 384;
export const HEIGHT = 120;
export const GAUGES = Object.freeze([
  {title:'Lateral', key:'x', origin:-136, max:272, color:[156,205,192]},
  {title:'Momentum', key:'vx', origin:-16, max:32, color:[156,205,192]},
  {title:'Speed', key:'speed', origin:0, max:16, color:[156,205,192]},
  {title:'Terrain', key:'mode', origin:0, max:4, color:[132,180,221], values:MODE_NAMES},
  {title:'Hazard', key:'hazard', origin:0, max:5, color:[237,160,120], values:KINDS, masked:true},
  {title:'Hazard range', key:'hazardDistance', origin:0, max:220, color:[237,160,120], masked:true, clipped:true},
  {title:'Hazard lane', key:'hazardLane', origin:-1, max:2, color:[237,160,120], masked:true},
  {title:'Coin range', key:'coinDistance', origin:0, max:220, color:[231,194,109], clipped:true},
  {title:'Coin lane', key:'coinLane', origin:-1, max:3, color:[231,194,109]},
  {title:'Turn range', key:'turnDistance', origin:0, max:220, color:[217,217,224], clipped:true},
  {title:'Turn', key:'fork', origin:-1, max:2, color:[217,217,224]},
  {title:'Turn locked', key:'turnChosen', origin:0, max:1, color:[217,217,224]},
].map(Object.freeze));

const SCALE_X = 360;
const LEFT = 11;
const ROW = 10;
const BASE = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
for (let i = 0; i < BASE.length; i += 4) {
  BASE[i] = 12;
  BASE[i + 1] = 24;
  BASE[i + 2] = 29;
  BASE[i + 3] = 255;
}
function paint(pixels, x, y, width, height, [red, green, blue]) {
  for (let row = y; row < y + height; row++) {
    for (let offset = x; offset < x + width; offset++) {
      const i = 4 * (row * WIDTH + offset);
      pixels[i] = red;
      pixels[i + 1] = green;
      pixels[i + 2] = blue;
    }
  }
}

export function rasterize(observation, data = new Uint8ClampedArray(BASE.length)) {
  if (data.length !== BASE.length) throw new RangeError('Invalid raster dimensions');
  data.set(BASE);
  GAUGES.forEach(({key, origin, max, color, values, masked, clipped}, row) => {
    const y = row * ROW + 3;
    if (masked && observation.occluded) {
      paint(data, LEFT - 5, y, 3, 4, [112,51,45]);
      return;
    }
    const value = values ? values.indexOf(observation[key]) : Number(observation[key]);
    const bounded = clipped ? Math.min(max, value - origin) : value - origin;
    const end = Math.round(bounded * SCALE_X / max);
    paint(data, LEFT - 5, y, 3, 4, color);
    paint(data, LEFT, y + 1, SCALE_X + 1, 2, [36,53,59]);
    paint(data, LEFT, y + 1, end + 1, 2, color);
  });
  return {data, width:WIDTH, height:HEIGHT};
}

export function readFrame({data, width, height}) {
  if (width !== WIDTH || height !== HEIGHT || data?.length !== BASE.length) {
    return {observation:null, confidence:0};
  }
  const reading = {};
  let missing = 0;
  for (const [row, {key, origin, max, color, values, masked}] of GAUGES.entries()) {
    const start = (row * ROW + 4) * WIDTH * 4;
    if (Math.abs(data[start + (LEFT - 4) * 4] - color[0]) > 12) {
      if (!masked) return {observation:null, confidence:0};
      missing++;
      continue;
    }
    let low = 0;
    let high = SCALE_X + 1;
    while (low + 1 < high) {
      const mid = (low + high) >>> 1;
      if (Math.abs(data[start + (LEFT + mid) * 4] - color[0]) < 13) low = mid;
      else high = mid;
    }
    const value = origin + Math.round(low * max / SCALE_X);
    reading[key] = values ? values[value] : value;
  }
  return {observation:reading, confidence:1 - missing / GAUGES.length};
}
