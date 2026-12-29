// MOONGLASS renderer: a frozen lake at night, painted fresh every frame on canvas — aurora
// curtains breathing over snow mountains, pine silhouettes, lantern light pooling on blue
// ice, and the sheet receding in perspective from the hack to a glowing house. The world is
// metres (see engine.js); proj() is the one place that turns metres into pixels, with the
// foreshortening of a low camera behind the hack. The house magnifier inset restores true
// top-down proportions where centimetres matter.

import { SHEET, makeRng, distToButton } from './engine.js';
import { TEAM_COLOURS } from './data.js';

export const W = 1280;
export const H = 720;

// Perspective projection. xScale narrows with distance; screenY compresses the far end.
// view.zoom / view.lift let the menu pull the camera back for the aurora vista.
export function proj(x, y, view = {}) {
  const scale = 170 - y * 3.45;
  let sx = W / 2 + x * scale;
  let sy = 706 - 602 * Math.pow(Math.max(0, y) / SHEET.length, 0.82);
  const zoom = view.zoom || 1;
  if (zoom !== 1) {
    sx = W / 2 + (sx - W / 2) * zoom;
    sy = H - (H - sy) * zoom + (view.lift || 0);
  }
  return { x: sx, y: sy, scale: scale * zoom };
}
export const unprojX = (sx, y) => (sx - W / 2) / (170 - y * 3.45);

// --- small drawing helpers shared with the UI layer -----------------------------------
export function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}
export function panel(c, x, y, w, h, alpha = 0.72) {
  roundRect(c, x, y, w, h, 14);
  c.fillStyle = `rgba(6,16,34,${alpha})`;
  c.fill();
  c.strokeStyle = 'rgba(150,210,255,0.35)';
  c.lineWidth = 1.2;
  c.stroke();
}
export function text(c, str, x, y, size, colour = '#eaf6ff', align = 'center', weight = 600, font = 'Georgia, serif') {
  c.font = `${weight} ${size}px ${font}`;
  c.textAlign = align;
  c.textBaseline = 'middle';
  c.fillStyle = colour;
  c.fillText(str, x, y);
}
export function glowText(c, str, x, y, size, colour, glow, align = 'center') {
  c.save();
  c.shadowColor = glow;
  c.shadowBlur = 22;
  text(c, str, x, y, size, colour, align, 700);
  c.restore();
}

// --- seeded scenery, rebuilt only when the rink changes --------------------------------
let sceneryCache = { key: null, data: null };
function scenery(rink) {
  if (sceneryCache.key === rink.id) return sceneryCache.data;
  const rng = makeRng(rink.seed * 7919);
  const stars = Array.from({ length: 260 }, () => ({
    x: rng() * W, y: rng() * 300, r: 0.5 + rng() * 1.5, tw: rng() * Math.PI * 2,
  }));
  const ridge = (baseY, amp, step) => {
    const pts = [];
    for (let x = -40; x <= W + 40; x += step) {
      pts.push({ x, y: baseY - rng() * amp - Math.sin(x * 0.004 + rink.seed) * amp * 0.35 });
    }
    return pts;
  };
  const farRidge = ridge(252, 118, 64);
  const nearRidge = ridge(292, 74, 52);
  const pines = [];
  for (let i = 0; i < 90; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const depth = rng();
    pines.push({
      x: W / 2 + side * (438 + rng() * 300 - depth * 56),
      y: 268 + depth * 400,
      h: 32 + depth * 104 + rng() * 24,
      lean: (rng() - 0.5) * 0.05,
    });
  }
  pines.sort((a, b) => a.y - b.y);
  const cracks = [];
  for (let i = 0; i < 46; i++) {
    const onSheet = i < 18;
    let x = onSheet ? (rng() - 0.5) * 4.4 : (rng() - 0.5) * 15;
    let y = 1 + rng() * 27;
    const pts = [{ x, y }];
    const segs = 3 + Math.floor(rng() * 4);
    for (let s = 0; s < segs; s++) {
      x += (rng() - 0.5) * 1.5;
      y += (rng() - 0.35) * 1.7;
      pts.push({ x, y });
    }
    cracks.push({ pts, alpha: 0.10 + rng() * 0.20 });
  }
  const data = { stars, farRidge, nearRidge, pines, cracks };
  sceneryCache = { key: rink.id, data };
  return data;
}

function drawSky(c, rink, time, sc) {
  const grad = c.createLinearGradient(0, 0, 0, 330);
  grad.addColorStop(0, '#02061a');
  grad.addColorStop(0.45, '#071633');
  grad.addColorStop(0.8, '#0d2a4d');
  grad.addColorStop(1, '#16406b');
  c.fillStyle = grad;
  c.fillRect(0, 0, W, 340);
  for (const star of sc.stars) {
    const a = 0.35 + 0.55 * (0.5 + 0.5 * Math.sin(time * 1.7 + star.tw));
    c.fillStyle = `rgba(220,240,255,${a.toFixed(3)})`;
    c.beginPath();
    c.arc(star.x, star.y, star.r, 0, Math.PI * 2);
    c.fill();
  }
  // The moon, high right, with a halo the aurora has to share the sky with.
  const mx = 1092;
  const my = 84;
  const halo = c.createRadialGradient(mx, my, 8, mx, my, 120);
  halo.addColorStop(0, 'rgba(240,248,255,0.5)');
  halo.addColorStop(0.25, 'rgba(200,225,255,0.16)');
  halo.addColorStop(1, 'rgba(200,225,255,0)');
  c.fillStyle = halo;
  c.fillRect(mx - 130, my - 130, 260, 260);
  c.fillStyle = '#f4f9ff';
  c.beginPath(); c.arc(mx, my, 27, 0, Math.PI * 2); c.fill();
  c.fillStyle = 'rgba(180,205,230,0.55)';
  for (const [cx, cy, cr] of [[-8, -4, 6], [7, 8, 4.5], [10, -10, 3.5], [-3, 12, 3]]) {
    c.beginPath(); c.arc(mx + cx, my + cy, cr, 0, Math.PI * 2); c.fill();
  }
}

