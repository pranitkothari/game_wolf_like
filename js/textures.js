'use strict';
// =====================================================================
//  Procedural art. Every wall, floor, sprite and weapon is drawn with
//  canvas 2D at startup. Each texture also carries an emissive mask so
//  lights, screens and eyes glow in the dark.
// =====================================================================
const TS = 64;
function RNG(seed) { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
function mkCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function hex2rgb(h) { h = h.replace('#', ''); if (h.length === 3) h = h.split('').map(x => x + x).join(''); const n = parseInt(h, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function rgba(r, g, b, a = 1) { return `rgba(${r | 0},${g | 0},${b | 0},${a})`; }
function shade(h, amt, a = 1) { const [r, g, b] = hex2rgb(h); const f = v => Math.max(0, Math.min(255, v + amt)); return rgba(f(r), f(g), f(b), a); }

function toTex(c, ec, outline = false) {
  const w = c.width, h = c.height;
  const d = c.getContext('2d').getImageData(0, 0, w, h).data;
  const e = ec ? ec.getContext('2d').getImageData(0, 0, w, h).data : null;
  const data = new Uint32Array(w * h), em = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const a = d[i * 4 + 3];
    if (a < 110) { data[i] = 0; continue; }
    data[i] = (0xff000000 | (d[i * 4 + 2] << 16) | (d[i * 4 + 1] << 8) | d[i * 4]) >>> 0;
    em[i] = e ? e[i * 4] : 0;
  }
  if (outline) {
    const src = data.slice();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (src[i] !== 0) continue;
      if ((x > 0 && src[i - 1]) || (x < w - 1 && src[i + 1]) || (y > 0 && src[i - w]) || (y < h - 1 && src[i + w])) {
        data[i] = 0xff0a0608 >>> 0; em[i] = 0;
      }
    }
  }
  return { w, h, data, em };
}

function makeTex(seed, fn, outline = false, w = TS, h = TS) {
  const c = mkCanvas(w, h), e = mkCanvas(w, h);
  const cx = c.getContext('2d', { willReadFrequently: true }), ex = e.getContext('2d', { willReadFrequently: true });
  ex.fillStyle = '#000'; ex.fillRect(0, 0, w, h);
  fn(cx, ex, RNG(seed), w, h);
  return toTex(c, e, outline);
}

// ---------------------------------------------------------- helpers
function bevel(c, x, y, w, h, base, d = 1) {
  c.fillStyle = base; c.fillRect(x, y, w, h);
  c.fillStyle = 'rgba(255,255,255,0.16)'; c.fillRect(x, y, w, d); c.fillRect(x, y, d, h);
  c.fillStyle = 'rgba(0,0,0,0.45)'; c.fillRect(x, y + h - d, w, d); c.fillRect(x + w - d, y, d, h);
}
function rivet(c, x, y) {
  c.fillStyle = 'rgba(0,0,0,0.45)'; c.beginPath(); c.arc(x + 1.2, y + 1.2, 1.15, 0, 7); c.fill();
  const g = c.createRadialGradient(x + 0.6, y + 0.6, 0.1, x + 1, y + 1, 1.1);
  g.addColorStop(0, 'rgba(255,255,255,0.85)'); g.addColorStop(0.5, 'rgba(170,180,190,0.6)'); g.addColorStop(1, 'rgba(40,40,50,0.6)');
  c.fillStyle = g; c.beginPath(); c.arc(x + 1, y + 1, 1, 0, 7); c.fill();
}
function grain(c, w, h, amt, R) {
  w = c.canvas.width; h = c.canvas.height;
  const id = c.getImageData(0, 0, w, h), d = id.data;
  for (let i = 0; i < d.length; i += 4) { if (d[i + 3] === 0) continue; const n = (R() - 0.5) * amt; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  c.putImageData(id, 0, 0);
}
function grime(c, R, n, w = 64, h = 64) {
  for (let i = 0; i < n; i++) {
    const x = R() * w | 0, y = R() * h * 0.6 | 0, len = 8 + R() * 40;
    const g = c.createLinearGradient(0, y, 0, y + len);
    g.addColorStop(0, 'rgba(0,0,0,0.32)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(x, y, 1 + (R() * 2 | 0), len);
  }
}
function glow(c, e, x, y, r, col, inten = 1) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, col); g.addColorStop(0.45, col); g.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
  if (e) {
    const g2 = e.createRadialGradient(x, y, 0, x, y, r);
    g2.addColorStop(0, `rgba(255,255,255,${inten})`); g2.addColorStop(1, 'rgba(0,0,0,0)');
    e.fillStyle = g2; e.beginPath(); e.arc(x, y, r, 0, 7); e.fill();
  }
}
function emRect(c, e, x, y, w, h, col, inten = 1) {
  c.fillStyle = col; c.fillRect(x, y, w, h);
  if (e) { e.fillStyle = `rgba(255,255,255,${inten})`; e.fillRect(x, y, w, h); }
}
function limb(c, x1, y1, x2, y2, w, col, hi) {
  c.lineCap = 'round';
  c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
  if (hi) { c.strokeStyle = hi; c.lineWidth = Math.max(1, w * 0.3); c.beginPath(); c.moveTo(x1 - w * 0.22, y1); c.lineTo(x2 - w * 0.22, y2); c.stroke(); }
}
function both(c, e, fn) { fn(c); fn(e); }

// ============================================================ WALLS
const steelWall = (base) => (c, e, R) => {
  c.fillStyle = base; c.fillRect(0, 0, 64, 64);
  bevel(c, 0, 0, 64, 24, shade(base, 6));
  bevel(c, 0, 28, 31, 36, shade(base, -4));
  bevel(c, 33, 28, 31, 36, shade(base, 3));
  c.fillStyle = shade(base, -45); c.fillRect(0, 24, 64, 4);
  c.fillStyle = shade(base, -70); c.fillRect(0, 25, 64, 1);
  c.fillStyle = shade(base, -45); c.fillRect(31, 28, 2, 36);
  for (const [x, y] of [[3, 3], [59, 3], [3, 19], [59, 19], [3, 31], [27, 31], [36, 31], [60, 31], [3, 59], [27, 59], [36, 59], [60, 59]]) rivet(c, x, y);
  c.fillStyle = 'rgba(0,0,0,0.5)'; for (let i = 0; i < 4; i++) c.fillRect(40, 38 + i * 4, 18, 2);
  c.fillStyle = 'rgba(255,255,255,0.07)'; for (let i = 0; i < 4; i++) c.fillRect(40, 40 + i * 4, 18, 1);
  c.fillStyle = 'rgba(255,190,40,0.55)'; c.fillRect(6, 40, 14, 3); c.fillRect(6, 45, 9, 2);
  c.fillStyle = 'rgba(0,0,0,0.3)'; c.fillRect(8, 8, 20, 9);
  c.fillStyle = 'rgba(255,255,255,0.12)'; c.fillRect(9, 9, 18, 1);
  grime(c, R, 14); grain(c, 64, 64, 14, R);
};

const neonWall = (base, col) => (c, e, R) => {
  c.fillStyle = base; c.fillRect(0, 0, 64, 64);
  bevel(c, 0, 0, 22, 64, shade(base, 4)); bevel(c, 42, 0, 22, 64, shade(base, 4));
  c.fillStyle = '#04060a'; c.fillRect(22, 0, 20, 64);
  const g = c.createLinearGradient(22, 0, 42, 0);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, col); g.addColorStop(1, 'rgba(0,0,0,0)');
  c.globalAlpha = 0.55; c.fillStyle = g; c.fillRect(22, 0, 20, 64); c.globalAlpha = 1;
  e.fillStyle = 'rgba(255,255,255,0.35)'; e.fillRect(25, 0, 14, 64);
  emRect(c, e, 29, 0, 6, 64, col, 0.85);
  emRect(c, e, 30, 0, 4, 64, '#f2ffff', 1);
  for (const y of [6, 30, 54]) { c.fillStyle = shade(base, -30); c.fillRect(22, y, 20, 4); e.fillStyle = '#000'; e.fillRect(22, y, 20, 4); c.fillStyle = 'rgba(255,255,255,0.15)'; c.fillRect(22, y, 20, 1); }
  for (const [x, y] of [[3, 3], [17, 3], [3, 59], [17, 59], [45, 3], [59, 3], [45, 59], [59, 59]]) rivet(c, x, y);
  c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(6, 20, 10, 24); c.fillRect(48, 20, 10, 24);
  grime(c, R, 8); grain(c, 64, 64, 10, R);
};

const circuitWall = (c, e, R) => {
  c.fillStyle = '#0b2424'; c.fillRect(0, 0, 64, 64);
  c.strokeStyle = '#1d5a4a'; c.lineWidth = 1;
  for (let i = 0; i < 26; i++) {
    let x = (R() * 16 | 0) * 4 + 0.5, y = (R() * 16 | 0) * 4 + 0.5;
    c.beginPath(); c.moveTo(x, y);
    for (let k = 0; k < 4; k++) { if (R() < 0.5) x += (R() < 0.5 ? -1 : 1) * (4 + (R() * 3 | 0) * 4); else y += (R() < 0.5 ? -1 : 1) * (4 + (R() * 3 | 0) * 4); c.lineTo(x, y); }
    c.strokeStyle = R() < 0.3 ? '#c9a23a' : '#2f8a6a'; c.stroke();
    c.fillStyle = '#d8b450'; c.fillRect(x - 1, y - 1, 2, 2);
  }
  for (let i = 0; i < 5; i++) {
    const x = 4 + R() * 44 | 0, y = 4 + R() * 44 | 0, w = 8 + R() * 10 | 0, h = 6 + R() * 8 | 0;
    c.fillStyle = '#0a0c0e'; c.fillRect(x, y, w, h);
    c.fillStyle = '#9a9a9a'; for (let k = 1; k < w; k += 2) { c.fillRect(x + k, y - 1, 1, 1); c.fillRect(x + k, y + h, 1, 1); }
    c.fillStyle = 'rgba(255,255,255,0.12)'; c.fillRect(x, y, w, 1);
  }
  for (let i = 0; i < 9; i++) { const cols = ['#4dff9a', '#ff4d6a', '#4dc8ff', '#ffd24d']; emRect(c, e, R() * 62 | 0, R() * 62 | 0, 2, 2, cols[R() * 4 | 0], 1); }
  bevel(c, 0, 0, 64, 64, 'rgba(0,0,0,0)', 2);
  grain(c, 64, 64, 10, R);
};

