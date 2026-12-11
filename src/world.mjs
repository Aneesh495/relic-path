import {activeMode, sweepLane} from './engine.mjs';
import {LANE, MODES} from './profiles.mjs';

function polygon(context, points, color) {
  context.beginPath();
  context.moveTo(points[0].x, points[0].y);
  for (const point of points.slice(1)) context.lineTo(point.x, point.y);
  context.closePath();
  context.fillStyle = color;
  context.fill();
}

function line(context, a, b, color, width) {
  context.beginPath();
  context.moveTo(a.x, a.y);
  context.lineTo(b.x, b.y);
  context.strokeStyle = color;
  context.lineWidth = width;
  context.stroke();
}

function disc(context, x, y, rx, ry, color) {
  context.beginPath();
  context.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  context.fillStyle = color;
  context.fill();
}

function bevel(context, x, y, width, height, color, rim) {
  polygon(context, [
    {x:x-width/2,y}, {x:x-width/2+height*.2,y:y-height}, {x:x+width/2-height*.15,y:y-height},
    {x:x+width/2,y},
  ], color);
  line(context,{x:x-width/2+height*.2,y:y-height},{x:x+width/2-height*.15,y:y-height},rim,Math.max(1,height*.055));
}

const lerp = (from,to,amount) => from + (to - from) * amount;

function sample(runner, previous, alpha) {
  if (!previous) return runner;
  const sameSection = previous.index === runner.segment.index;
  return {
    z:sameSection ? lerp(previous.z,runner.z,alpha) : runner.z,
    distance:lerp(previous.distance,runner.distance,alpha),
    x:lerp(previous.x,runner.x,alpha), vx:lerp(previous.vx,runner.vx,alpha),
    camera:lerp(previous.camera,runner.camera,alpha),
    air:runner.air && previous.air ? lerp(previous.air,runner.air,alpha) : runner.air,
    slide:runner.slide, tick:lerp(previous.tick,runner.tick,alpha),
  };
}

const ROAD_WIDTH = 148;
const VIEW_END = 760;
const PALETTES = {
  'ember-ridge':['#777366','#615e54','#4e594e'],
  'rime-bank':['#92a7ad','#778e98','#657b82'],
  'cedar-vault':['#70664a','#67593f','#554f3c'],
  'echo-grotto':['#706879','#5c5366','#4a485a'],
  'copperworks':['#776754','#6b594b','#5e5048'],
  'siltwater':['#557d79','#476b6a','#3d5e5f'],
  'moon-archive':['#59637b','#484e67','#54566c'],
  'razor-bend':['#84775d','#726957','#686354'],
  'twin-arches':['#61776c','#577066','#4b6460'],
  'kite-spire':['#909c9f','#727f83','#697379'],
};
const WATER = ['#315b64','#254750','#37616c'];