function drawAurora(c, rink, time) {
  c.save();
  c.globalCompositeOperation = 'lighter';
  const bands = [
    { colour: rink.aurora[0], base: 96, amp: 34, thick: 74, speed: 0.16, alpha: 0.34 },
    { colour: rink.aurora[1], base: 138, amp: 44, thick: 96, speed: 0.11, alpha: 0.26 },
    { colour: rink.aurora[2], base: 62, amp: 26, thick: 54, speed: 0.21, alpha: 0.22 },
  ];
  for (const band of bands) {
    // A curtain: a waving ribbon whose lower edge drips rays of light.
    c.beginPath();
    for (let x = -30; x <= W + 30; x += 18) {
      const y = band.base
        + Math.sin(x * 0.0042 + time * band.speed * 3.1) * band.amp
        + Math.sin(x * 0.011 - time * band.speed * 5.3) * band.amp * 0.38;
      if (x === -30) c.moveTo(x, y); else c.lineTo(x, y);
    }
    for (let x = W + 30; x >= -30; x -= 18) {
      const y = band.base + band.thick
        + Math.sin(x * 0.0042 + time * band.speed * 3.1 + 0.7) * band.amp * 1.15
        + Math.sin(x * 0.017 + time * band.speed * 7.0) * 13;
      c.lineTo(x, y);
    }
    c.closePath();
    const grad = c.createLinearGradient(0, band.base - 30, 0, band.base + band.thick + 40);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.35, band.colour);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    c.globalAlpha = band.alpha * (0.82 + 0.18 * Math.sin(time * 0.35 + band.base));
    c.fillStyle = grad;
    c.fill();
    // Vertical rays shimmering inside the curtain.
    c.globalAlpha = band.alpha * 0.5;
    c.strokeStyle = band.colour;
    c.lineWidth = 2.2;
    for (let x = 6; x < W; x += 26) {
      const sway = Math.sin(x * 0.01 + time * band.speed * 6) * 9;
      const top = band.base + Math.sin(x * 0.0042 + time * band.speed * 3.1) * band.amp;
      c.beginPath();
      c.moveTo(x + sway, top + 6);
      c.lineTo(x - sway * 0.6, top + band.thick * (0.75 + 0.25 * Math.sin(x * 0.05 + time)));
      c.stroke();
    }
  }
  c.restore();
}

function drawMountains(c, sc) {
  const ridgePath = (pts, bottom) => {
    c.beginPath();
    c.moveTo(-40, bottom);
    for (const p of pts) c.lineTo(p.x, p.y);
    c.lineTo(W + 40, bottom);
    c.closePath();
  };
  ridgePath(sc.farRidge, 320);
  const far = c.createLinearGradient(0, 120, 0, 320);
  far.addColorStop(0, '#274a73');
  far.addColorStop(1, '#122c4c');
  c.fillStyle = far;
  c.fill();
  // Snow catching moonlight along the far ridge.
  c.strokeStyle = 'rgba(225,242,255,0.75)';
  c.lineWidth = 2.4;
  c.beginPath();
  sc.farRidge.forEach((p, i) => (i === 0 ? c.moveTo(p.x, p.y) : c.lineTo(p.x, p.y)));
  c.stroke();
  ridgePath(sc.nearRidge, 350);
  const near = c.createLinearGradient(0, 200, 0, 350);
  near.addColorStop(0, '#16324f');
  near.addColorStop(1, '#0a1e35');
  c.fillStyle = near;
  c.fill();
  c.strokeStyle = 'rgba(190,225,250,0.4)';
  c.lineWidth = 1.6;
  c.beginPath();
  sc.nearRidge.forEach((p, i) => (i === 0 ? c.moveTo(p.x, p.y) : c.lineTo(p.x, p.y)));
  c.stroke();
}

function drawPine(c, pine, time) {
  const sway = Math.sin(time * 0.7 + pine.x * 0.02) * 1.4;
  c.save();
  c.translate(pine.x, pine.y);
  c.rotate(pine.lean);
  const h = pine.h;
  c.fillStyle = '#2a1c12';
  c.fillRect(-h * 0.022, -h * 0.12, h * 0.044, h * 0.12);
  const layers = 4;
  for (let i = 0; i < layers; i++) {
    const t = i / layers;
    const wHalf = h * 0.30 * (1 - t * 0.72);
    const yBase = -h * (0.06 + t * 0.62);
    const yTip = yBase - h * 0.42;
    const grad = c.createLinearGradient(-wHalf, 0, wHalf, 0);
    grad.addColorStop(0, '#071d1c');
    grad.addColorStop(0.55, '#0d2f2b');
    grad.addColorStop(1, '#061716');
    c.fillStyle = grad;
    c.beginPath();
    c.moveTo(-wHalf, yBase);
    c.quadraticCurveTo(-wHalf * 0.4, yBase - h * 0.16, sway * (i + 1) * 0.4, yTip);
    c.quadraticCurveTo(wHalf * 0.4, yBase - h * 0.16, wHalf, yBase);
    c.quadraticCurveTo(0, yBase + h * 0.05, -wHalf, yBase);
    c.fill();
    // Snow resting on the boughs.
    c.strokeStyle = 'rgba(230,245,255,0.5)';
    c.lineWidth = Math.max(1, h * 0.016);
    c.beginPath();
    c.moveTo(-wHalf * 0.82, yBase - h * 0.02);
    c.quadraticCurveTo(0, yBase - h * 0.10, wHalf * 0.82, yBase - h * 0.02);
    c.stroke();
  }
  c.restore();
}

