import {sweepLane} from './engine.mjs';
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

export function formatCue(runner) {
  const remaining = runner.segment.length - runner.z;
  if (remaining < 145) {
    if (runner.branch) return runner.branch < 0 ? '← LEFT LOCKED' : 'RIGHT LOCKED →';
    return runner.segment.fork === -1 ? '← TURN LEFT' : runner.segment.fork === 1 ? 'TURN RIGHT →' : '← CHOOSE A FORK →';
  }
  const item = runner.segment.hazards.find(hazard => hazard.at > runner.z && hazard.at - runner.z < 159);
  if (!item) return '';
  if (item.kind === 'gap') return '↑ JUMP · BROKEN SPAN';
  if (item.kind === 'beam') return '↓ SLIDE · LOW BEAM';
  if (item.kind === 'sweep') return 'STAY CENTER · SWINGING ARM';
  if (item.kind === 'gate') return item.lane < 0 ? 'A · DRIFT LEFT' : 'DRIFT RIGHT · D';
  return 'BLOCKED PATH';
}

export class World {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
  }

  draw(runner) {
    const {canvas, ctx} = this;
    const width = Math.round(canvas.clientWidth);
    const height = Math.round(canvas.clientHeight);
    if (!width || !height) return;
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const {profile} = runner.segment;
    const n = runner.segment.index;
    const h = height * .365;
    const track = (x, depth, altitude = 0) => {
      const scale = 1 / (1 + Math.max(-25, depth) / 73);
      const rise = Math.min(1, depth / 580);
      const bend = (runner.camera * .0035 * rise * rise + runner.heading * .009 * rise) * width;
      const slope = profile.grade * .007 * height * rise;
      return {x:width * .55 + bend + x * scale * width / 340,
              y:h + (height * .61 * scale) - altitude * scale - slope, scale};
    };

    const veil = ctx.createLinearGradient(0, 0, 0, height);
    veil.addColorStop(0, profile.hue + '16');
    veil.addColorStop(.7, profile.hue + '19');
    veil.addColorStop(1,'#00000038');
    ctx.fillStyle = veil;
    ctx.fillRect(0,0,width,height);

    const total = runner.distance;
    const first = Math.floor(total / 34) * 34;
    const props = [];
    for (let i = 23; i >= 0; i--) {
      const absolute = first + i * 34;
      const near = Math.max(-24, absolute - total);
      const far = near + 34;
      const neutral = (Math.floor(absolute / 34) + n) % 3;
      const local = runner.z + near;
      const visibleMode = local >= 200 && local < 765 ? profile.mode : 'foot';
      const gap = runner.segment.hazards.some(obstacle => obstacle.kind === 'gap' && Math.abs(obstacle.at - local - 17) < 20);
      const support = [-151, 151];
      const corners = [track(support[0], near),track(support[1], near),track(support[1], far),track(support[0], far)];
      if (!gap && visibleMode !== 'cable' && visibleMode !== 'sail') {
        const palette = visibleMode === 'raft' ? ['#2b5158','#3b6370','#254650']
          : ['#53615a','#45544f','#4d5b54'];
        polygon(ctx,corners,palette[neutral]);
        const inner = [track(-137, near),track(137, near),track(137, far),track(-137, far)];
        polygon(ctx,inner,visibleMode === 'raft' ? ['#37636c','#2b5560','#325d65'][neutral] 
          : ['#626c60','#5c685d','#535e55'][neutral]);
        line(ctx,inner[0],inner[1],'#151e2188',Math.max(1,inner[0].scale * 2.5));
        for (const side of [-46, 46]) {
          line(ctx,track(side,near),track(side,far),visibleMode === 'cart' ? '#a5a093' : '#c1b89a37',Math.max(1,inner[0].scale * 2.3));
        }
        line(ctx,corners[0],corners[3],'#b8b19777',Math.max(1,corners[0].scale * 1.7));
        line(ctx,corners[1],corners[2],'#b8b19777',Math.max(1,corners[1].scale * 1.7));
      } else if (visibleMode === 'cable') {
        line(ctx,track(0,near,height*.16),track(0,far,height*.16),'#c2ab7d',Math.max(1,corners[0].scale*4));
      } else if (visibleMode === 'sail') {
        for (const x of support) line(ctx,track(x,near),track(x,far),'#c3d5ce62',2);
      }
      if (i > 0 && Math.floor(absolute/34) % 3 === 0 && visibleMode === 'foot') {
        for (const x of support) props.push({depth:near, type:'lamp', x});
      }
    }
    for (const item of runner.segment.coins) {
      if (item.at > runner.z) props.push({depth:item.at-runner.z, type:'coin', x:item.lane * LANE});
    }
    for (const item of runner.segment.hazards) {
      if (item.at <= runner.z - 9) continue;
      const side = item.kind === 'sweep' ? sweepLane(runner.z, item) : item.lane;
      props.push({depth:item.at-runner.z, type:item.kind, x:side * LANE});
    }
    props.push({depth:runner.segment.length-runner.z,type:'fork',x:0});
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
        for (const side of [-150,0,150]) {
          const post = track(side,prop.depth);
          bevel(ctx,post.x,post.y,15*s,84*s,'#252e30',glow);
        }
        const block = track(-prop.x,prop.depth);
        bevel(ctx,block.x,block.y,143*s,40*s,'#603e33','#e29767');
        disc(ctx,p.x,p.y-85*s,7*s,7*s,'#baf1d5');
      } else if (prop.type === 'fork') {
        const {fork} = runner.segment;
        for (const side of fork ? [fork] : [-1,1]) {
          const a = track(side * 96,prop.depth);
          const b = track(side * 215,prop.depth+70);
          line(ctx,a,b,'#d4a765a0',Math.max(3,s * 20));
          bevel(ctx,a.x,a.y,18*s,79*s,'#3a413a','#f1c580');
          disc(ctx,a.x,a.y-84*s,8*s,8*s,'#f9ca78');
        }
      }
    }

    for (let i = 0; i < 24; i++) {
      const x = ((i * 191 + runner.tick * (i % 5 - 2) / 2) % width + width) % width;
      const y = (i * 73 + runner.tick * (profile.weather === 'rain' ? 2 : .2)) % height;
      if (profile.weather === 'rain') line(ctx,{x,y},{x:x-4,y:y+12},'#a1d1f14a',1);
      else disc(ctx,x,y,1+i%3/2,1+i%3/3,profile.hue + (i%2 ? '75' : '35'));
    }
    this.explorer(runner,track,width,height);
  }

  explorer(runner, track, width, height) {
    const {ctx} = this;
    const p = track(runner.x, 23);
    if (!runner.air) disc(ctx,p.x,p.y-2,26*p.scale,8*p.scale,'#060e12a0');
    const scale = Math.max(.62,Math.min(width/650,height/390));
    const jump = runner.air ? Math.sin((runner.air / (runner.mode === 'sail' ? 19 : 16)) * Math.PI) * 36 : 0;
    const crouch = runner.slide ? .57 : 1;
    const stride = runner.tick ? Math.sin(runner.tick*.62)*10 : 5;
    ctx.save();
    ctx.translate(p.x,p.y-jump*scale);
    ctx.scale(scale,scale*crouch);
    ctx.rotate(runner.vx*.009);
    if (runner.mode === 'raft' || runner.mode === 'cart') {
      bevel(ctx,0,6,68,22,runner.mode === 'raft' ? '#5f5541' : '#2f4044','#c4a779');
      if (runner.mode === 'cart') for (const x of [-20,20]) disc(ctx,x,5,6,6,'#141d20');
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