export class World {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(([entry]) => {
        this.size = {width:entry.contentRect.width,height:entry.contentRect.height};
      });
      this.resizeObserver.observe(canvas);
    }
  }

  draw(runner, previous = null, alpha = 1) {
    const {canvas, ctx} = this;
    const width = this.size?.width || canvas.clientWidth;
    const height = this.size?.height || canvas.clientHeight;
    if (!width || !height) return;
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    const pixelWidth = Math.round(width*dpr);
    const pixelHeight = Math.round(height*dpr);
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    ctx.setTransform(pixelWidth/width, 0, 0, pixelHeight/height, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const {segment} = runner;
    const {profile} = segment;
    const n = segment.index;
    const frame = sample(runner,previous,alpha);
    const h = height * .365;
    const track = (x, depth, altitude = 0) => {
      const scale = 1 / (1 + Math.max(-25, depth) / 73);
      const rise = Math.min(1, depth / 580);
      const bend = frame.camera * .0031 * rise * rise * width;
      const slope = profile.grade * .007 * height * rise;
      return {x:width * .55 + bend + x * scale * width / 340,
              y:h + (height * .53 * scale) - altitude * scale - slope, scale};
    };

    const veil = ctx.createLinearGradient(0, 0, 0, height);
    veil.addColorStop(0, profile.hue + '16');
    veil.addColorStop(.7, profile.hue + '19');
    veil.addColorStop(1,'#00000038');
    ctx.fillStyle = veil;
    ctx.fillRect(0,0,width,height);

    const props = [];
    const finish = segment.length - frame.z;
    const surfacePalette = PALETTES[profile.id];
    const pieces = [-22,Math.max(-22,Math.min(VIEW_END,finish))];
    // Split tiles at real mode changes and gap edges so the visible road never
    // covers a missing span or continues straight through a marked corner.
    const gaps = segment.hazards.filter(mark=>mark.kind === 'gap');
    const edge = [-15,15];
    const stops = [200,765,...gaps.flatMap(mark=>edge.map(delta=>mark.at+delta))];
    for (const location of stops) {
      const depth = location-frame.z;
      if (depth>pieces[0] && depth<pieces[1]) pieces.push(depth);
    }
    for (let depth=32-frame.distance%32; depth<Math.min(VIEW_END,finish); depth+=32) pieces.push(depth);
    pieces.sort((left,right)=>right-left);
    if (finish>=-22 && finish<=VIEW_END) {
      this.forkRoad(ctx,track,segment.fork,runner.branch,finish,profile.hue);
      props.push({depth:finish,type:'fork',x:0});
    }
    for (let i=0;i<pieces.length-1;i++) {
      const far = pieces[i];
      const near = pieces[i+1];
      const local = frame.z+(near+far)/2;
      const paletteIndex = (Math.floor((frame.distance+local-frame.z)/32)+n+3)%3;
      const mode = activeMode(segment,local);
      const missing = gaps.some(mark=>Math.abs(mark.at-local)<15);
      if (missing) {
        for (const depth of [near,far]) {
          if (gaps.some(mark=>Math.abs(Math.abs(mark.at-frame.z-depth)-15)<.001)) {
            line(ctx,track(-ROAD_WIDTH,depth),track(ROAD_WIDTH,depth),'#e4a162',Math.max(2,track(0,depth).scale*3));
          }
        }
        continue;
      }
      const corners = [track(-ROAD_WIDTH,near),track(ROAD_WIDTH,near),track(ROAD_WIDTH,far),track(-ROAD_WIDTH,far)];
      if (mode === 'cable') {
        line(ctx,track(0,near,height*.19),track(0,far,height*.19),'#d2b78a',Math.max(1,corners[0].scale*4));
        for (const lane of [-LANE,LANE]) line(ctx,track(lane,near),track(lane,far),'#a5beb565',Math.max(1,corners[0].scale));
      } else if (mode === 'sail') {
        for (const side of [-ROAD_WIDTH,ROAD_WIDTH]) line(ctx,track(side,near),track(side,far),'#c3d5ce62',2);
        line(ctx,track(0,near),track(0,far),'#e2d6ad63',1);
      } else {
        polygon(ctx,corners,mode === 'raft' ? WATER[paletteIndex] : surfacePalette[paletteIndex]);
        line(ctx,corners[0],corners[1],'#17212453',Math.max(1,corners[0].scale*2));
        line(ctx,corners[0],corners[3],'#d6cbab65',Math.max(1,corners[0].scale*1.7));
        line(ctx,corners[1],corners[2],'#d6cbab65',Math.max(1,corners[1].scale*1.7));
        for (const side of [-46,46]) {
          const color = mode === 'cart' ? '#d8bea0' : '#d6cfaa46';
          line(ctx,track(side,near),track(side,far),color,Math.max(1,corners[0].scale*(mode==='cart'?3.4:1.7)));
        }
      }
      if (i%3===0 && near>27 && mode==='foot') for (const x of [-ROAD_WIDTH,ROAD_WIDTH]) props.push({depth:near,type:'lamp',x});
    }
    for (const item of segment.coins) {
      if (item.at > runner.z && item.at-frame.z<VIEW_END) {
        if(item.lane===2) {
          for(const x of [-LANE,0,LANE]) props.push({depth:item.at-frame.z,type:'coin',x});
        } else props.push({depth:item.at-frame.z,type:'coin',x:item.lane*LANE});
      }
    }
    for (const item of segment.hazards) {
      if (item.at-runner.z < -16 || item.at-frame.z>VIEW_END || item.kind==='gap') continue;
      const zAtImpact = runner.z + Math.ceil(Math.max(0,item.at-runner.z)/segment.speed)*segment.speed;
      props.push({depth:item.at-frame.z,type:item.kind,x:(item.kind==='sweep'?sweepLane(zAtImpact,item):item.lane)*LANE});
    }
    for (const prop of props.sort((a,b) => b.depth-a.depth)) {
      const p = track(prop.x, prop.depth);
      const s = p.scale * Math.min(width, height * 1.8) / 740;
      const glow = profile.hue;
      if (prop.type === 'coin') {
        disc(ctx,p.x,p.y-25*s,10*s,10*s,'#e4ad5b44');
        disc(ctx,p.x,p.y-25*s,5.7*s,10*s,'#db9d41');
        disc(ctx,p.x,p.y-25*s,3.7*s,7.8*s,'#ffdb95');
      } else if (prop.type === 'lamp') {
        bevel(ctx,p.x,p.y,18*s,53*s,'#263537','#b2a87b');
        disc(ctx,p.x,p.y-55*s,13*s,13*s,'#ffcf7542');
        disc(ctx,p.x,p.y-53*s,4*s,7*s,'#ffd07a');
      } else if (prop.type === 'sweep') {
        bevel(ctx,p.x,p.y,62*s,63*s,'#66453a','#da8b66');
        line(ctx,{x:p.x-23*s,y:p.y-14*s},{x:p.x+11*s,y:p.y-49*s},'#ddab77',3*s);
      } else if (prop.type === 'beam' || prop.type === 'wall') {
        const center = track(0,prop.depth);
        for (const side of [-142,142]) {
          const base = track(side,prop.depth);
          bevel(ctx,base.x,base.y,22*s,99*s,'#29383c','#a28467');
        }
        bevel(ctx,center.x,center.y-55*s,305*s,19*s,'#506061','#c99d72');
        if (prop.type === 'wall') bevel(ctx,center.x,center.y,305*s,55*s,'#3f302a','#d69363');
      } else if (prop.type === 'gate') {
        for (const side of [-LANE,0,LANE]) {
          const gate = track(side,prop.depth);
          if (side !== prop.x) {
            bevel(ctx,gate.x,gate.y,91*s,45*s,'#69463c','#efa782');
          } else {
            for (const offset of [-35,35]) {
              bevel(ctx,gate.x+offset*s,gate.y,8*s,71*s,'#345a52','#a9efd5');
              disc(ctx,gate.x+offset*s,gate.y-74*s,5*s,5*s,'#baf1d5');
            }
          }
        }
      } else if (prop.type === 'fork') {
        const {fork} = segment;
        for (const side of fork ? [fork] : [-1,1]) {
          const post = track(side*121,prop.depth);
          bevel(ctx,post.x,post.y,19*s,82*s,'#3e4c48','#f5d791');
          disc(ctx,post.x,post.y-87*s,8*s,8*s,'#f9ca78');
        }
      }
    }

    if (!this.reducedMotion?.matches) {
      for (let i = 0; i < 24; i++) {
        const x = ((i * 191 + frame.tick * (i % 5 - 2) / 2) % width + width) % width;
        const y = (i * 73 + frame.tick * (profile.weather === 'rain' ? 2 : .2)) % height;
        if (profile.weather === 'rain') line(ctx,{x,y},{x:x-4,y:y+12},'#a1d1f14a',1);
        else disc(ctx,x,y,1+i%3/2,1+i%3/3,profile.hue + (i%2 ? '75' : '35'));
      }
    }
    this.explorer(runner,frame,track,width,height);
  }

  forkRoad(context,track,fork,branch,finish,tint) {
    const choices = fork ? [fork] : [-1,1];
    for (const side of choices) {
      const selected = branch === side;
      for (let i=5;i>=0;i--) {
        const approach = track(side*(49+i*31),finish+i*19);
        const far = track(side*(80+i*31),finish+(i+1)*19);
        const width = (fork ? 121 : 74)*track(0,finish+i*19).scale;
        const offset = selected ? '#c8bc84' : '#8ba49c';
        polygon(context,[
          {x:approach.x-width/2,y:approach.y},{x:approach.x+width/2,y:approach.y},
          {x:far.x+width*.46,y:far.y},{x:far.x-width*.46,y:far.y},
        ],i%2===0 ? tint : offset);
      }
    }
  }

  explorer(runner, frame, track, width, height) {
    const {ctx} = this;
    const p = track(frame.x, 0);
    if (!runner.air) disc(ctx,p.x,p.y-2,26*p.scale,8*p.scale,'#060e12a0');
    const scale = Math.max(.62,Math.min(width/650,height/390));
    const jump = runner.air ? Math.sin((frame.air / (runner.mode === 'sail' ? 19 : 16)) * Math.PI) * 36 : 0;
    const crouch = runner.slide ? .57 : 1;
    const stride = frame.tick ? Math.sin(frame.tick*.62)*(runner.mode==='foot' ? 10 : 3) : 5;
    ctx.save();
    ctx.translate(p.x,p.y-jump*scale);
    ctx.scale(scale,scale*crouch);
    ctx.rotate(frame.vx*.009);
    if (runner.mode === 'raft' || runner.mode === 'cart') {
      bevel(ctx,0,6,68,22,runner.mode === 'raft' ? '#5f5541' : '#2f4044','#c4a779');
      if (runner.mode === 'cart') for (const x of [-20,20]) disc(ctx,x,5,6,6,'#141d20');
    }
    if (runner.mode === 'cable') {
      const wire = track(0,0,height*.19);
      line(ctx,{x:0,y:-54},{x:(wire.x-p.x)/scale,y:(wire.y-p.y)/scale},'#cbb891',2);
    }
    if (runner.mode === 'sail') {
      polygon(ctx,[{x:-77,y:-96},{x:0,y:-129},{x:77,y:-96},{x:0,y:-102}],'#a87b46');
      line(ctx,{x:-40,y:-100},{x:-12,y:-51},'#d7c099',1.8);
      line(ctx,{x:40,y:-100},{x:12,y:-51},'#d7c099',1.8);
    }
    for (const side of [-1, 1]) {
      line(ctx,{x:side*8,y:-22},{x:side*(12+stride),y:Math.min(0,side*stride)},'#26383a',8);
      line(ctx,{x:side*(12+stride),y:Math.min(0,side*stride)},{x:side*(17+stride),y:Math.min(0,side*stride)},'#141c1d',5);
      line(ctx,{x:side*13,y:-48},{x:side*22,y:-32+side*stride*.5},'#557369',7);
    }
    polygon(ctx,[{x:-14,y:-55},{x:13,y:-55},{x:18,y:-25},{x:3,y:-18},{x:-16,y:-27}],'#426e67');
    polygon(ctx,[{x:-11,y:-49},{x:12,y:-49},{x:9,y:-26},{x:-10,y:-29}],'#92794f');
    line(ctx,{x:-9,y:-43},{x:10,y:-42},'#e0bc7d',2);
    disc(ctx,0,-59,10,11,'#334b44');
    disc(ctx,0,-65,11,5,'#53756b');
    polygon(ctx,[{x:8,y:-54},{x:13,y:-45},{x:32+stride*.3,y:-44},{x:25,y:-53}],'#c67e44');
    ctx.restore();
  }
}

export function modeText(runner) {
  return runner.mode === 'foot' ? 'ON FOOT' : MODES[runner.mode].name.toUpperCase();
}