const pipesWall = (c, e, R) => {
  c.fillStyle = '#6a737c'; c.fillRect(0, 0, 64, 64);
  c.fillStyle = '#4e565e'; for (let x = 0; x < 64; x += 16) c.fillRect(x, 0, 1, 64);
  const pipe = (y, r, col) => {
    const g = c.createLinearGradient(0, y - r, 0, y + r);
    g.addColorStop(0, shade(col, -60)); g.addColorStop(0.35, shade(col, 50)); g.addColorStop(0.6, col); g.addColorStop(1, shade(col, -80));
    c.fillStyle = g; c.fillRect(0, y - r, 64, r * 2);
    for (const fx of [10, 42]) { const g2 = c.createLinearGradient(0, y - r - 2, 0, y + r + 2); g2.addColorStop(0, '#333'); g2.addColorStop(0.4, '#999'); g2.addColorStop(1, '#222'); c.fillStyle = g2; c.fillRect(fx, y - r - 2, 4, r * 2 + 4); }
  };
  pipe(12, 6, '#7a6a4a'); pipe(32, 8, '#5a6a78'); pipe(51, 5, '#7a4a3a');
  c.strokeStyle = '#a02020'; c.lineWidth = 2; c.beginPath(); c.arc(28, 32, 6, 0, 7); c.stroke();
  c.beginPath(); c.moveTo(22, 32); c.lineTo(34, 32); c.moveTo(28, 26); c.lineTo(28, 38); c.stroke();
  for (let i = 0; i < 5; i++) { const x = R() * 64 | 0; const g = c.createLinearGradient(0, 40, 0, 64); g.addColorStop(0, 'rgba(90,60,20,0.5)'); g.addColorStop(1, 'rgba(90,60,20,0)'); c.fillStyle = g; c.fillRect(x, 40, 2, 24); }
  emRect(c, e, 54, 22, 3, 3, '#3dff6a', 1);
  grain(c, 64, 64, 12, R);
};

const windowWall = (c, e, R) => {
  c.fillStyle = '#3a4250'; c.fillRect(0, 0, 64, 64);
  bevel(c, 0, 0, 64, 64, '#3a4250', 2);
  c.fillStyle = '#000005'; c.fillRect(7, 8, 50, 44);
  for (let i = 0; i < 40; i++) { const b = 120 + R() * 135; emRect(c, e, 7 + R() * 50 | 0, 8 + R() * 44 | 0, 1, 1, rgba(b, b, b + 20), b / 255); }
  const pg = c.createRadialGradient(62, 70, 10, 62, 70, 34);
  pg.addColorStop(0, '#1d4f8a'); pg.addColorStop(0.75, '#2e7ac0'); pg.addColorStop(0.85, '#8fd0ff'); pg.addColorStop(1, 'rgba(0,0,0,0)');
  c.save(); c.beginPath(); c.rect(7, 8, 50, 44); c.clip(); c.fillStyle = pg; c.fillRect(7, 8, 50, 44); c.restore();
  e.save(); e.beginPath(); e.rect(7, 8, 50, 44); e.clip();
  const eg = e.createRadialGradient(62, 70, 20, 62, 70, 34); eg.addColorStop(0, 'rgba(255,255,255,0.45)'); eg.addColorStop(0.85, 'rgba(255,255,255,0.7)'); eg.addColorStop(1, 'rgba(0,0,0,0)');
  e.fillStyle = eg; e.fillRect(7, 8, 50, 44); e.restore();
  c.strokeStyle = 'rgba(200,230,255,0.18)'; c.lineWidth = 3; c.beginPath(); c.moveTo(12, 48); c.lineTo(40, 10); c.stroke();
  c.lineWidth = 1; c.beginPath(); c.moveTo(20, 50); c.lineTo(48, 12); c.stroke();
  c.fillStyle = '#2a303a'; c.fillRect(31, 8, 2, 44);
  c.fillStyle = '#252a33'; c.fillRect(0, 54, 64, 10); for (let x = 4; x < 64; x += 8) rivet(c, x, 58);
  grain(c, 64, 64, 6, R);
};

const warnWall = (base) => (c, e, R) => {
  c.fillStyle = base; c.fillRect(0, 0, 64, 64);
  bevel(c, 0, 0, 64, 42, shade(base, 0));
  c.save(); c.beginPath(); c.rect(0, 44, 64, 16); c.clip();
  c.fillStyle = '#e8b81a'; c.fillRect(0, 44, 64, 16);
  c.fillStyle = '#141414'; for (let x = -16; x < 80; x += 12) { c.beginPath(); c.moveTo(x, 60); c.lineTo(x + 6, 60); c.lineTo(x + 22, 44); c.lineTo(x + 16, 44); c.fill(); }
  c.restore();
  c.fillStyle = '#111'; c.fillRect(0, 42, 64, 2); c.fillRect(0, 60, 64, 4);
  c.fillStyle = '#2a0a0a'; c.fillRect(24, 6, 16, 12);
  glow(c, e, 32, 12, 9, 'rgba(255,40,30,0.9)', 0.9);
  emRect(c, e, 28, 9, 8, 6, '#ff6a50', 1);
  c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(6, 24, 52, 10);
  c.fillStyle = 'rgba(255,255,255,0.75)'; for (let i = 0; i < 7; i++) c.fillRect(9 + i * 7, 27, 4, 4);
  grime(c, R, 10); grain(c, 64, 64, 12, R);
};

const serverWall = (c, e, R) => {
  c.fillStyle = '#0e1013'; c.fillRect(0, 0, 64, 64);
  c.fillStyle = '#2a2e35'; c.fillRect(0, 0, 4, 64); c.fillRect(60, 0, 4, 64);
  for (let y = 2; y < 62; y += 6) {
    bevel(c, 5, y, 54, 5, '#1b1f25');
    c.fillStyle = '#07080a'; for (let x = 8; x < 36; x += 2) c.fillRect(x, y + 1, 1, 3);
    const n = 2 + R() * 4 | 0;
    for (let k = 0; k < n; k++) {
      const cols = ['#33ff77', '#33ff77', '#3fb8ff', '#ffb23f', '#ff3f3f'];
      emRect(c, e, 40 + k * 4, y + 2, 2, 1, cols[R() * cols.length | 0], 1);
    }
  }
  for (let y = 4; y < 64; y += 8) { rivet(c, 1, y); rivet(c, 61, y); }
  grain(c, 64, 64, 8, R);
};

const labWall = (c, e, R) => {
  c.fillStyle = '#b9c2c4'; c.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 16) for (let x = 0; x < 64; x += 16) {
    const v = R() * 16 - 8; c.fillStyle = shade('#c8d0d2', v); c.fillRect(x + 1, y + 1, 14, 14);
    c.fillStyle = 'rgba(255,255,255,0.35)'; c.fillRect(x + 1, y + 1, 14, 1);
  }
  c.fillStyle = '#8a9496'; for (let i = 0; i < 64; i += 16) { c.fillRect(i, 0, 1, 64); c.fillRect(0, i, 64, 1); }
  c.fillStyle = '#2a7a5a'; c.fillRect(0, 36, 64, 4);
  c.fillStyle = '#e8c21a'; c.beginPath(); c.moveTo(32, 6); c.lineTo(46, 30); c.lineTo(18, 30); c.closePath(); c.fill();
  c.strokeStyle = '#111'; c.lineWidth = 1.5; c.stroke();
  c.fillStyle = '#111'; c.beginPath(); c.arc(32, 22, 3.5, 0, 7); c.fill();
  c.fillStyle = '#e8c21a'; c.beginPath(); c.arc(32, 22, 1.5, 0, 7); c.fill();
  c.fillStyle = '#111'; c.beginPath(); c.arc(28, 25, 2, 0, 7); c.arc(36, 25, 2, 0, 7); c.arc(32, 17, 2, 0, 7); c.fill();
  for (let i = 0; i < 6; i++) { const x = R() * 64 | 0, y = 40 + R() * 20 | 0; c.fillStyle = 'rgba(60,90,40,0.35)'; c.beginPath(); c.arc(x, y, 2 + R() * 4, 0, 7); c.fill(); }
  grime(c, R, 8); grain(c, 64, 64, 8, R);
};

const infestedWall = (base) => (c, e, R) => {
  steelWall(base)(c, e, R);
  for (let i = 0; i < 18; i++) {
    const x = R() * 64, y = 20 + R() * 50, r = 3 + R() * 8;
    const g = c.createRadialGradient(x - r * 0.3, y - r * 0.3, 0, x, y, r);
    g.addColorStop(0, '#5c8a2a'); g.addColorStop(0.7, '#2f4f18'); g.addColorStop(1, 'rgba(20,40,10,0)');
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
  }
  c.strokeStyle = 'rgba(40,70,20,0.8)'; c.lineWidth = 1.5;
  for (let i = 0; i < 6; i++) { c.beginPath(); let x = R() * 64, y = 64; c.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (R() - 0.5) * 10; y -= 6 + R() * 6; c.lineTo(x, y); } c.stroke(); }
  for (let i = 0; i < 7; i++) glow(c, e, R() * 64, 26 + R() * 36, 2 + R() * 2.5, 'rgba(170,255,80,0.95)', 0.9);
};

const terminalWall = (c, e, R) => {
  c.fillStyle = '#8a94a4'; c.fillRect(0, 0, 64, 64);
  bevel(c, 0, 0, 64, 64, '#8a94a4', 2);
  c.fillStyle = '#15191e'; c.fillRect(5, 5, 54, 38);
  c.fillStyle = '#041a0c'; c.fillRect(8, 8, 48, 32);
  e.fillStyle = 'rgba(255,255,255,0.3)'; e.fillRect(8, 8, 48, 32);
  for (let y = 11; y < 36; y += 4) { const w = 8 + R() * 36 | 0; emRect(c, e, 11, y, w, 2, '#4dff88', 1); }
  emRect(c, e, 11, 36, 4, 2, '#b8ffcc', 1);
  c.fillStyle = 'rgba(0,0,0,0.25)'; for (let y = 8; y < 40; y += 2) c.fillRect(8, y, 48, 1);
  c.fillStyle = '#262b33'; c.fillRect(4, 46, 56, 14);
  for (let y = 48; y < 58; y += 4) for (let x = 7; x < 57; x += 5) { c.fillStyle = '#48505c'; c.fillRect(x, y, 4, 3); c.fillStyle = 'rgba(255,255,255,0.2)'; c.fillRect(x, y, 4, 1); }
  emRect(c, e, 55, 47, 2, 2, '#ff4d4d', 1);
  grain(c, 64, 64, 6, R);
};