function sheetPolygon(view, inset = 0) {
  const pts = [];
  const steps = 26;
  for (let i = 0; i <= steps; i++) {
    const y = (i / steps) * SHEET.length;
    pts.push(proj(-SHEET.halfWidth - inset, y, view));
  }
  for (let i = steps; i >= 0; i--) {
    const y = (i / steps) * SHEET.length;
    pts.push(proj(SHEET.halfWidth + inset, y, view));
  }
  return pts;
}
function tracePoly(c, pts) {
  c.beginPath();
  pts.forEach((p, i) => (i === 0 ? c.moveTo(p.x, p.y) : c.lineTo(p.x, p.y)));
  c.closePath();
}

function drawIce(c, rink, view, sc, time) {
  // The frozen lake beyond the sheet: deep blue glass with drifting light.
  const lake = c.createLinearGradient(0, 240, 0, H);
  lake.addColorStop(0, '#1b4468');
  lake.addColorStop(0.4, '#14375c');
  lake.addColorStop(1, '#0a2444');
  c.fillStyle = lake;
  c.fillRect(0, 238, W, H - 238);
  // Aurora reflected in the lake, smeared vertically.
  c.save();
  c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 3; i++) {
    const xBase = 180 + i * 430 + Math.sin(time * 0.22 + i * 2.1) * 60;
    const grad = c.createLinearGradient(0, 250, 0, 640);
    grad.addColorStop(0, rink.aurora[i] + '55');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = grad;
    c.beginPath();
    c.ellipse(xBase, 430, 150 - i * 22, 210, 0.12, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();

  // Snow banks heaped along the sheet edges, blue-shadowed rather than blank white.
  tracePoly(c, sheetPolygon(view, 0.42));
  c.fillStyle = '#b9d6ea';
  c.fill();
  tracePoly(c, sheetPolygon(view, 0.20));
  c.fillStyle = '#d7eaf6';
  c.fill();

  // The sheet itself: clear blue ice, brighter toward the house lights.
  tracePoly(c, sheetPolygon(view, 0));
  const sheetGrad = c.createLinearGradient(0, 90, 0, H);
  sheetGrad.addColorStop(0, rink.ice);
  sheetGrad.addColorStop(0.55, '#cfe9f7');
  sheetGrad.addColorStop(1, rink.deep);
  c.fillStyle = sheetGrad;
  c.fill();
  c.save();
  tracePoly(c, sheetPolygon(view, 0));
  c.clip();
  // Pebble sparkle and long skate-polish streaks down the sheet.
  const rng = makeRng(rink.seed * 31 + 7);
  c.fillStyle = 'rgba(255,255,255,0.5)';
  for (let i = 0; i < 340; i++) {
    const p = proj((rng() - 0.5) * 4.6, rng() * SHEET.length, view);
    c.globalAlpha = 0.08 + rng() * 0.3;
    c.fillRect(p.x, p.y, 1.6, 1.1);
  }
  c.globalAlpha = 1;
  for (const crack of sc.cracks) {
    c.strokeStyle = `rgba(240,250,255,${crack.alpha.toFixed(3)})`;
    c.lineWidth = 1;
    c.beginPath();
    crack.pts.forEach((pt, i) => {
      const p = proj(pt.x, pt.y, view);
      if (i === 0) c.moveTo(p.x, p.y); else c.lineTo(p.x, p.y);
    });
    c.stroke();
  }
  // Centre line and the house rings, foreshortened by the camera.
  const line = (y, colour, width) => {
    const a = proj(-SHEET.halfWidth, y, view);
    const b = proj(SHEET.halfWidth, y, view);
    c.strokeStyle = colour;
    c.lineWidth = width;
    c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
  };
  const centreTop = proj(0, SHEET.length, view);
  const centreBot = proj(0, 0, view);
  c.strokeStyle = 'rgba(70,130,190,0.35)';
  c.lineWidth = 2;
  c.beginPath(); c.moveTo(centreBot.x, centreBot.y); c.lineTo(centreTop.x, centreTop.y); c.stroke();
  line(SHEET.hogY, 'rgba(220,60,60,0.85)', 4);            // far hog line
  line(SHEET.houseY, 'rgba(70,130,190,0.55)', 2);          // tee line
  line(SHEET.backY, 'rgba(220,60,60,0.7)', 3);             // back line
  const house = proj(0, SHEET.houseY, view);
  const ring = (r, fill) => {
    c.beginPath();
    c.ellipse(house.x, house.y, r * house.scale, r * house.scale * 0.30, 0, 0, Math.PI * 2);
    c.fillStyle = fill;
    c.fill();
  };
  ring(SHEET.houseR, 'rgba(38,92,180,0.88)');
  ring(1.22, 'rgba(245,250,255,0.95)');
  ring(0.61, 'rgba(205,44,52,0.92)');
  ring(0.15, 'rgba(245,250,255,0.98)');
  c.strokeStyle = 'rgba(255,255,255,0.65)';
  c.lineWidth = 1.6;
  c.beginPath();
  c.ellipse(house.x, house.y, SHEET.houseR * house.scale, SHEET.houseR * house.scale * 0.30, 0, 0, Math.PI * 2);
  c.stroke();
  // The hack: two footholds frozen in at the delivery end.
  for (const side of [-1, 1]) {
    const p = proj(side * 0.16, SHEET.hackY, view);
    c.fillStyle = '#33475e';
    roundRect(c, p.x - 13, p.y - 5, 26, 10, 4);
    c.fill();
    c.fillStyle = 'rgba(255,255,255,0.35)';
    c.fillRect(p.x - 13, p.y - 5, 26, 2.4);
  }
  c.restore();

  // Far boards: a low timber wall closing the sheet, hung with a painted club sign and a
  // string of lantern bulbs, so the ice ends in a place rather than a hard edge.
  const bl = proj(-SHEET.halfWidth - 0.5, SHEET.length, view);
  const br = proj(SHEET.halfWidth + 0.5, SHEET.length, view);
  const boardH = Math.max(14, bl.scale * 0.34);
  const wood = c.createLinearGradient(0, bl.y - boardH, 0, bl.y + 4);
  wood.addColorStop(0, '#4a3421');
  wood.addColorStop(1, '#2c1e12');
  c.fillStyle = wood;
  roundRect(c, bl.x, bl.y - boardH, br.x - bl.x, boardH + 5, 4);
  c.fill();
  c.strokeStyle = 'rgba(255,220,170,0.28)';
  c.lineWidth = 1.2;
  for (let x = bl.x + 18; x < br.x - 8; x += 26) {
    c.beginPath(); c.moveTo(x, bl.y - boardH + 3); c.lineTo(x, bl.y + 2); c.stroke();
  }
  // Snow cap on the boards.
  c.fillStyle = '#e6f3fb';
  roundRect(c, bl.x - 3, bl.y - boardH - 5, br.x - bl.x + 6, 8, 4);
  c.fill();
  text(c, '· M O O N G L A S S ·', (bl.x + br.x) / 2, bl.y - boardH / 2 + 1,
    Math.max(11, bl.scale * 0.20), '#ffe3a3', 'center', 700);
  // String of warm bulbs sagging above the sign.
  c.strokeStyle = 'rgba(20,14,8,0.8)';
  c.lineWidth = 1.4;
  c.beginPath();
  c.moveTo(bl.x, bl.y - boardH - 16);
  c.quadraticCurveTo((bl.x + br.x) / 2, bl.y - boardH + 2, br.x, bl.y - boardH - 16);
  c.stroke();
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const x = bl.x + (br.x - bl.x) * t;
    const y = bl.y - boardH - 16 + Math.sin(t * Math.PI) * 15;
    const flicker = 0.8 + 0.2 * Math.sin(time * 5 + i * 1.7);
    c.fillStyle = `rgba(255,196,110,${flicker.toFixed(3)})`;
    c.beginPath(); c.arc(x, y + 4, 3.2, 0, Math.PI * 2); c.fill();
  }
}