const exitWall = (c, e, R) => {
  c.fillStyle = '#7a828e'; c.fillRect(0, 0, 64, 64);
  c.save(); c.beginPath(); c.rect(0, 0, 64, 64); c.clip();
  c.fillStyle = '#e8b81a'; c.fillRect(0, 0, 64, 6); c.fillRect(0, 58, 64, 6);
  c.fillStyle = '#111'; for (let x = -8; x < 72; x += 8) { c.beginPath(); c.moveTo(x, 6); c.lineTo(x + 4, 6); c.lineTo(x + 10, 0); c.lineTo(x + 6, 0); c.fill(); c.beginPath(); c.moveTo(x, 64); c.lineTo(x + 4, 64); c.lineTo(x + 10, 58); c.lineTo(x + 6, 58); c.fill(); }
  c.restore();
  bevel(c, 6, 8, 25, 48, '#5c6470'); bevel(c, 33, 8, 25, 48, '#5c6470');
  c.fillStyle = '#111'; c.fillRect(31, 8, 2, 48);
  for (let x of [10, 37]) { c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(x, 14, 17, 2); c.fillRect(x, 48, 17, 2); }
  c.fillStyle = '#06140a'; c.fillRect(22, 20, 20, 20);
  c.fillStyle = '#3dff7a';
  c.beginPath(); c.moveTo(32, 22); c.lineTo(40, 31); c.lineTo(35, 31); c.lineTo(35, 38); c.lineTo(29, 38); c.lineTo(29, 31); c.lineTo(24, 31); c.closePath(); c.fill();
  e.fillStyle = '#fff'; e.beginPath(); e.moveTo(32, 22); e.lineTo(40, 31); e.lineTo(35, 31); e.lineTo(35, 38); e.lineTo(29, 38); e.lineTo(29, 31); e.lineTo(24, 31); e.closePath(); e.fill();
  glow(c, e, 32, 30, 14, 'rgba(60,255,120,0.25)', 0.35);
  grain(c, 64, 64, 8, R);
};

const doorTex = (stripe) => (c, e, R) => {
  const g = c.createLinearGradient(0, 0, 64, 0);
  g.addColorStop(0, '#4e5560'); g.addColorStop(0.5, '#6c7480'); g.addColorStop(1, '#4a515b');
  c.fillStyle = g; c.fillRect(0, 0, 64, 64);
  c.fillStyle = '#e8b81a'; c.fillRect(0, 0, 6, 64); c.fillRect(58, 0, 6, 64);
  c.fillStyle = '#111'; for (let y = -6; y < 70; y += 8) { c.fillRect(0, y, 6, 3); c.fillRect(58, y + 4, 6, 3); }
  bevel(c, 10, 6, 44, 22, '#5d6570'); bevel(c, 10, 36, 44, 22, '#5a626d');
  c.fillStyle = '#0a1018'; c.fillRect(22, 10, 20, 12);
  c.fillStyle = 'rgba(120,180,255,0.25)'; c.fillRect(23, 11, 6, 10);
  emRect(c, e, 8, 30, 48, 4, stripe, 1);
  glow(c, e, 32, 32, 10, stripe.replace(')', ',0.35)').replace('rgb', 'rgba'), 0.4);
  for (const [x, y] of [[12, 40], [50, 40], [12, 54], [50, 54], [12, 8], [50, 8]]) rivet(c, x, y);
  c.fillStyle = 'rgba(0,0,0,0.4)'; for (let i = 0; i < 3; i++) c.fillRect(18, 42 + i * 5, 28, 2);
  grime(c, R, 6); grain(c, 64, 64, 10, R);
};

const jambWall = (c, e, R) => {
  c.fillStyle = '#8a92a0'; c.fillRect(0, 0, 64, 64);
  bevel(c, 0, 0, 64, 64, '#8a92a0', 2);
  c.save(); c.beginPath(); c.rect(20, 0, 24, 64); c.clip();
  c.fillStyle = '#e8b81a'; c.fillRect(20, 0, 24, 64);
  c.fillStyle = '#111'; for (let y = -24; y < 90; y += 12) { c.beginPath(); c.moveTo(20, y); c.lineTo(44, y + 24); c.lineTo(44, y + 30); c.lineTo(20, y + 6); c.fill(); }
  c.restore();
  c.fillStyle = '#20242a'; c.fillRect(18, 0, 2, 64); c.fillRect(44, 0, 2, 64);
  grain(c, 64, 64, 10, R);
};

const coreWall = (c, e, R) => {
  c.fillStyle = '#4a3460'; c.fillRect(0, 0, 64, 64);
  c.strokeStyle = '#7a5a98'; c.lineWidth = 1;
  const hx = (x, y, r) => { c.beginPath(); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } c.closePath(); };
  for (let y = 0; y < 72; y += 14) for (let x = 0; x < 72; x += 24) {
    for (const ox of [0, 12]) { hx(x + ox, y + (ox ? 7 : 0), 7); c.fillStyle = shade('#6a4a86', R() * 14 - 7); c.fill(); c.stroke(); }
  }
  c.strokeStyle = '#ff2a4a'; c.lineWidth = 1.5; e.strokeStyle = '#fff'; e.lineWidth = 2;
  for (let i = 0; i < 4; i++) {
    let x = R() * 64, y = 0; c.beginPath(); e.beginPath(); c.moveTo(x, y); e.moveTo(x, y);
    while (y < 64) { x += (R() - 0.5) * 12; y += 4 + R() * 8; c.lineTo(x, y); e.lineTo(x, y); }
    c.stroke(); e.stroke();
  }
  glow(c, e, 32, 32, 6, 'rgba(255,60,90,0.9)', 1);
  grain(c, 64, 64, 8, R);
};

// ============================================================ FLATS
const floorGrate = (c, e, R) => {
  c.fillStyle = '#6a7480'; c.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 8) for (let x = 0; x < 64; x += 8) {
    c.fillStyle = '#3c444e'; c.fillRect(x + 2, y + 2, 5, 5);
    c.fillStyle = 'rgba(255,255,255,0.08)'; c.fillRect(x + 1, y + 1, 6, 1);
  }
  c.fillStyle = '#4a525c'; c.fillRect(0, 0, 64, 1); c.fillRect(0, 0, 1, 64);
  c.fillStyle = '#8a94a2'; c.fillRect(0, 31, 64, 2); c.fillRect(31, 0, 2, 64);
  grain(c, 64, 64, 12, R);
};
const floorTile = (base) => (c, e, R) => {
  c.fillStyle = base; c.fillRect(0, 0, 64, 64);
  bevel(c, 0, 0, 32, 32, shade(base, 4)); bevel(c, 32, 32, 32, 32, shade(base, 4));
  bevel(c, 32, 0, 32, 32, shade(base, -6)); bevel(c, 0, 32, 32, 32, shade(base, -6));
  for (const [x, y] of [[3, 3], [27, 3], [3, 27], [27, 27], [35, 35], [59, 35], [35, 59], [59, 59]]) rivet(c, x, y);
  c.fillStyle = 'rgba(232,184,26,0.35)'; c.fillRect(40, 10, 16, 2);
  grime(c, R, 6); grain(c, 64, 64, 12, R);
};
const floorOrganic = (c, e, R) => {
  floorGrate(c, e, R);
  for (let i = 0; i < 14; i++) {
    const x = R() * 64, y = R() * 64, r = 3 + R() * 9;
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(60,100,30,0.85)'); g.addColorStop(1, 'rgba(30,60,15,0)');
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
  }
  for (let i = 0; i < 4; i++) glow(c, e, R() * 64, R() * 64, 1.5, 'rgba(150,255,80,0.9)', 0.8);
};
const floorHex = (c, e, R) => {
  c.fillStyle = '#3a2c48'; c.fillRect(0, 0, 64, 64);
  const hx = (x, y, r) => { c.beginPath(); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + Math.PI / 6; c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } c.closePath(); };
  for (let y = 0; y <= 64; y += 16) for (let x = 0; x <= 64; x += 18.5) {
    const ox = (y / 16) % 2 ? 9.25 : 0;
    hx(x + ox, y, 9); c.fillStyle = shade('#6a5684', R() * 10 - 5); c.fill();
    c.strokeStyle = '#2a2036'; c.lineWidth = 1.5; c.stroke();
  }
  c.strokeStyle = 'rgba(255,40,80,0.6)'; c.lineWidth = 1; c.beginPath(); c.moveTo(0, 32); c.lineTo(64, 32); c.stroke();
  e.fillStyle = 'rgba(255,255,255,0.6)'; e.fillRect(0, 31, 64, 2);
  grain(c, 64, 64, 8, R);
};
const ceilPanel = (base) => (c, e, R) => {
  c.fillStyle = base; c.fillRect(0, 0, 64, 64);
  bevel(c, 0, 0, 64, 64, base, 2);
  c.fillStyle = shade(base, -25); c.fillRect(0, 31, 64, 2); c.fillRect(31, 0, 2, 64);
  c.fillStyle = '#15181d'; c.fillRect(20, 20, 24, 24);
  emRect(c, e, 22, 22, 20, 20, '#e8f2ff', 0.95);
  c.fillStyle = 'rgba(140,170,210,0.4)'; for (let i = 24; i < 42; i += 4) c.fillRect(22, i, 20, 1);
  for (const [x, y] of [[4, 4], [58, 4], [4, 58], [58, 58]]) rivet(c, x, y);
  grain(c, 64, 64, 8, R);
};
const ceilDark = (c, e, R) => {
  c.fillStyle = '#6a7078'; c.fillRect(0, 0, 64, 64);
  for (const y of [10, 30, 50]) { const g = c.createLinearGradient(0, y - 4, 0, y + 4); g.addColorStop(0, '#3a3e44'); g.addColorStop(0.4, '#b0b6c0'); g.addColorStop(1, '#30343a'); c.fillStyle = g; c.fillRect(0, y - 4, 64, 8); }
  c.fillStyle = '#4a4e56'; c.fillRect(0, 0, 3, 64);
  emRect(c, e, 40, 18, 3, 3, '#ff4d4d', 1);
  emRect(c, e, 6, 39, 18, 2, '#9ad0ff', 0.7);
  grain(c, 64, 64, 8, R);
};

// ========================================================== SPRITES
function lying(c, e, top, skin, extra) {
  c.fillStyle = top; c.beginPath(); c.ellipse(32, 57, 15, 4.5, 0, 0, 7); c.fill();
  c.fillStyle = shade(top.length === 7 ? top : '#777777', -40); c.fillRect(17, 57, 30, 2);
  c.fillStyle = skin; c.beginPath(); c.ellipse(49, 56, 5, 4, 0, 0, 7); c.fill();
  limb(c, 20, 58, 10, 61, 4, top); limb(c, 38, 55, 44, 50, 3, skin);
  if (extra) extra();
}
function pool(c, col, r = 14) { c.fillStyle = col; c.beginPath(); c.ellipse(32, 61, r, 3, 0, 0, 7); c.fill(); }

// --- drone (0,1 idle, 2 attack, 3 pain, 4-6 death)
function drawDrone(c, e, R, f) {
  if (f >= 4) {
    if (f === 4) {
      c.save(); e.save(); c.translate(32, 40); e.translate(32, 40); c.rotate(0.7); e.rotate(0.7);
      droneBody(c, e, 0, '#552222', 3, 2); c.restore(); e.restore();
      for (let i = 0; i < 8; i++) { const a = R() * 6.28, r = 10 + R() * 12; emRect(c, e, 32 + Math.cos(a) * r, 40 + Math.sin(a) * r, 2, 2, '#ffd36a', 1); }
      glow(c, e, 40, 36, 10, 'rgba(255,160,40,0.7)', 0.8);
    } else {
      const y = f === 5 ? 54 : 58;
      c.fillStyle = '#3a4250'; c.beginPath(); c.ellipse(26, y, 9, 5, 0.3, 0, 7); c.fill();
      c.fillStyle = '#56606e'; c.beginPath(); c.ellipse(40, y + 1, 8, 4, -0.4, 0, 7); c.fill();
      c.fillStyle = '#1d2430'; c.fillRect(18, y + 3, 6, 3); c.fillRect(44, y + 2, 6, 3);
      if (f === 5) { glow(c, e, 33, y - 2, 4, 'rgba(255,140,40,0.8)', 0.8); c.fillStyle = 'rgba(90,90,90,0.5)'; c.beginPath(); c.arc(33, y - 10, 6, 0, 7); c.fill(); }
      else { c.fillStyle = '#220a0a'; c.beginPath(); c.arc(33, y, 2, 0, 7); c.fill(); }
    }
    return;
  }
  c.save(); e.save(); c.translate(32, 30); e.translate(32, 30);
  if (f === 3) { c.rotate(-0.25); e.rotate(-0.25); }
  droneBody(c, e, f === 1 ? 2 : 0, f === 2 ? '#ff3030' : f === 3 ? '#ffffff' : '#ff2a2a', f === 2 ? 7 : 5, f);
  c.restore(); e.restore();
  if (f === 2) glow(c, e, 32, 30, 14, 'rgba(255,80,60,0.55)', 0.7);
  if (f === 3) for (let i = 0; i < 6; i++) emRect(c, e, 18 + R() * 28, 18 + R() * 24, 2, 1, '#fff6b0', 1);
}
function droneBody(c, e, fin, eyeCol, eyeR, f) {
  c.fillStyle = '#2c333e';
  c.beginPath(); c.moveTo(-13, -4); c.lineTo(-27, -11 - fin); c.lineTo(-28, 7 + fin); c.lineTo(-13, 6); c.fill();
  c.beginPath(); c.moveTo(13, -4); c.lineTo(27, -11 - fin); c.lineTo(28, 7 + fin); c.lineTo(13, 6); c.fill();
  c.fillStyle = '#4a5464'; c.fillRect(-27, -3, 13, 2); c.fillRect(14, -3, 13, 2);
  emRect(c, e, -27, 2, 3, 2, '#4dc8ff', 1); emRect(c, e, 24, 2, 3, 2, '#4dc8ff', 1);
  const g = c.createRadialGradient(-6, -7, 2, 0, 0, 16);
  g.addColorStop(0, '#d8e2ee'); g.addColorStop(0.45, '#7a889a'); g.addColorStop(1, '#1a212c');
  c.fillStyle = g; c.beginPath(); c.arc(0, 0, 15, 0, 7); c.fill();
  c.fillStyle = '#20262f'; c.fillRect(-15, -1, 30, 3);
  c.fillStyle = '#ffcc33'; c.fillRect(-12, -1, 3, 3); c.fillRect(9, -1, 3, 3);
  c.fillStyle = '#07090c'; c.beginPath(); c.arc(0, 1, 8.5, 0, 7); c.fill();
  c.strokeStyle = '#8a96a6'; c.lineWidth = 1; c.beginPath(); c.arc(0, 1, 8.5, 0, 7); c.stroke();
  glow(c, e, 0, 1, eyeR + 2, eyeCol, 1);
  emRect(c, e, -1.5, -1, 3, 3, '#ffffff', 1);
  c.strokeStyle = '#7a8696'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(3, -14); c.lineTo(7, -22); c.stroke();
  emRect(c, e, 6, -24, 3, 3, f % 2 ? '#ff4040' : '#60ff80', 1);
  glow(c, e, 0, 18, 6, 'rgba(90,200,255,0.9)', 0.9);
}

// --- mutant (0,1 walk, 2 attack, 3 pain, 4-6 death)
function claws(c, x, y, dir, up) {
  c.strokeStyle = '#ece4c4'; c.lineWidth = 1;
  for (let i = -1; i <= 1; i++) { c.beginPath(); c.moveTo(x + i * 1.6, y); c.lineTo(x + i * 2.2 + dir * 2, y + (up ? -6 : 6)); c.stroke(); }
}
function mutantFig(c, e, f, R) {
  const step = f === 0 ? -1 : f === 1 ? 1 : 0, atk = f === 2;
  limb(c, 28, 39, 26 + step * 4, 59, 7, '#8f4716', '#c66b28');
  limb(c, 36, 39, 38 - step * 4, 59, 7, '#8f4716', '#c66b28');
  c.fillStyle = '#25201c'; c.fillRect(21 + step * 4, 57, 9, 6); c.fillRect(34 - step * 4, 57, 9, 6);
  const g = c.createLinearGradient(21, 0, 43, 0);
  g.addColorStop(0, '#7a3a12'); g.addColorStop(0.5, '#e57c2c'); g.addColorStop(1, '#6e3410');
  c.fillStyle = g; c.beginPath(); c.moveTo(20, 22); c.lineTo(44, 22); c.lineTo(41, 41); c.lineTo(23, 41); c.closePath(); c.fill();
  c.fillStyle = '#d8d8d8'; c.fillRect(25, 25, 6, 3);
  c.fillStyle = '#3a2a1c'; c.fillRect(23, 37, 18, 3);
  c.fillStyle = '#5b8a3a'; c.beginPath(); c.ellipse(37, 31, 3.5, 4.5, 0.3, 0, 7); c.fill();
  c.beginPath(); c.ellipse(27, 33, 2.2, 2.6, 0, 0, 7); c.fill();
  glow(c, e, 41, 22, 4.5, 'rgba(160,255,90,0.95)', 0.9);
  glow(c, e, 26, 34, 2.6, 'rgba(160,255,90,0.95)', 0.8);
  const skin = '#6a9845', hi = '#a2cf72';
  if (atk) { limb(c, 21, 24, 12, 11, 5, skin, hi); limb(c, 43, 24, 52, 11, 5, skin, hi); claws(c, 12, 11, -1, true); claws(c, 52, 11, 1, true); }
  else { limb(c, 21, 24, 16, 36 - step * 2, 5, skin, hi); limb(c, 43, 24, 48, 36 + step * 2, 5, skin, hi); claws(c, 16, 36 - step * 2, -1); claws(c, 48, 36 + step * 2, 1); }
  c.fillStyle = '#4a7031'; c.fillRect(29, 18, 6, 5);
  const hg = c.createRadialGradient(30, 10, 1, 32, 13, 9);
  hg.addColorStop(0, '#acd77e'); hg.addColorStop(1, '#3a5a24');
  c.fillStyle = hg; c.beginPath(); c.ellipse(32, 13, 7, 8, 0, 0, 7); c.fill();
  c.fillStyle = '#7da850'; c.beginPath(); c.arc(27, 7, 2.5, 0, 7); c.fill();
  glow(c, e, 27, 7, 1.5, 'rgba(170,255,90,0.9)', 0.7);
  c.fillStyle = 'rgba(0,0,0,0.4)'; c.fillRect(26, 9, 12, 2);
  glow(c, e, 29.5, 12, 2.6, '#fff36b', 1); glow(c, e, 34.5, 12, 2.6, '#fff36b', 1);
  c.fillStyle = '#1a0d08'; c.beginPath(); c.ellipse(32, 17.5, atk ? 3.6 : 2.6, atk ? 2.8 : 1.4, 0, 0, 7); c.fill();
  c.fillStyle = '#ece4c4'; for (let i = -2; i <= 2; i++) c.fillRect(32 + i * 1.3 - 0.5, 16.3, 1, 1.2);
}
function drawMutant(c, e, R, f) {
  if (f <= 3) {
    c.save(); e.save();
    if (f === 3) { both(c, e, x => { x.translate(32, 64); x.rotate(-0.15); x.translate(-32, -64); }); }
    mutantFig(c, e, f, R);
    c.restore(); e.restore();
    if (f === 3) for (let i = 0; i < 9; i++) { c.fillStyle = '#7fd04a'; c.beginPath(); c.arc(26 + R() * 14, 20 + R() * 14, 1 + R() * 1.6, 0, 7); c.fill(); }
    return;
  }
  if (f === 4) {
    c.save(); e.save(); both(c, e, x => { x.translate(32, 64); x.rotate(0.6); x.translate(-32, -58); });
    mutantFig(c, e, 3, R); c.restore(); e.restore();
    return;
  }
  if (f === 6) pool(c, '#3e7a24', 16);
  lying(c, e, '#c46a26', '#6a9845', () => {
    glow(c, e, 30, 54, 2.5, 'rgba(160,255,90,0.9)', 0.6);
    if (f === 5) for (let i = 0; i < 6; i++) { c.fillStyle = '#7fd04a'; c.fillRect(20 + R() * 26, 50 + R() * 6, 2, 2); }
  });
}