function drawLanesAndScars(c, view, lanes, scars, time) {
  if (lanes && lanes.size) {
    c.save();
    c.globalCompositeOperation = 'lighter';
    for (const [key, polish] of lanes) {
      const [ix, iy] = key.split(',').map(Number);
      const p = proj(ix * 0.3, iy * 0.55, view);
      const rx = 0.30 * p.scale;
      const grad = c.createRadialGradient(p.x, p.y, 1, p.x, p.y, rx);
      const a = 0.15 * polish * (0.85 + 0.15 * Math.sin(time * 2.4 + ix + iy));
      grad.addColorStop(0, `rgba(110,255,215,${a.toFixed(3)})`);
      grad.addColorStop(0.6, `rgba(70,200,255,${(a * 0.55).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = grad;
      c.beginPath();
      c.ellipse(p.x, p.y, rx, rx * 0.34, 0, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }
  if (scars && scars.length) {
    c.save();
    c.lineCap = 'round';
    for (const scar of scars) {
      const p = proj(scar.x, scar.y, view);
      const dx = Math.cos(scar.angle) * scar.len * 0.5 * p.scale;
      const dy = Math.sin(scar.angle) * scar.len * 0.5 * p.scale * 0.3;
      c.strokeStyle = `rgba(248,252,255,${(0.35 + scar.strength * 0.45).toFixed(3)})`;
      c.lineWidth = 2.6;
      c.beginPath(); c.moveTo(p.x - dx, p.y - dy); c.lineTo(p.x + dx, p.y + dy); c.stroke();
      c.strokeStyle = 'rgba(120,170,210,0.5)';
      c.lineWidth = 1.1;
      c.beginPath(); c.moveTo(p.x - dx, p.y - dy + 2); c.lineTo(p.x + dx, p.y + dy + 2); c.stroke();
    }
    c.restore();
  }
}

function drawLanterns(c, rink, view, time) {
  const spots = [];
  for (const side of [-1, 1]) {
    for (const y of [2.5, 7.5, 12.5, 17.5, 22.5, 26.5]) spots.push({ x: side * 3.15, y });
  }
  spots.sort((a, b) => b.y - a.y);
  for (const spot of spots) {
    const p = proj(spot.x, spot.y, view);
    const h = Math.max(16, p.scale * 0.62);
    const flicker = 0.86 + 0.14 * Math.sin(time * 7 + spot.x * 13 + spot.y * 7) *
      Math.sin(time * 3.1 + spot.y);
    // Light pooling on the ice.
    c.save();
    c.globalCompositeOperation = 'lighter';
    const pool = c.createRadialGradient(p.x, p.y, 2, p.x, p.y, h * 2.5);
    pool.addColorStop(0, `rgba(255,176,92,${(0.34 * flicker).toFixed(3)})`);
    pool.addColorStop(1, 'rgba(255,150,60,0)');
    c.fillStyle = pool;
    c.beginPath();
    c.ellipse(p.x, p.y, h * 2.5, h * 0.85, 0, 0, Math.PI * 2);
    c.fill();
    c.restore();
    // Post and lantern cage.
    c.strokeStyle = '#1c140d';
    c.lineWidth = Math.max(2, p.scale * 0.035);
    c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x, p.y - h); c.stroke();
    const lw = Math.max(7, p.scale * 0.13);
    const lh = lw * 1.35;
    const ly = p.y - h - lh;
    const glow = c.createRadialGradient(p.x, ly + lh / 2, 1, p.x, ly + lh / 2, lw * 3.4);
    glow.addColorStop(0, `rgba(255,205,130,${(0.85 * flicker).toFixed(3)})`);
    glow.addColorStop(0.35, `rgba(255,170,80,${(0.35 * flicker).toFixed(3)})`);
    glow.addColorStop(1, 'rgba(255,150,60,0)');
    c.fillStyle = glow;
    c.beginPath(); c.arc(p.x, ly + lh / 2, lw * 3.4, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#241a10';
    roundRect(c, p.x - lw / 2 - 2, ly - 3, lw + 4, lh + 6, 3);
    c.fill();
    const flame = c.createLinearGradient(0, ly, 0, ly + lh);
    flame.addColorStop(0, '#fff3cf');
    flame.addColorStop(0.55, rink.lantern);
    flame.addColorStop(1, '#e07b2a');
    c.fillStyle = flame;
    roundRect(c, p.x - lw / 2, ly, lw, lh, 2.5);
    c.fill();
  }
}

// A granite stone: polished grey body with speckle, a coloured handle, a moonlit rim and a
// soft reflection smeared on the ice beneath it. Drawn at any scale (sheet or magnifier).
export function drawStone(c, sx, sy, r, stone, opts = {}) {
  const colours = TEAM_COLOURS[stone.team];
  const alpha = stone.fade === undefined ? 1 : stone.fade;
  c.save();
  c.globalAlpha = alpha;
  if (!opts.noShadow) {
    c.fillStyle = 'rgba(8,24,48,0.38)';
    c.beginPath();
    c.ellipse(sx + r * 0.16, sy + r * 0.52, r * 1.04, r * 0.34, 0, 0, Math.PI * 2);
    c.fill();
    // Reflection: a faint inverted smear of handle colour.
    c.fillStyle = colours.glow + '0.20)';
    c.beginPath();
    c.ellipse(sx, sy + r * 0.78, r * 0.72, r * 0.30, 0, 0, Math.PI * 2);
    c.fill();
  }
  const body = c.createRadialGradient(sx - r * 0.35, sy - r * 0.42, r * 0.15, sx, sy, r * 1.12);
  body.addColorStop(0, '#c9d4de');
  body.addColorStop(0.45, '#8d9aa8');
  body.addColorStop(0.82, '#5a6775');
  body.addColorStop(1, '#39434f');
  c.fillStyle = body;
  c.beginPath();
  c.ellipse(sx, sy, r, r * 0.80, 0, 0, Math.PI * 2);
  c.fill();
  // Granite speckle, seeded per stone so it rotates with the stone.
  const rng = makeRng(stone.id * 2654435761 % 2147483647);
  c.fillStyle = 'rgba(240,248,255,0.55)';
  for (let i = 0; i < 22; i++) {
    const a = rng() * Math.PI * 2 + stone.angle;
    const d = rng() * r * 0.82;
    c.globalAlpha = alpha * (0.25 + rng() * 0.5);
    c.fillRect(sx + Math.cos(a) * d, sy + Math.sin(a) * d * 0.8, 1.5, 1.2);
  }
  c.globalAlpha = alpha;
  // Running band and top plate.
  c.strokeStyle = 'rgba(230,242,252,0.75)';
  c.lineWidth = Math.max(1, r * 0.07);
  c.beginPath();
  c.ellipse(sx, sy + r * 0.10, r * 0.97, r * 0.72, 0, 0.15 * Math.PI, 0.85 * Math.PI);
  c.stroke();
  const plate = c.createRadialGradient(sx - r * 0.2, sy - r * 0.3, 1, sx, sy - r * 0.12, r * 0.72);
  plate.addColorStop(0, '#e8f0f7');
  plate.addColorStop(1, '#9fb0c0');
  c.fillStyle = plate;
  c.beginPath();
  c.ellipse(sx, sy - r * 0.14, r * 0.68, r * 0.50, 0, 0, Math.PI * 2);
  c.fill();
  // Handle: two posts and a grip, turned by the stone's spin angle.
  const ha = stone.angle;
  const hx = Math.cos(ha) * r * 0.34;
  const hy = Math.sin(ha) * r * 0.24 - r * 0.14;
  c.strokeStyle = colours.handleDark;
  c.lineWidth = Math.max(2, r * 0.20);
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(sx - hx, sy - hy - r * 0.30);
  c.lineTo(sx + hx, sy + hy - r * 0.30);
  c.stroke();
  c.strokeStyle = colours.handle;
  c.lineWidth = Math.max(1.6, r * 0.15);
  c.beginPath();
  c.moveTo(sx - hx, sy - hy - r * 0.36);
  c.lineTo(sx + hx, sy + hy - r * 0.36);
  c.stroke();
  for (const sgn of [-1, 1]) {
    c.fillStyle = colours.handleDark;
    c.beginPath();
    c.arc(sx + sgn * hx, sy + sgn * hy - r * 0.20, Math.max(1.6, r * 0.11), 0, Math.PI * 2);
    c.fill();
  }
  // Moonlit rim light.
  c.strokeStyle = 'rgba(255,255,255,0.85)';
  c.lineWidth = Math.max(1, r * 0.06);
  c.beginPath();
  c.ellipse(sx, sy, r * 0.98, r * 0.79, 0, Math.PI * 1.05, Math.PI * 1.62);
  c.stroke();
  if (opts.ring) {
    c.strokeStyle = opts.ring;
    c.lineWidth = 2.4;
    c.setLineDash([6, 5]);
    c.beginPath();
    c.ellipse(sx, sy, r * 1.28, r * 1.02, 0, 0, Math.PI * 2);
    c.stroke();
    c.setLineDash([]);
  }
  c.restore();
}

// The curler mid-delivery: a low lunge out of the hack, trailing leg stretched, free arm
// back for balance, delivering hand on the handle. Stylised silhouette with a team jacket.
export function drawCurler(c, sx, sy, scale, team, progress, time) {
  const colours = TEAM_COLOURS[team];
  const s = scale / 150;
  c.save();
  c.translate(sx, sy);
  c.scale(s, s);
  c.lineCap = 'round';
  // Shadow stretched by lantern light.
  c.fillStyle = 'rgba(8,24,48,0.35)';
  c.beginPath();
  c.ellipse(6, 26, 74, 13, 0, 0, Math.PI * 2);
  c.fill();
  const bob = Math.sin(progress * Math.PI) * -4;
  // Trailing leg, toe dragging.
  c.strokeStyle = '#18242f';
  c.lineWidth = 15;
  c.beginPath(); c.moveTo(-6, -34 + bob); c.lineTo(-58, 8); c.lineTo(-86, 22); c.stroke();
  // Sliding leg folded under.
  c.beginPath(); c.moveTo(-2, -32 + bob); c.lineTo(26, -6); c.lineTo(20, 20); c.stroke();
  // Boots.
  c.fillStyle = '#0e151d';
  roundRect(c, -98, 16, 26, 10, 4); c.fill();
  roundRect(c, 8, 18, 28, 10, 4); c.fill();
  // Torso leaning over the stone.
  const torso = c.createLinearGradient(-20, -96, 34, -30);
  torso.addColorStop(0, colours.handle);
  torso.addColorStop(1, colours.handleDark);
  c.fillStyle = torso;
  c.beginPath();
  c.moveTo(-24, -38 + bob);
  c.quadraticCurveTo(-30, -92 + bob, 2, -104 + bob);
  c.quadraticCurveTo(34, -100 + bob, 38, -66 + bob);
  c.quadraticCurveTo(30, -40 + bob, 6, -32 + bob);
  c.closePath();
  c.fill();
  // Delivering arm reaching to the handle.
  c.strokeStyle = colours.handleDark;
  c.lineWidth = 12;
  c.beginPath(); c.moveTo(30, -88 + bob); c.lineTo(52, -52 + bob); c.lineTo(66, -26); c.stroke();
  // Balance arm swept back.
  c.strokeStyle = colours.handle;
  c.beginPath(); c.moveTo(6, -96 + bob); c.lineTo(-38, -78 + bob); c.lineTo(-64, -52 + bob); c.stroke();
  // Head with a wool hat and scarf tail flying.
  c.fillStyle = '#e8b48f';
  c.beginPath(); c.arc(16, -116 + bob, 15, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#22364a';
  c.beginPath(); c.arc(16, -122 + bob, 15.5, Math.PI * 0.95, Math.PI * 2.05); c.fill();
  c.fillRect(0, -126 + bob, 33, 7);
  c.fillStyle = '#f2f7fb';
  c.beginPath(); c.arc(16, -136 + bob, 5.5, 0, Math.PI * 2); c.fill();
  c.strokeStyle = colours.handle;
  c.lineWidth = 7;
  c.beginPath();
  c.moveTo(4, -104 + bob);
  c.quadraticCurveTo(-26, -98 + bob + Math.sin(time * 6) * 3, -48, -84 + bob);
  c.stroke();
  c.restore();
}

// Sweeping brush in front of a moving stone, with ice spray kicked up by the scrubbing.
export function drawBrush(c, sx, sy, scale, team, time, spray) {
  const colours = TEAM_COLOURS[team];
  const scrub = Math.sin(time * 26) * scale * 0.10;
  const bx = sx + scrub;
  const by = sy - scale * 0.34;
  c.save();
  c.lineCap = 'round';
  // Handle angling up toward the unseen sweeper.
  c.strokeStyle = '#4a3520';
  c.lineWidth = Math.max(2.4, scale * 0.045);
  c.beginPath();
  c.moveTo(bx, by);
  c.lineTo(bx + scale * 0.55, by - scale * 0.95);
  c.stroke();
  // Brush head.
  c.fillStyle = colours.handleDark;
  roundRect(c, bx - scale * 0.30, by - scale * 0.07, scale * 0.60, scale * 0.15, 4);
  c.fill();
  c.strokeStyle = 'rgba(245,250,255,0.9)';
  c.lineWidth = 1.6;
  for (let i = -4; i <= 4; i++) {
    c.beginPath();
    c.moveTo(bx + i * scale * 0.065, by + scale * 0.08);
    c.lineTo(bx + i * scale * 0.075 - scrub * 0.3, by + scale * 0.20);
    c.stroke();
  }
  // Polished sheen right under the brush.
  c.globalCompositeOperation = 'lighter';
  const sheen = c.createRadialGradient(bx, by + scale * 0.16, 1, bx, by + scale * 0.16, scale * 0.55);
  sheen.addColorStop(0, 'rgba(160,255,230,0.55)');
  sheen.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = sheen;
  c.beginPath();
  c.ellipse(bx, by + scale * 0.16, scale * 0.55, scale * 0.20, 0, 0, Math.PI * 2);
  c.fill();
  c.restore();
  if (spray) {
    c.save();
    c.fillStyle = 'rgba(240,250,255,0.85)';
    for (const p of spray) {
      c.globalAlpha = Math.max(0, p.life);
      c.beginPath();
      c.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }
}

// Top-down house magnifier: true proportions, every stone, distance rings, shot-stone ring.
export function drawMagnifier(c, cx, cy, radius, stones, time, highlightId = null) {
  c.save();
  // Brass-rimmed glass.
  const rim = c.createRadialGradient(cx - radius * 0.4, cy - radius * 0.4, radius * 0.2, cx, cy, radius);
  rim.addColorStop(0, '#f0d492');
  rim.addColorStop(0.75, '#b98a3e');
  rim.addColorStop(1, '#7c5a24');
  c.fillStyle = rim;
  c.beginPath(); c.arc(cx, cy, radius + 7, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.arc(cx, cy, radius, 0, Math.PI * 2); c.clip();
  const ice = c.createRadialGradient(cx, cy, 4, cx, cy, radius);
  ice.addColorStop(0, '#e8f5fc');
  ice.addColorStop(1, '#a9cfe8');
  c.fillStyle = ice;
  c.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
  const k = radius / 2.45; // metres to pixels: house plus a margin of guards
  const ring = (r, fill) => {
    c.beginPath(); c.arc(cx, cy, r * k, 0, Math.PI * 2);
    c.fillStyle = fill; c.fill();
  };
  ring(SHEET.houseR, 'rgba(38,92,180,0.9)');
  ring(1.22, 'rgba(248,252,255,0.97)');
  ring(0.61, 'rgba(205,44,52,0.94)');
  ring(0.15, '#ffffff');
  c.strokeStyle = 'rgba(60,110,170,0.5)';
  c.lineWidth = 1.4;
  c.beginPath(); c.moveTo(cx - radius, cy); c.lineTo(cx + radius, cy); c.stroke();
  c.beginPath(); c.moveTo(cx, cy - radius); c.lineTo(cx, cy + radius); c.stroke();
  // Stones in true position (guards below the house appear at the bottom of the glass).
  const sorted = [...stones].filter((s) => !s.out).sort((a, b) => a.y - b.y);
  for (const s of sorted) {
    const sx = cx + s.x * k;
    const sy = cy - (s.y - SHEET.houseY) * k;
    if (Math.hypot(sx - cx, sy - cy) > radius + 14) continue;
    drawStone(c, sx, sy, SHEET.stoneR * k, s, {
      noShadow: true,
      ring: s.id === highlightId ? 'rgba(255,210,90,0.95)' : null,
    });
  }
  // Glass glare.
  const glare = c.createLinearGradient(cx - radius, cy - radius, cx + radius * 0.4, cy + radius * 0.2);
  glare.addColorStop(0, 'rgba(255,255,255,0.34)');
  glare.addColorStop(0.45, 'rgba(255,255,255,0.05)');
  glare.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = glare;
  c.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
  c.restore();
  text(c, 'HOUSE', cx, cy - radius - 20, 15, '#ffe3a3', 'center', 700, 'Georgia, serif');
}

// The brass measure: a pivoting arm from the button sweeping out to each contending stone,
// with a readout in centimetres. progress 0..1 drives the sweep and the reveal.
export function drawMeasure(c, view, pair, progress, time) {
  if (!pair) return;
  const button = proj(0, SHEET.houseY, view);
  c.save();
  const entries = [pair.a, pair.b];
  entries.forEach((entry, i) => {
    const s = entry.stone;
    const p = proj(s.x, s.y, view);
    const local = Math.max(0, Math.min(1, progress * 1.6 - i * 0.45));
    const ex = button.x + (p.x - button.x) * local;
    const ey = button.y + (p.y - button.y) * local;
    // Brass arm with engraved ticks.
    const grad = c.createLinearGradient(button.x, button.y, ex, ey);
    grad.addColorStop(0, '#8a6428');
    grad.addColorStop(0.5, '#f0d492');
    grad.addColorStop(1, '#b98a3e');
    c.strokeStyle = grad;
    c.lineWidth = 5;
    c.lineCap = 'round';
    c.beginPath(); c.moveTo(button.x, button.y); c.lineTo(ex, ey); c.stroke();
    c.strokeStyle = 'rgba(90,64,20,0.8)';
    c.lineWidth = 1.4;
    for (let t = 0.15; t < local; t += 0.12) {
      const tx = button.x + (p.x - button.x) * t;
      const ty = button.y + (p.y - button.y) * t;
      c.beginPath(); c.moveTo(tx, ty - 5); c.lineTo(tx, ty + 5); c.stroke();
    }
    // Caliper jaw at the stone.
    c.strokeStyle = '#f0d492';
    c.lineWidth = 3.4;
    c.beginPath();
    c.arc(ex, ey, Math.max(8, SHEET.stoneR * p.scale * 1.15), Math.PI * 0.7, Math.PI * 1.9);
    c.stroke();
    if (local >= 1) {
      const cm = Math.round(entry.d * 100);
      const label = `${TEAM_COLOURS[s.team].label} ${cm} cm`;
      const lx = p.x + (i === 0 ? -84 : 84);
      const ly = p.y - 52 - i * 6;
      panel(c, lx - 62, ly - 16, 124, 32, 0.85);
      text(c, label, lx, ly, 17, s.team === 'you' ? '#ffb08a' : '#a8d8ff', 'center', 700);
    }
  });
  // Pivot jewel on the button.
  const jewel = c.createRadialGradient(button.x - 3, button.y - 3, 1, button.x, button.y, 11);
  jewel.addColorStop(0, '#fff2cf');
  jewel.addColorStop(0.6, '#d9a84e');
  jewel.addColorStop(1, '#7c5a24');
  c.fillStyle = jewel;
  c.beginPath(); c.arc(button.x, button.y, 10, 0, Math.PI * 2); c.fill();
  if (progress > 0.75) {
    const winner = pair.a.d <= pair.b.d ? pair.a : pair.b;
    const margin = Math.abs(pair.b.d - pair.a.d) * 100;
    panel(c, W / 2 - 280, 566, 560, 52, 0.85);
    glowText(c, `⚖ Measure: ${TEAM_COLOURS[winner.stone.team].label} by ${margin.toFixed(1)} cm`,
      W / 2, 593, 30, '#ffe9b8', 'rgba(255,190,80,0.8)');
  }
  c.restore();
}

// The whole night scene. view carries everything dynamic; UI chrome is drawn by main.js.
export function drawScene(c, view) {
  const { rink, time } = view;
  const sc = scenery(rink);
  drawSky(c, rink, time, sc);
  drawAurora(c, rink, time);
  drawMountains(c, sc);
  drawIce(c, rink, view, sc, time);
  drawLanesAndScars(c, view, view.lanes, view.scars, time);

  // Aim preview: dotted, honest early, fading where the ice takes over.
  if (view.previewPath && view.previewPath.length > 1) {
    c.save();
    view.previewPath.forEach((pt, i) => {
      if (i % 2 === 1) return;
      const p = proj(pt.x, pt.y, view);
      const fade = 1 - i / view.previewPath.length;
      c.fillStyle = `rgba(255,176,66,${(0.25 + fade * 0.75).toFixed(3)})`;
      c.beginPath();
      c.arc(p.x, p.y, 3.0 + fade * 3.4, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = `rgba(255,246,220,${(0.35 + fade * 0.6).toFixed(3)})`;
      c.beginPath();
      c.arc(p.x, p.y, 1.4 + fade * 1.5, 0, Math.PI * 2);
      c.fill();
    });
    c.restore();
  }
  // Shot-call target marker: a pulsing brass ring where the call wants the stone.
  if (view.targetMarker) {
    const p = proj(view.targetMarker.x, view.targetMarker.y, view);
    const pulse = 1 + Math.sin(time * 4) * 0.12;
    c.save();
    c.strokeStyle = 'rgba(255,214,120,0.95)';
    c.lineWidth = 2.6;
    c.setLineDash([7, 6]);
    c.beginPath();
    c.ellipse(p.x, p.y, SHEET.stoneR * p.scale * 1.5 * pulse, SHEET.stoneR * p.scale * 0.62 * pulse, 0, 0, Math.PI * 2);
    c.stroke();
    c.setLineDash([]);
    c.fillStyle = 'rgba(255,214,120,0.9)';
    c.beginPath(); c.arc(p.x, p.y, 3, 0, Math.PI * 2); c.fill();
    c.restore();
  }

  // Stones far-to-near so nearer granite overlaps correctly.
  const stones = [...(view.stones || [])].sort((a, b) => b.y - a.y);
  for (const s of stones) {
    const p = proj(s.x, s.y, view);
    drawStone(c, p.x, p.y, SHEET.stoneR * p.scale, s, {
      ring: view.shotStoneId === s.id ? 'rgba(255,220,130,0.9)' : null,
    });
  }

  // Delivery: the curler lunging with the stone still in hand.
  if (view.delivery) {
    const d = view.delivery;
    const p = proj(d.x, d.y, view);
    drawStone(c, p.x + p.scale * 0.30, p.y, SHEET.stoneR * p.scale, d.stone);
    drawCurler(c, p.x - p.scale * 0.18, p.y + p.scale * 0.06, p.scale, d.stone.team, d.progress, time);
  }
  // Sweeping brush over the moving stone.
  if (view.sweepStone) {
    const s = view.sweepStone;
    const p = proj(s.x, s.y, view);
    drawBrush(c, p.x, p.y - SHEET.stoneR * p.scale * 0.4, p.scale * 0.42, s.team, time, view.spray);
  }

  drawLanterns(c, rink, view, time);
  // Pines frame the sheet; nearer trees last, in front of the lantern glow.
  for (const pine of sc.pines) drawPine(c, pine, time);

  // Falling snow.
  if (view.snow) {
    c.save();
    c.fillStyle = 'rgba(245,250,255,0.9)';
    for (const flake of view.snow) {
      c.globalAlpha = flake.alpha;
      c.beginPath();
      c.arc(flake.x, flake.y, flake.r, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }

  // Vignette to seat the scene like a photograph.
  const vig = c.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(2,6,18,0.55)');
  c.fillStyle = vig;
  c.fillRect(0, 0, W, H);
}

export { distToButton };