// --- sentry (0,1 walk, 2 aim, 3 fire, 4 pain, 5-7 death)
function sentryFig(c, e, f) {
  const step = f === 0 ? -1 : f === 1 ? 1 : 0;
  const metal = '#c6ced8', mhi = '#eef3f8', joint = '#2a2f37';
  limb(c, 28, 38, 26 + step * 3, 50, 7, metal, mhi); limb(c, 26 + step * 3, 50, 26 + step * 3, 60, 6, metal, mhi);
  limb(c, 36, 38, 38 - step * 3, 50, 7, metal, mhi); limb(c, 38 - step * 3, 50, 38 - step * 3, 60, 6, metal, mhi);
  c.fillStyle = joint; c.beginPath(); c.arc(26 + step * 3, 50, 2.5, 0, 7); c.arc(38 - step * 3, 50, 2.5, 0, 7); c.fill();
  c.fillStyle = '#1c2026'; c.fillRect(21 + step * 3, 58, 10, 5); c.fillRect(33 - step * 3, 58, 10, 5);
  c.fillStyle = joint; c.fillRect(24, 34, 16, 6);
  const g = c.createLinearGradient(20, 0, 44, 0);
  g.addColorStop(0, '#8a939e'); g.addColorStop(0.45, '#f2f6fa'); g.addColorStop(1, '#7a838e');
  c.fillStyle = g; c.beginPath(); c.moveTo(19, 19); c.lineTo(45, 19); c.lineTo(42, 35); c.lineTo(22, 35); c.closePath(); c.fill();
  c.fillStyle = '#3a414c'; c.fillRect(31, 19, 2, 16);
  emRect(c, e, 26, 25, 12, 2, '#4dc8ff', 1);
  c.fillStyle = '#d23a3a'; c.fillRect(22, 21, 4, 3);
  const pg = c.createRadialGradient(17, 21, 1, 18, 22, 6); pg.addColorStop(0, '#fff'); pg.addColorStop(1, '#8a939e');
  c.fillStyle = pg; c.beginPath(); c.arc(18, 22, 5, 0, 7); c.arc(46, 22, 5, 0, 7); c.fill();
  c.fillStyle = joint; c.fillRect(30, 15, 4, 4);
  const hg = c.createLinearGradient(25, 0, 39, 0); hg.addColorStop(0, '#9aa3ae'); hg.addColorStop(0.5, '#f4f8fc'); hg.addColorStop(1, '#8a939e');
  c.fillStyle = hg; c.beginPath(); c.moveTo(25, 14); c.lineTo(25, 6); c.quadraticCurveTo(32, 0, 39, 6); c.lineTo(39, 14); c.closePath(); c.fill();
  c.fillStyle = '#0a0c10'; c.fillRect(26, 7, 12, 4);
  emRect(c, e, 27, 8, 10, 2, '#5ff0ff', 1);
  glow(c, e, 32, 9, 6, 'rgba(90,240,255,0.35)', 0.35);
  if (f === 2 || f === 3) {
    limb(c, 18, 24, 28, 30, 4, metal, mhi); limb(c, 46, 24, 36, 30, 4, metal, mhi);
    c.fillStyle = '#2a2f37'; c.fillRect(26, 26, 12, 9);
    c.fillStyle = '#4a515c'; c.beginPath(); c.arc(32, 30, 5, 0, 7); c.fill();
    c.fillStyle = '#05060a'; c.beginPath(); c.arc(32, 30, 2.6, 0, 7); c.fill();
    if (f === 3) {
      c.fillStyle = '#fff6b0'; c.beginPath();
      for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5, r = i % 2 ? 4 : 12; c.lineTo(32 + Math.cos(a) * r, 30 + Math.sin(a) * r); }
      c.closePath(); c.fill(); e.fillStyle = '#fff'; e.beginPath(); e.arc(32, 30, 10, 0, 7); e.fill();
      glow(c, e, 32, 30, 16, 'rgba(255,220,120,0.7)', 1);
    }
  } else {
    limb(c, 18, 24, 15, 36 + step, 4, metal, mhi); limb(c, 46, 24, 44, 33, 4, metal, mhi);
    c.fillStyle = '#2a2f37'; c.save(); c.translate(36, 34); c.rotate(-0.6); c.fillRect(-4, -3, 22, 6); c.fillStyle = '#4a515c'; c.fillRect(12, -2, 8, 4); c.restore();
    emRect(c, e, 40, 30, 2, 2, '#ff4040', 1);
  }
}
function drawSentry(c, e, R, f) {
  if (f <= 4) {
    c.save(); e.save();
    if (f === 4) both(c, e, x => { x.translate(32, 64); x.rotate(0.12); x.translate(-32, -64); });
    sentryFig(c, e, f === 4 ? 0 : f);
    c.restore(); e.restore();
    if (f === 4) for (let i = 0; i < 8; i++) emRect(c, e, 22 + R() * 20, 14 + R() * 20, 2, 1, '#fff6b0', 1);
    return;
  }
  if (f === 5) {
    c.save(); e.save(); both(c, e, x => { x.translate(32, 64); x.rotate(-0.7); x.translate(-32, -58); });
    sentryFig(c, e, 0); c.restore(); e.restore();
    for (let i = 0; i < 8; i++) emRect(c, e, 14 + R() * 30, 20 + R() * 30, 2, 2, '#bff4ff', 1);
    return;
  }
  if (f === 7) pool(c, '#202428', 15);
  lying(c, e, '#c6ced8', '#e8eef4', () => {
    c.fillStyle = '#0a0c10'; c.fillRect(46, 54, 6, 2);
    if (f === 6) { glow(c, e, 30, 54, 4, 'rgba(120,230,255,0.8)', 0.8); c.fillStyle = 'rgba(80,80,80,0.5)'; c.beginPath(); c.arc(30, 46, 5, 0, 7); c.fill(); }
    else emRect(c, e, 26, 56, 8, 1, '#2a6a7a', 0.3);
  });
}

// --- boss WARDEN (0,1 idle, 2 attack, 3 pain, 4-6 death)
function drawBoss(c, e, R, f) {
  if (f >= 4) {
    if (f === 6) {
      c.fillStyle = '#1a1c22'; c.beginPath(); c.ellipse(32, 58, 26, 6, 0, 0, 7); c.fill();
      c.fillStyle = '#3a3f4a'; c.beginPath(); c.ellipse(28, 54, 14, 7, 0.2, 0, 7); c.fill();
      limb(c, 10, 60, 22, 52, 4, '#2a2e36'); limb(c, 52, 60, 44, 50, 4, '#2a2e36');
      c.fillStyle = '#300'; c.beginPath(); c.arc(30, 53, 4, 0, 7); c.fill();
      glow(c, e, 34, 50, 3, 'rgba(255,120,40,0.8)', 0.6);
      return;
    }
    bossFig(c, e, 3, R, f === 5 ? 10 : 0);
    const n = f === 4 ? 3 : 5;
    for (let i = 0; i < n; i++) {
      const x = 10 + R() * 44, y = 10 + R() * 40, r = 6 + R() * 10;
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, '#fffbe0'); g.addColorStop(0.3, '#ffcc40'); g.addColorStop(0.7, 'rgba(255,90,20,0.85)'); g.addColorStop(1, 'rgba(120,20,0,0)');
      c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
      const g2 = e.createRadialGradient(x, y, 0, x, y, r); g2.addColorStop(0, '#fff'); g2.addColorStop(1, 'rgba(0,0,0,0)'); e.fillStyle = g2; e.beginPath(); e.arc(x, y, r, 0, 7); e.fill();
    }
    return;
  }
  bossFig(c, e, f, R, 0);
}
function bossFig(c, e, f, R, sink) {
  const legs = f === 1 ? 1 : 0, dark = '#22262e', mid = '#4a515e', hi = '#8a94a4';
  c.save(); e.save(); c.translate(0, sink); e.translate(0, sink);
  for (const [sx, fx] of [[24, 4], [28, 16], [36, 48], [40, 60]]) {
    const kx = sx < 32 ? sx - 14 : sx + 14, ky = 38 - legs;
    limb(c, sx, 40, kx, ky, 5, dark, mid); limb(c, kx, ky, fx, 63, 4, dark, mid);
    c.fillStyle = hi; c.beginPath(); c.arc(kx, ky, 2.5, 0, 7); c.fill();
    emRect(c, e, kx - 1, ky - 1, 2, 2, '#ff3a3a', 0.9);
  }
  const g = c.createRadialGradient(26, 20, 3, 32, 28, 22);
  g.addColorStop(0, '#9aa4b4'); g.addColorStop(0.5, '#3e4552'); g.addColorStop(1, '#101216');
  c.fillStyle = g; c.beginPath(); c.ellipse(32, 28, 20, 17, 0, 0, 7); c.fill();
  c.strokeStyle = '#0c0d10'; c.lineWidth = 1;
  for (let a = 0.4; a < 6.2; a += 0.8) { c.beginPath(); c.moveTo(32 + Math.cos(a) * 11, 28 + Math.sin(a) * 9); c.lineTo(32 + Math.cos(a) * 19, 28 + Math.sin(a) * 16); c.stroke(); }
  c.fillStyle = '#0a0b0e'; c.beginPath(); c.arc(32, 28, 10, 0, 7); c.fill();
  c.strokeStyle = '#ff3a3a'; c.lineWidth = 1; c.beginPath(); c.arc(32, 28, 10, 0, 7); c.stroke();
  const eye = f === 3 ? '#ffffff' : f === 2 ? '#ffd040' : '#ff2030';
  glow(c, e, 32, 28, 9, eye, 1);
  emRect(c, e, 30, 26, 4, 4, '#ffffff', 1);
  glow(c, e, 32, 28, 22, f === 2 ? 'rgba(255,190,60,0.25)' : 'rgba(255,30,50,0.2)', 0.4);
  for (const side of [-1, 1]) {
    const x = 32 + side * 22;
    c.fillStyle = dark; c.fillRect(x - 5, 20, 10, 18);
    c.fillStyle = mid; c.fillRect(x - 4, 21, 8, 16);
    c.fillStyle = '#0a0b0e'; c.beginPath(); c.arc(x, 34, 3, 0, 7); c.fill();
    if (f === 2) glow(c, e, x, 34, 7, 'rgba(255,170,40,0.95)', 1);
    else emRect(c, e, x - 1, 23, 2, 2, '#ff3a3a', 1);
  }
  c.fillStyle = mid; c.fillRect(30, 6, 4, 6);
  c.strokeStyle = hi; c.lineWidth = 1; c.beginPath(); c.moveTo(26, 12); c.lineTo(22, 2); c.moveTo(38, 12); c.lineTo(42, 2); c.stroke();
  emRect(c, e, 21, 1, 2, 2, '#ff3a3a', 1); emRect(c, e, 41, 1, 2, 2, '#ff3a3a', 1);
  if (f === 3) for (let i = 0; i < 10; i++) emRect(c, e, 12 + R() * 40, 10 + R() * 30, 2, 2, '#fff6b0', 1);
  c.restore(); e.restore();
}

// --- items & decor
const ITEM_DRAW = {
  medkit(c, e) {
    const g = c.createLinearGradient(0, 46, 0, 62); g.addColorStop(0, '#f4f4f4'); g.addColorStop(1, '#a8acb0');
    c.fillStyle = g; c.fillRect(20, 46, 24, 16); c.fillStyle = '#7a7e84'; c.fillRect(20, 59, 24, 3);
    c.fillStyle = '#555'; c.fillRect(28, 43, 8, 3);
    emRect(c, e, 29, 48, 6, 10, '#ff2a2a', 0.5); emRect(c, e, 27, 50, 10, 6, '#ff2a2a', 0.5);
  },
  ammo(c, e) {
    for (const x of [22, 33]) {
      const g = c.createLinearGradient(x, 0, x + 9, 0); g.addColorStop(0, '#2a3038'); g.addColorStop(0.5, '#7a8494'); g.addColorStop(1, '#22272e');
      c.fillStyle = g; c.fillRect(x, 44, 9, 18);
      emRect(c, e, x + 1, 50, 7, 5, '#3ae0ff', 1);
      c.fillStyle = '#ccc'; c.fillRect(x + 2, 42, 5, 2);
    }
    glow(c, e, 32, 53, 10, 'rgba(60,220,255,0.3)', 0.3);
  },
  ammoSmall(c, e) {
    const g = c.createLinearGradient(28, 0, 37, 0); g.addColorStop(0, '#2a3038'); g.addColorStop(0.5, '#7a8494'); g.addColorStop(1, '#22272e');
    c.fillStyle = g; c.fillRect(28, 48, 9, 14); emRect(c, e, 29, 53, 7, 4, '#3ae0ff', 1);
  },
  keyRed(c, e) { keycard(c, e, '#ff3040', 'rgba(255,50,70,0.35)'); },
  keyBlue(c, e) { keycard(c, e, '#3a8cff', 'rgba(60,140,255,0.35)'); },
  rifle(c, e) {
    c.save(); c.translate(32, 54); c.rotate(-0.15);
    c.fillStyle = '#2a2f38'; c.fillRect(-22, -4, 40, 8);
    c.fillStyle = '#4a5260'; c.fillRect(-16, -6, 20, 3); c.fillRect(-26, -2, 8, 7);
    c.fillStyle = '#1a1d22'; c.fillRect(16, -2, 10, 4);
    c.restore();
    for (let i = 0; i < 4; i++) emRect(c, e, 22 + i * 5, 50 - i * 0.7, 3, 4, '#5affb0', 1);
    glow(c, e, 30, 52, 14, 'rgba(90,255,170,0.3)', 0.4);
  },
  crystal(c, e) {
    c.fillStyle = '#b05aff'; c.beginPath(); c.moveTo(32, 36); c.lineTo(40, 50); c.lineTo(32, 62); c.lineTo(24, 50); c.closePath(); c.fill();
    e.fillStyle = 'rgba(255,255,255,0.8)'; e.beginPath(); e.moveTo(32, 36); e.lineTo(40, 50); e.lineTo(32, 62); e.lineTo(24, 50); e.closePath(); e.fill();
    c.fillStyle = '#e8c8ff'; c.beginPath(); c.moveTo(32, 36); c.lineTo(35, 50); c.lineTo(32, 62); c.lineTo(28, 50); c.closePath(); c.fill();
    glow(c, e, 32, 49, 14, 'rgba(190,110,255,0.35)', 0.4);
    emRect(c, e, 30, 42, 2, 2, '#ffffff', 1);
  },
  overcharge(c, e) {
    glow(c, e, 32, 46, 16, 'rgba(255,210,60,0.5)', 0.6);
    const g = c.createRadialGradient(29, 42, 1, 32, 46, 10); g.addColorStop(0, '#fffbe0'); g.addColorStop(0.5, '#ffd040'); g.addColorStop(1, '#c06a00');
    c.fillStyle = g; c.beginPath(); c.arc(32, 46, 9, 0, 7); c.fill();
    e.fillStyle = '#fff'; e.beginPath(); e.arc(32, 46, 9, 0, 7); e.fill();
    c.fillStyle = '#3a3a3a'; c.fillRect(26, 58, 12, 4);
  },
  datapad(c, e) {
    c.fillStyle = '#20242a'; c.beginPath(); c.moveTo(20, 60); c.lineTo(44, 60); c.lineTo(41, 50); c.lineTo(23, 50); c.closePath(); c.fill();
    emRect(c, e, 25, 52, 14, 6, '#3dff8a', 0.9);
    c.fillStyle = '#063'; for (let i = 0; i < 3; i++) c.fillRect(26, 53 + i * 2, 8 + (i * 3) % 5, 1);
    glow(c, e, 32, 55, 10, 'rgba(60,255,140,0.25)', 0.3);
  },
  lamp(c, e) {
    c.fillStyle = '#2a2e35'; c.fillRect(30, 0, 4, 3);
    c.fillStyle = '#3a404a'; c.beginPath(); c.moveTo(20, 3); c.lineTo(44, 3); c.lineTo(40, 8); c.lineTo(24, 8); c.closePath(); c.fill();
    emRect(c, e, 24, 7, 16, 2, '#fff7e0', 1);
    glow(c, e, 32, 9, 10, 'rgba(255,240,200,0.35)', 0.5);
  },
  cryo(c, e) { tube(c, e, '#2ad0ff', 'rgba(40,200,255,0.55)', true); },
  plant(c, e) { tube(c, e, '#5aff4a', 'rgba(90,255,80,0.35)', false); },
  crate(c, e, R) {
    const g = c.createLinearGradient(12, 0, 52, 0); g.addColorStop(0, '#4a4f58'); g.addColorStop(0.5, '#6c7380'); g.addColorStop(1, '#42474f');
    c.fillStyle = g; c.fillRect(12, 28, 40, 36);
    c.fillStyle = '#2a2e35'; c.fillRect(12, 28, 40, 3); c.fillRect(12, 61, 40, 3); c.fillRect(12, 28, 3, 36); c.fillRect(49, 28, 3, 36);
    c.strokeStyle = '#2a2e35'; c.lineWidth = 3; c.beginPath(); c.moveTo(14, 30); c.lineTo(50, 62); c.moveTo(50, 30); c.lineTo(14, 62); c.stroke();
    c.fillStyle = '#e8b81a'; c.fillRect(22, 40, 20, 8); c.fillStyle = '#111'; c.fillRect(24, 42, 16, 4);
    c.fillStyle = 'rgba(255,255,255,0.15)'; c.fillRect(15, 31, 34, 1);
  },
  barrel(c, e) {
    const g = c.createLinearGradient(20, 0, 44, 0); g.addColorStop(0, '#1a3a6a'); g.addColorStop(0.4, '#4a8ad0'); g.addColorStop(1, '#122a4a');
    c.fillStyle = g; c.fillRect(20, 30, 24, 33);
    c.fillStyle = '#9ab'; c.beginPath(); c.ellipse(32, 30, 12, 3, 0, 0, 7); c.fill();
    c.fillStyle = '#e8b81a'; c.fillRect(20, 40, 24, 9);
    c.fillStyle = '#111'; for (let x = 20; x < 44; x += 6) c.fillRect(x, 40, 3, 9);
    c.fillStyle = '#0d1a30'; c.fillRect(20, 36, 24, 2); c.fillRect(20, 54, 24, 2);
    emRect(c, e, 30, 31, 4, 1, '#ff6a30', 0.8);
  },
  corpse(c, e) {
    pool(c, '#5a0e0e', 15);
    lying(c, e, '#3a5a8a', '#c89a7a', () => { c.fillStyle = '#222'; c.fillRect(46, 51, 6, 3); });
  },
  scorch(c, e) {
    const g = c.createRadialGradient(32, 61, 1, 32, 61, 18); g.addColorStop(0, 'rgba(10,8,8,0.95)'); g.addColorStop(1, 'rgba(10,8,8,0)');
    c.fillStyle = g; c.beginPath(); c.ellipse(32, 61, 18, 4, 0, 0, 7); c.fill();
    c.fillStyle = '#2a2a2a'; c.fillRect(24, 58, 5, 3); c.fillRect(37, 59, 6, 2);
  },
};
function keycard(c, e, col, glowCol) {
  glow(c, e, 32, 49, 14, glowCol, 0.4);
  c.fillStyle = '#e8eaee'; c.fillRect(23, 42, 18, 14);
  emRect(c, e, 23, 44, 18, 4, col, 1);
  c.fillStyle = '#c8a040'; c.fillRect(26, 50, 5, 4);
  c.fillStyle = '#555'; c.fillRect(34, 51, 5, 1); c.fillRect(34, 53, 4, 1);
}
function tube(c, e, liquid, glowCol, figure) {
  c.fillStyle = '#2a2e35'; c.fillRect(16, 56, 32, 8); c.fillRect(16, 0, 32, 6);
  c.fillStyle = '#4a515c'; c.fillRect(16, 56, 32, 2); c.fillRect(16, 4, 32, 2);
  const g = c.createLinearGradient(19, 0, 45, 0);
  g.addColorStop(0, shade(liquid, -120)); g.addColorStop(0.35, liquid); g.addColorStop(0.7, shade(liquid, -60)); g.addColorStop(1, shade(liquid, -140));
  c.globalAlpha = 0.85; c.fillStyle = g; c.fillRect(19, 6, 26, 50); c.globalAlpha = 1;
  e.fillStyle = 'rgba(255,255,255,0.55)'; e.fillRect(19, 6, 26, 50);
  if (figure) {
    c.fillStyle = 'rgba(10,30,40,0.75)';
    c.beginPath(); c.arc(32, 16, 4, 0, 7); c.fill(); c.fillRect(28, 20, 8, 16); c.fillRect(29, 36, 3, 14); c.fillRect(33, 36, 3, 14);
    c.fillRect(25, 21, 3, 12); c.fillRect(36, 21, 3, 12);
    e.fillStyle = 'rgba(0,0,0,0.6)'; e.beginPath(); e.arc(32, 16, 4, 0, 7); e.fill(); e.fillRect(28, 20, 8, 30);
  } else {
    c.strokeStyle = '#1a5a14'; c.lineWidth = 2; c.beginPath(); c.moveTo(32, 56); c.lineTo(32, 14); c.stroke();
    c.fillStyle = '#2a8a1a';
    for (let y = 16; y < 54; y += 7) { c.beginPath(); c.ellipse(27, y, 5, 2, -0.5, 0, 7); c.fill(); c.beginPath(); c.ellipse(37, y + 3, 5, 2, 0.5, 0, 7); c.fill(); }
  }
  c.fillStyle = 'rgba(255,255,255,0.45)'; c.fillRect(22, 8, 2, 46); c.fillRect(25, 8, 1, 46);
  for (let i = 0; i < 6; i++) { c.fillStyle = 'rgba(255,255,255,0.6)'; c.beginPath(); c.arc(24 + (i * 37) % 18, 50 - i * 7, 1, 0, 7); c.fill(); }
}

// --- FX
function fxSpark(c, e, R, f) { const n = 6 - f * 2; for (let i = 0; i < n + 2; i++) { const a = R() * 6.28, r = 2 + f * 6 + R() * 6; emRect(c, e, 32 + Math.cos(a) * r, 32 + Math.sin(a) * r, 2, 2, f === 0 ? '#ffffff' : '#ffd36a', 1); } if (f === 0) glow(c, e, 32, 32, 8, 'rgba(255,230,140,0.9)', 1); }
function fxBlood(col) { return (c, e, R, f) => { for (let i = 0; i < 9; i++) { const a = R() * 6.28, r = 2 + f * 7 + R() * 5; c.fillStyle = col; c.beginPath(); c.arc(32 + Math.cos(a) * r, 32 + Math.sin(a) * r + f * 3, 2.5 - f * 0.6, 0, 7); c.fill(); } }; }
function fxExplosion(c, e, R, f) {
  const r = [10, 20, 28, 30, 28][f];
  const n = [3, 6, 8, 6, 4][f];
  for (let i = 0; i < n; i++) {
    const a = R() * 6.28, d = R() * r * 0.5, x = 32 + Math.cos(a) * d, y = 36 + Math.sin(a) * d, rr = r * (0.4 + R() * 0.5);
    const g = c.createRadialGradient(x, y, 0, x, y, rr);
    if (f < 3) { g.addColorStop(0, '#fffbe0'); g.addColorStop(0.35, '#ffc040'); g.addColorStop(0.75, 'rgba(255,80,20,0.9)'); g.addColorStop(1, 'rgba(120,20,0,0)'); }
    else { g.addColorStop(0, f === 3 ? 'rgba(255,120,40,0.8)' : 'rgba(70,60,60,0.7)'); g.addColorStop(1, 'rgba(40,40,40,0)'); }
    c.fillStyle = g; c.beginPath(); c.arc(x, y, rr, 0, 7); c.fill();
    if (f < 4) { const g2 = e.createRadialGradient(x, y, 0, x, y, rr); g2.addColorStop(0, f < 3 ? '#fff' : 'rgba(255,255,255,0.4)'); g2.addColorStop(1, 'rgba(0,0,0,0)'); e.fillStyle = g2; e.beginPath(); e.arc(x, y, rr, 0, 7); e.fill(); }
  }
}
function fxPlasma(col, core) { return (c, e, R, f) => { glow(c, e, 32, 32, f ? 14 : 12, col, 1); glow(c, e, 32, 32, 6, core, 1); for (let i = 0; i < 4; i++) emRect(c, e, 32 + (R() - 0.5) * 22, 32 + (R() - 0.5) * 22, 2, 2, core, 1); }; }
function fxPuff(c, e, R, f) { const g = c.createRadialGradient(32, 32, 0, 32, 32, 6 + f * 6); g.addColorStop(0, `rgba(180,180,190,${0.6 - f * 0.18})`); g.addColorStop(1, 'rgba(120,120,130,0)'); c.fillStyle = g; c.beginPath(); c.arc(32, 32, 6 + f * 6, 0, 7); c.fill(); }

// ===================================================== WEAPON VIEWS
// Drawn at 200x150. The game draws them to the bottom centre.
const VW = 200, VH = 150;
function glove(c, x, y, rot, s = 1) {
  c.save(); c.translate(x, y); c.rotate(rot); c.scale(s, s);
  const g = c.createLinearGradient(-20, 0, 20, 0); g.addColorStop(0, '#1c2026'); g.addColorStop(0.5, '#4a515c'); g.addColorStop(1, '#1a1d22');
  c.fillStyle = g; c.beginPath(); c.moveTo(-18, 60); c.lineTo(-16, 0); c.quadraticCurveTo(0, -12, 16, 0); c.lineTo(20, 60); c.closePath(); c.fill();
  c.fillStyle = '#2b3038'; c.fillRect(-18, 24, 38, 10);
  c.fillStyle = '#3ae0ff'; c.fillRect(-14, 27, 6, 3);
  c.fillStyle = '#5a616c'; for (let i = 0; i < 4; i++) { c.beginPath(); c.ellipse(-11 + i * 7, -2, 4, 6, 0, 0, 7); c.fill(); }
  c.fillStyle = 'rgba(255,255,255,0.18)'; for (let i = 0; i < 4; i++) c.fillRect(-13 + i * 7, -6, 2, 4);
  c.restore();
}
function viewCanvas(fn) { const c = mkCanvas(VW, VH); fn(c.getContext('2d')); return c; }
function flash(c, x, y, r, col1, col2) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.25, col1); g.addColorStop(0.6, col2); g.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = g; c.beginPath();
  for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8, rr = i % 2 ? r * 0.45 : r; c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  c.closePath(); c.fill();
}
function drawPistol(c, fire) {
  if (fire) flash(c, 104, 40, 36, '#c8f4ff', 'rgba(60,180,255,0.6)');
  c.save(); c.translate(0, fire ? 6 : 0);
  // grip + hand below
  // main body (perspective from behind)
  const g = c.createLinearGradient(72, 0, 136, 0);
  g.addColorStop(0, '#15181d'); g.addColorStop(0.3, '#4a525e'); g.addColorStop(0.55, '#6e7886'); g.addColorStop(1, '#1a1e24');
  c.fillStyle = g; c.beginPath(); c.moveTo(84, 50); c.lineTo(124, 50); c.lineTo(138, 128); c.lineTo(70, 128); c.closePath(); c.fill();
  // top slide
  const sg = c.createLinearGradient(86, 0, 122, 0); sg.addColorStop(0, '#2a3038'); sg.addColorStop(0.5, '#8a94a2'); sg.addColorStop(1, '#2a3038');
  c.fillStyle = sg; c.beginPath(); c.moveTo(90, 36); c.lineTo(118, 36); c.lineTo(124, 52); c.lineTo(84, 52); c.closePath(); c.fill();
  c.fillStyle = '#05070a'; c.beginPath(); c.ellipse(104, 40, 6, 3.5, 0, 0, 7); c.fill();
  c.strokeStyle = '#9aa4b2'; c.lineWidth = 1; c.beginPath(); c.ellipse(104, 40, 7.5, 4.5, 0, 0, 7); c.stroke();
  // rear sight notch
  c.fillStyle = '#1a1d22'; c.fillRect(92, 48, 8, 7); c.fillRect(108, 48, 8, 7);
  c.fillStyle = '#ff5a3a'; c.fillRect(95, 49, 2, 2); c.fillRect(111, 49, 2, 2);
  // side energy coils
  for (let i = 0; i < 4; i++) {
    const y = 62 + i * 14;
    c.fillStyle = '#0a0d10'; c.fillRect(74 + i * 2 - 2, y, 10, 9); c.fillRect(126 - i * 2 + 2, y, 10, 9);
    c.fillStyle = fire ? '#e8fbff' : '#3ae0ff'; c.fillRect(76 + i * 2 - 2, y + 2, 6, 5); c.fillRect(128 - i * 2 + 2, y + 2, 6, 5);
  }
  // back plate with charge bar
  c.fillStyle = '#20252c'; c.fillRect(92, 60, 24, 46);
  c.fillStyle = '#0a1a22'; c.fillRect(96, 64, 16, 36);
  c.fillStyle = '#3ae0ff'; c.fillRect(98, 72, 12, 26);
  c.fillStyle = 'rgba(255,255,255,0.7)'; c.fillRect(99, 73, 3, 24);
  c.fillStyle = '#e8b81a'; c.fillRect(96, 66, 16, 3);
  // highlight edge
  c.fillStyle = 'rgba(255,255,255,0.18)'; c.beginPath(); c.moveTo(86, 52); c.lineTo(90, 52); c.lineTo(76, 126); c.lineTo(72, 126); c.closePath(); c.fill();
  c.restore();
  glove(c, 104, 118 + (fire ? 6 : 0), 0.02, 1.25);
}
function drawRifle(c, fire) {
  if (fire) flash(c, 100, 40, 40 + fire * 6, '#c8ffe4', 'rgba(60,255,160,0.55)');
  c.save(); c.translate(0, fire ? 5 : 0);
  glove(c, 60, 120, -0.5, 1.1);
  const g = c.createLinearGradient(70, 0, 130, 0); g.addColorStop(0, '#16191e'); g.addColorStop(0.5, '#4e5662'); g.addColorStop(1, '#16191e');
  c.fillStyle = g; c.beginPath(); c.moveTo(86, 44); c.lineTo(114, 44); c.lineTo(138, 150); c.lineTo(62, 150); c.closePath(); c.fill();
  c.fillStyle = '#2a2f38'; c.fillRect(90, 36, 20, 14);
  c.fillStyle = '#05070a'; c.beginPath(); c.ellipse(100, 40, 7, 4.5, 0, 0, 7); c.fill();
  for (let i = 0; i < 5; i++) {
    const y = 60 + i * 15, w = 30 + i * 6;
    c.fillStyle = '#1a1d22'; c.fillRect(100 - w / 2, y, w, 7);
    c.fillStyle = fire ? '#c8ffe8' : '#3affa0'; c.fillRect(100 - w / 2 + 3, y + 2, w - 6, 3);
  }
  c.fillStyle = 'rgba(255,255,255,0.12)'; c.beginPath(); c.moveTo(88, 46); c.lineTo(92, 46); c.lineTo(70, 150); c.lineTo(66, 150); c.closePath(); c.fill();
  c.restore();
  glove(c, 140, 126 + (fire ? 5 : 0), 0.35, 1.15);
}
function drawWrench(c, pose) {
  const P = [[150, 120, -0.35], [130, 70, -1.0], [70, 110, -2.1]][pose];
  c.save(); c.translate(P[0], P[1]); c.rotate(P[2]);
  const g = c.createLinearGradient(-6, 0, 6, 0); g.addColorStop(0, '#5a5f66'); g.addColorStop(0.5, '#d8dde4'); g.addColorStop(1, '#4a4f56');
  c.fillStyle = g; c.fillRect(-6, -80, 12, 90);
  c.fillStyle = '#c8282a'; c.fillRect(-7, -10, 14, 30);
  c.fillStyle = '#8a1a1a'; for (let y = -6; y < 20; y += 5) c.fillRect(-7, y, 14, 1);
  c.fillStyle = g; c.beginPath(); c.moveTo(-16, -80); c.lineTo(16, -80); c.lineTo(18, -100); c.lineTo(6, -104); c.lineTo(6, -92); c.lineTo(-6, -92); c.lineTo(-6, -104); c.lineTo(-18, -100); c.closePath(); c.fill();
  c.fillStyle = '#2a2e34'; c.fillRect(-4, -96, 8, 12);
  c.restore();
  glove(c, P[0] + 4, P[1] + 30, P[2] + 0.35 + 0.3, 1.1);
}

// ============================================================ BUILD
const TEX = { walls: [], floors: {}, ceils: {}, spr: {}, view: {} };
function buildTextures() {
  const W = TEX.walls;
  W[1] = makeTex(11, steelWall('#a9b6c6'));
  W[2] = makeTex(12, neonWall('#7a88a2', 'rgb(60,220,255)'));
  W[3] = makeTex(13, circuitWall);
  W[4] = makeTex(14, pipesWall);
  W[5] = makeTex(15, windowWall);
  W[6] = makeTex(16, warnWall('#a8786a'));
  W[7] = makeTex(17, serverWall);
  W[8] = makeTex(18, labWall);
  W[9] = makeTex(19, infestedWall('#8aa08c'));
  W[10] = makeTex(20, terminalWall);
  W[11] = makeTex(21, exitWall);
  W[12] = makeTex(22, doorTex('rgb(220,240,255)'));
  W[13] = makeTex(23, doorTex('rgb(255,40,60)'));
  W[14] = makeTex(24, doorTex('rgb(60,140,255)'));
  W[15] = makeTex(25, jambWall);
  W[16] = makeTex(26, coreWall);
  W[17] = makeTex(27, steelWall('#a4c0a0'));
  W[18] = makeTex(28, steelWall('#cdb08a'));
  W[19] = makeTex(29, steelWall('#a896c2'));
  // seamed variants for secret push-walls (id + 32): a faint darker outline
  for (let i = 1; i < 32; i++) {
    if (!W[i]) continue;
    const s = W[i], d = s.data.slice();
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
      if (x === 0 || x === 63 || y === 0 || y === 63) {
        const k = y * 64 + x, c = d[k];
        const r = (c & 255) * 0.7, g = ((c >> 8) & 255) * 0.7, b = ((c >> 16) & 255) * 0.7;
        d[k] = (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;
      }
    }
    W[i + 32] = { w: 64, h: 64, data: d, em: s.em };
  }
  TEX.floors.grate = makeTex(40, floorGrate);
  TEX.floors.tile = makeTex(41, floorTile('#a39c92'));
  TEX.floors.organic = makeTex(42, floorOrganic);
  TEX.floors.hex = makeTex(43, floorHex);
  TEX.ceils.panel = makeTex(44, ceilPanel('#bcc4ce'));
  TEX.ceils.dark = makeTex(45, ceilDark);
  TEX.ceils.red = makeTex(46, ceilPanel('#ccb0a0'));

  const frames = (n, fn, seed) => Array.from({ length: n }, (_, f) => makeTex(seed + f, (c, e, R) => fn(c, e, R, f), true));
  TEX.spr.drone = frames(7, drawDrone, 100);
  TEX.spr.mutant = frames(7, drawMutant, 120);
  TEX.spr.sentry = frames(8, drawSentry, 140);
  TEX.spr.boss = frames(7, drawBoss, 160);
  for (const k in ITEM_DRAW) TEX.spr[k] = makeTex(200 + k.length, (c, e, R) => ITEM_DRAW[k](c, e, R), !['lamp', 'scorch'].includes(k));
  TEX.spr.spark = frames(3, fxSpark, 300).map(t => t);
  TEX.spr.bloodG = Array.from({ length: 3 }, (_, f) => makeTex(310 + f, (c, e, R) => fxBlood('#7fd04a')(c, e, R, f)));
  TEX.spr.bloodW = Array.from({ length: 3 }, (_, f) => makeTex(320 + f, (c, e, R) => fxBlood('#cfd8e0')(c, e, R, f)));
  TEX.spr.explosion = Array.from({ length: 5 }, (_, f) => makeTex(330 + f, (c, e, R) => fxExplosion(c, e, R, f)));
  TEX.spr.plasmaR = Array.from({ length: 2 }, (_, f) => makeTex(340 + f, (c, e, R) => fxPlasma('rgba(255,60,60,0.9)', '#ffe0e0')(c, e, R, f)));
  TEX.spr.plasmaO = Array.from({ length: 2 }, (_, f) => makeTex(350 + f, (c, e, R) => fxPlasma('rgba(255,150,30,0.95)', '#fff4c0')(c, e, R, f)));
  TEX.spr.puff = Array.from({ length: 3 }, (_, f) => makeTex(360 + f, (c, e, R) => fxPuff(c, e, R, f)));

  TEX.view.pistol = [viewCanvas(c => drawPistol(c, 0)), viewCanvas(c => drawPistol(c, 1))];
  TEX.view.rifle = [viewCanvas(c => drawRifle(c, 0)), viewCanvas(c => drawRifle(c, 1)), viewCanvas(c => drawRifle(c, 2))];
  TEX.view.wrench = [viewCanvas(c => drawWrench(c, 0)), viewCanvas(c => drawWrench(c, 1)), viewCanvas(c => drawWrench(c, 2))];
}

// ===================================================== HUD PORTRAIT
// Rook's helmet. Visor cracks as health drops; eyes glance around.
function drawPortrait(ctx, hp, look, mood, t) {
  const W = 48, H = 48;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#0a0d12'; ctx.fillRect(0, 0, W, H);
  const g = ctx.createRadialGradient(18, 14, 2, 24, 22, 24);
  g.addColorStop(0, '#d0d6de'); g.addColorStop(0.5, '#7a828e'); g.addColorStop(1, '#2a2f36');
  ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(24, 25, 19, 21, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#e8b81a'; ctx.fillRect(8, 30, 4, 8); ctx.fillRect(36, 30, 4, 8);
  ctx.fillStyle = '#3a4048'; ctx.fillRect(10, 40, 28, 8);
  const hurt = mood === 'hurt', dead = hp <= 0;
  const vg = ctx.createLinearGradient(0, 12, 0, 34);
  if (dead) { vg.addColorStop(0, '#1a0505'); vg.addColorStop(1, '#050101'); }
  else if (hurt) { vg.addColorStop(0, '#a0202a'); vg.addColorStop(1, '#40080c'); }
  else { vg.addColorStop(0, '#1e5a8a'); vg.addColorStop(1, '#081a2c'); }
  ctx.fillStyle = vg; ctx.beginPath(); ctx.moveTo(10, 16); ctx.quadraticCurveTo(24, 8, 38, 16); ctx.lineTo(36, 32); ctx.quadraticCurveTo(24, 37, 12, 32); ctx.closePath(); ctx.fill();
  if (!dead) {
    const ex = look * 3;
    ctx.fillStyle = 'rgba(200,240,255,0.55)';
    if (mood === 'grin') {
      ctx.strokeStyle = 'rgba(200,240,255,0.8)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(19 + ex, 24, 2.5, Math.PI, 0); ctx.stroke(); ctx.beginPath(); ctx.arc(29 + ex, 24, 2.5, Math.PI, 0); ctx.stroke();
    } else {
      const blink = (t % 4) < 0.12;
      ctx.fillRect(17 + ex, 22, 4, blink ? 1 : 3); ctx.fillRect(27 + ex, 22, 4, blink ? 1 : 3);
    }
  }
  ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.moveTo(13, 17); ctx.quadraticCurveTo(20, 12, 27, 13); ctx.lineTo(25, 15); ctx.quadraticCurveTo(19, 15, 14, 19); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(230,240,255,0.85)'; ctx.lineWidth = 1;
  if (hp < 70) { ctx.beginPath(); ctx.moveTo(31, 15); ctx.lineTo(28, 21); ctx.lineTo(33, 24); ctx.lineTo(30, 30); ctx.stroke(); }
  if (hp < 40) { ctx.beginPath(); ctx.moveTo(13, 20); ctx.lineTo(18, 24); ctx.lineTo(15, 29); ctx.moveTo(18, 24); ctx.lineTo(23, 22); ctx.stroke(); }
  if (hp < 20 || dead) { ctx.beginPath(); ctx.moveTo(20, 13); ctx.lineTo(24, 20); ctx.lineTo(21, 27); ctx.lineTo(26, 33); ctx.moveTo(24, 20); ctx.lineTo(30, 18); ctx.stroke(); }
  const led = hp < 25 ? ((t * 4 | 0) % 2 ? '#ff2020' : '#400') : '#3dff7a';
  ctx.fillStyle = led; ctx.fillRect(22, 41, 4, 3);
}
