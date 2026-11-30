'use strict';
// =====================================================================
//  HALCYON DEEP: game logic, AI, input, HUD, dialog and screens.
// =====================================================================
const $ = id => document.getElementById(id);
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
const PARAMS = new URLSearchParams(location.search);

// ------------------------------------------------------------- defs
const WALL_CHAR = { B: 2, C: 3, P: 4, W: 5, R: 6, S: 7, H: 8, G: 9, T: 10, X: 11, E: 11, K: 16 };
// light emitted by wall types: r,g,b,radius,intensity
const WALL_EMIT = { 2: [0.25, 0.8, 1.0, 2.8, 0.75], 3: [0.3, 0.9, 0.6, 1.6, 0.25], 5: [0.35, 0.5, 1.0, 2.6, 0.5], 6: [1, 0.25, 0.15, 2.6, 0.65], 7: [0.25, 0.6, 1, 1.8, 0.3], 9: [0.45, 1, 0.25, 2.2, 0.45], 10: [0.3, 1, 0.45, 2.6, 0.6], 11: [0.4, 1, 0.5, 3.0, 0.75], 16: [1, 0.15, 0.25, 2.8, 0.7] };
const EDEF = {
  drone: { hp: 30, speed: 1.9, r: 0.3, range: 11, cool: 1.5, score: 100, pain: 0.9, walk: [0, 1], atk: [2], painF: 3, death: [4, 5, 6], alert: 'droneAlert', die: 'droneDie', blood: 'spark', scale: 0.8 },
  mutant: { hp: 55, speed: 2.7, r: 0.3, range: 1.2, cool: 0.75, score: 150, pain: 0.55, walk: [0, 1], atk: [2], painF: 3, death: [4, 5, 6], alert: 'mutantAlert', die: 'mutantDie', blood: 'bloodG', melee: true, scale: 1 },
  sentry: { hp: 85, speed: 1.5, r: 0.3, range: 14, cool: 1.8, score: 250, pain: 0.4, walk: [0, 1], atk: [2, 3], painF: 4, death: [5, 6, 7], alert: 'sentryAlert', die: 'sentryDie', blood: 'bloodW', scale: 1 },
  boss: { hp: 1300, speed: 1.15, r: 0.55, range: 24, cool: 1.0, score: 5000, pain: 0.05, walk: [0, 1], atk: [2], painF: 3, death: [4, 5, 6], alert: 'bossRoar', die: 'explosion', blood: 'spark', scale: 1.3 },
};
const ENEMY_CHAR = { d: 'drone', m: 'mutant', s: 'sentry', Z: 'boss' };
const ITEM_CHAR = { h: 'medkit', a: 'ammo', r: 'keyRed', u: 'keyBlue', g: 'rifle', k: 'crystal', '^': 'overcharge', L: 'datapad' };
const DECOR_CHAR = {
  l: { spr: 'lamp', light: [1, 0.92, 0.78, 5.5, 1.05] },
  o: { spr: 'cryo', block: true, light: [0.3, 0.85, 1.1, 3.4, 0.9] },
  p: { spr: 'plant', block: true, light: [0.45, 1, 0.35, 2.8, 0.75] },
  c: { spr: 'crate', block: true },
  j: { spr: 'corpse' },
};
const WEAP = {
  wrench: { slot: 1, name: 'WRENCH', rate: 0.42, ammo: 0, dmg: [22, 36], melee: true },
  pistol: { slot: 2, name: 'PULSE PISTOL', rate: 0.3, ammo: 1, dmg: [14, 22] },
  rifle: { slot: 3, name: 'PLASMA RIFLE', rate: 0.095, ammo: 1, dmg: [10, 16] },
};
const ORDER = ['wrench', 'pistol', 'rifle'];

// ------------------------------------------------------------ state
const S = {
  state: 'boot', levelIdx: 0, time: 0, keys: {}, mouseDX: 0, firing: false,
  cam: { x: 2, y: 2, a: 0 }, camZ: 0.5, camDY: 0,
  entities: [], sprites: [], dlights: [], pulse: [0, 0, 0], emScale: new Float32Array(32).fill(1),
  moving: null, wcool: 0, wanim: 9, wswitch: null, muzzle: 0, shake: 0, dmgFlash: 0, pickFlash: 0,
  hitDirs: [], bob: 0, stepPhase: 0, mood: null, moodT: 0, look: 0, lookT: 0,
  god: PARAMS.get('god') === '1', sens: 0.0022, automap: false,
};
let LV = null;          // level runtime + render data
let P = null;           // player
let flow = null;        // pathing distance field to player
let flowT = 0, flowCell = -1;

// =============================================================== LEVEL
function newPlayer() { return { x: 2, y: 2, a: 0, hp: 100, ammo: 30, weapons: { wrench: true, pistol: true, rifle: false }, weapon: 'pistol', score: 0 }; }
function snapshot(p) { return { hp: Math.max(p.hp, 60), ammo: Math.max(p.ammo, 20), weapons: { ...p.weapons }, weapon: p.weapon, score: p.score }; }

function loadLevel(idx, snap) {
  const def = LEVELS[idx];
  S.levelIdx = idx;
  const rows = def.map, h = rows.length, w = rows[0].length;
  P = newPlayer();
  if (snap) Object.assign(P, JSON.parse(JSON.stringify(snap)));
  P.keys = { red: false, blue: false };
  LV = {
    def, w, h, map: new Uint8Array(w * h), doorAt: new Int16Array(w * h).fill(-1), doors: [],
    push: new Uint8Array(w * h), exits: new Set(), term: new Map(), trig: new Map(),
    seen: new Uint8Array(w * h), lights: [], ambient: def.ambient, fog: def.fog, fogDensity: def.fogDensity,
    floorTex: TEX.floors[def.floor], ceilTex: TEX.ceils[def.ceil],
  };
  S.entities = []; S.moving = null; S.dlights = []; S.hitDirs = [];
  S.stats = { kills: 0, totalKills: 0, secrets: 0, totalSecrets: 0, items: 0, totalItems: 0, time: 0 };
  S.firedTrig = new Set(); S.bossDead = false; S.boss = null; S.lowWarned = false; S.firstSecret = idx > 0;
  let nTrig = 0, nLog = 0, nTerm = 0;
  const pushCells = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const ch = rows[y][x], i = y * w + x, cx = x + 0.5, cy = y + 0.5;
    if (ch === '#') LV.map[i] = def.base;
    else if (WALL_CHAR[ch]) {
      LV.map[i] = WALL_CHAR[ch];
      if (ch === 'X') LV.exits.add(i);
      if (ch === 'T') LV.term.set(i, def.terminals[nTerm++]);
    }
    else if (ch === '+' || ch === '1' || ch === '2') {
      const vert = isWallCh(rows, x, y - 1) && isWallCh(rows, x, y + 1);
      LV.doorAt[i] = LV.doors.length;
      LV.doors.push({ x, y, axis: vert ? 0 : 1, open: 0, state: 'closed', timer: 0, key: ch === '1' ? 'red' : ch === '2' ? 'blue' : null, tex: ch === '1' ? 13 : ch === '2' ? 14 : 12 });
    }
    else if (ch === '*') { pushCells.push([x, y]); LV.push[i] = 1; S.stats.totalSecrets++; }
    else if (ch === '@') { P.x = cx; P.y = cy; P.a = def.startAngle; }
    else if (ch === '!') { LV.trig.set(i, nTrig++); }
    else if (ENEMY_CHAR[ch]) spawnEnemy(ENEMY_CHAR[ch], cx, cy);
    else if (ITEM_CHAR[ch]) {
      const e = addEnt({ kind: 'item', item: ch, x: cx, y: cy, tex: TEX.spr[ITEM_CHAR[ch]], scale: 1, z: 0, bobPh: Math.random() * 6 });
      if (ch === 'k') { S.stats.totalItems++; LV.lights.push({ x: cx, y: cy, r: 0.8, g: 0.4, b: 1.0, rad: 1.8, i: 0.6 }); }
      if (ch === 'L') { e.log = def.logs[nLog++]; }
      if (ch === 'r' || ch === 'u') LV.lights.push({ x: cx, y: cy, r: ch === 'r' ? 1 : 0.3, g: 0.3, b: ch === 'r' ? 0.35 : 1, rad: 2, i: 0.7 });
    }
    else if (DECOR_CHAR[ch]) {
      const d = DECOR_CHAR[ch];
      addEnt({ kind: 'decor', x: cx, y: cy, tex: TEX.spr[d.spr], scale: 1, z: 0, block: !!d.block, r: 0.32 });
      if (d.light) LV.lights.push({ x: cx, y: cy, r: d.light[0], g: d.light[1], b: d.light[2], rad: d.light[3], i: d.light[4] });
    }
    else if (ch === 'x') addEnt({ kind: 'barrel', x: cx, y: cy, tex: TEX.spr.barrel, scale: 1, z: 0, block: true, r: 0.3, hp: 12 });
  }
  // push-walls look like their surroundings (with a faint seam)
  for (const [x, y] of pushCells) {
    const cnt = {};
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
      const t = LV.map[(y + dy) * w + (x + dx)]; if (t > 0 && t < 32 && t !== 10 && t !== 11) cnt[t] = (cnt[t] || 0) + 1;
    }
    let best = def.base, bn = 0; for (const k in cnt) if (cnt[k] > bn) { bn = cnt[k]; best = +k; }
    LV.map[y * w + x] = best + 32;
  }
  // wall light emitters
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const t = LV.map[y * w + x]; const em = WALL_EMIT[t]; if (!em) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = (y + dy) * w + (x + dx);
      if (LV.map[n] === 0 && LV.doorAt[n] < 0) LV.lights.push({ x: x + 0.5 + dx * 0.62, y: y + 0.5 + dy * 0.62, r: em[0], g: em[1], b: em[2], rad: em[3], i: em[4] });
    }
  }
  Engine.setLevel(LV);
  flow = new Int16Array(w * h); flowCell = -1;
  S.wcool = 0; S.wanim = 9; S.wswitch = null; S.muzzle = 0; S.dmgFlash = 0; S.pickFlash = 0; S.camZ = 0.5;
  if (!P.weapons[P.weapon]) P.weapon = 'pistol';
  S.levelSnap = snapshot(P);
  Dialog.clear();
}
function isWallCh(rows, x, y) { const c = (rows[y] || '')[x]; return c === undefined || '#BCPWRSHGKTXE*'.includes(c); }
function addEnt(e) { S.entities.push(e); return e; }

function spawnEnemy(type, x, y, alerted = false) {
  const def = EDEF[type];
  const e = addEnt({
    kind: 'enemy', type, def, x, y, hp: def.hp, state: 'idle', t: 0, cool: rand(0.3, 1), walkT: Math.random(),
    face: Math.floor(Math.random() * 4) * Math.PI / 2, react: rand(0.25, 0.7), los: false, losT: 0,
    tex: TEX.spr[type][0], scale: def.scale, z: 0, block: true, r: def.r, flash: 0, frames: TEX.spr[type],
  });
  S.stats.totalKills++;
  if (type === 'boss') { S.boss = e; e.phase = 0; e.pattern = 0; }
  if (alerted) alertEnemy(e, true);
  return e;
}

// ============================================================ HELPERS
function cellSolid(cx, cy) {
  if (cx < 0 || cy < 0 || cx >= LV.w || cy >= LV.h) return true;
  const i = cy * LV.w + cx;
  if (LV.map[i] > 0) return true;
  const d = LV.doorAt[i];
  return d >= 0 && LV.doors[d].open < 0.9;
}
function movingHits(x, y, r) { const m = S.moving; return m && x + r > m.x && x - r < m.x + 1 && y + r > m.y && y - r < m.y + 1; }
function blockedAt(x, y, r, self, isPlayer) {
  const x0 = Math.floor(x - r), x1 = Math.floor(x + r), y0 = Math.floor(y - r), y1 = Math.floor(y + r);
  for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) if (cellSolid(cx, cy)) return true;
  if (movingHits(x, y, r)) return true;
  for (const e of S.entities) {
    if (!e.block || e === self || e.dead) continue;
    if (!isPlayer && e.kind === 'enemy') continue;     // enemies separate softly instead
    const rr = r + e.r - 0.05, dx = x - e.x, dy = y - e.y;
    if (dx * dx + dy * dy < rr * rr) {
      // allow moving away from an overlap
      const ox = self ? self.x : P.x, oy = self ? self.y : P.y;
      const odx = ox - e.x, ody = oy - e.y;
      if (dx * dx + dy * dy < odx * odx + ody * ody) return true;
    }
  }
  if (!isPlayer && P && P.hp > 0) { const dx = x - P.x, dy = y - P.y, rr = r + 0.25; if (dx * dx + dy * dy < rr * rr) return true; }
  return false;
}
function lineOfSight(x0, y0, x1, y1) {
  const dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy), n = Math.ceil(d / 0.2);
  for (let i = 1; i < n; i++) { const t = i / n; if (cellSolid(Math.floor(x0 + dx * t), Math.floor(y0 + dy * t))) return false; }
  return true;
}
function spawnFx(name, x, y, z, scale = 0.35, fps = 18, bright = true) {
  addEnt({ kind: 'fx', frames: TEX.spr[name], tex: TEX.spr[name][0], x, y, z, scale, fps, t: 0, bright });
}

// ========================================================== DOORS & CO
function doorOccupied(D) {
  const cx = D.x + 0.5, cy = D.y + 0.5;
  if (Math.abs(P.x - cx) < 0.75 && Math.abs(P.y - cy) < 0.75) return true;
  for (const e of S.entities) if (e.kind === 'enemy' && !e.dead && Math.abs(e.x - cx) < 0.5 + e.r && Math.abs(e.y - cy) < 0.5 + e.r) return true;
  return false;
}
function openDoor(D, byPlayer) {
  if (D.state === 'open' || D.state === 'opening') { if (D.state === 'open') D.timer = 4; return true; }
  if (D.key && !P.keys[D.key] && byPlayer) { Sound.play('denied'); showMsg(D.key.toUpperCase() + ' KEYCARD REQUIRED', D.key === 'red' ? '#ff5a6a' : '#5aa8ff'); return false; }
  if (D.key && !byPlayer && !P.keys[D.key]) return false;
  D.state = 'opening'; Sound.play('door', D.x + 0.5, D.y + 0.5);
  return true;
}
function updateDoors(dt) {
  for (const D of LV.doors) {
    if (D.state === 'opening') { D.open += dt * 1.7; if (D.open >= 1) { D.open = 1; D.state = 'open'; D.timer = 4; } }
    else if (D.state === 'open') {
      D.timer -= dt;
      if (D.timer <= 0) { if (doorOccupied(D)) D.timer = 0.7; else { D.state = 'closing'; Sound.play('doorClose', D.x + 0.5, D.y + 0.5); } }
    } else if (D.state === 'closing') {
      if (doorOccupied(D)) { D.state = 'opening'; continue; }
      D.open -= dt * 1.7; if (D.open <= 0) { D.open = 0; D.state = 'closed'; }
    }
  }
}
function startPush(cx, cy) {
  if (S.moving) return;
  const i = cy * LV.w + cx;
  let dx = cx + 0.5 - P.x, dy = cy + 0.5 - P.y;
  if (Math.abs(dx) > Math.abs(dy)) { dx = Math.sign(dx); dy = 0; } else { dy = Math.sign(dy); dx = 0; }
  let steps = 0;
  for (let k = 1; k <= 2; k++) {
    const nx = cx + dx * k, ny = cy + dy * k, ni = ny * LV.w + nx;
    if (nx < 0 || ny < 0 || nx >= LV.w || ny >= LV.h || LV.map[ni] > 0 || LV.doorAt[ni] >= 0) break;
    if (S.entities.some(e => e.block && !e.dead && Math.floor(e.x) === nx && Math.floor(e.y) === ny)) break;
    steps = k;
  }
  if (!steps) { Sound.play('use'); return; }
  const tex = LV.map[i];
  LV.map[i] = 0; LV.push[i] = 0;
  S.moving = { x: cx, y: cy, sx: cx, sy: cy, dx, dy, steps, prog: 0, tex };
  S.stats.secrets++;
  Sound.play('pushwall', cx + 0.5, cy + 0.5); Sound.play('secret');
  showMsg('SECRET AREA FOUND!', '#ffd84a');
  if (!S.firstSecret) { S.firstSecret = true; Dialog.say(STORY.firstSecret); }
  S.shake = Math.max(S.shake, 0.15);
}
function updatePush(dt) {
  const m = S.moving; if (!m) return;
  m.prog = Math.min(m.steps, m.prog + dt * 0.9);
  m.x = m.sx + m.dx * m.prog; m.y = m.sy + m.dy * m.prog;
  if (m.prog >= m.steps) {
    const fx = m.sx + m.dx * m.steps, fy = m.sy + m.dy * m.steps;
    LV.map[fy * LV.w + fx] = m.tex;
    S.moving = null;
    Engine.setLevel(LV);
  }
}

// ============================================================== FLOW
function computeFlow() {
  const w = LV.w, h = LV.h, pc = Math.floor(P.y) * w + Math.floor(P.x);
  flow.fill(32767); flow[pc] = 0;
  const q = new Int32Array(w * h); let qh = 0, qt = 0; q[qt++] = pc;
  const mv = S.moving;
  const mvCells = mv ? [Math.floor(mv.y) * w + Math.floor(mv.x), Math.ceil(mv.y) * w + Math.ceil(mv.x)] : [];
  while (qh < qt) {
    const c = q[qh++], cx = c % w, cy = (c / w) | 0, d = flow[c] + 1;
    if (d > 60) continue;
    const nb = [c - 1, c + 1, c - w, c + w];
    for (let k = 0; k < 4; k++) {
      const n = nb[k];
      if ((k === 0 && cx === 0) || (k === 1 && cx === w - 1) || n < 0 || n >= w * h) continue;
      if (flow[n] <= d || LV.map[n] > 0 || mvCells.includes(n)) continue;
      const di = LV.doorAt[n];
      if (di >= 0) { const D = LV.doors[di]; if (D.key && !P.keys[D.key] && D.open < 0.9) continue; }
      flow[n] = d; q[qt++] = n;
    }
  }
}
// noise flood (closed doors block sound)
function makeNoise(radius = 14) {
  const w = LV.w, pc = Math.floor(P.y) * w + Math.floor(P.x);
  const dist = new Int16Array(w * LV.h).fill(-1); dist[pc] = 0;
  const q = [pc];
  while (q.length) {
    const c = q.shift(), d = dist[c] + 1; if (d > radius) continue;
    for (const n of [c - 1, c + 1, c - w, c + w]) {
      if (n < 0 || n >= dist.length || dist[n] >= 0 || LV.map[n] > 0) continue;
      const di = LV.doorAt[n]; if (di >= 0 && LV.doors[di].open < 0.5) continue;
      dist[n] = d; q.push(n);
    }
  }
  for (const e of S.entities) if (e.kind === 'enemy' && e.state === 'idle' && dist[Math.floor(e.y) * w + Math.floor(e.x)] >= 0) alertEnemy(e);
}

// ============================================================== ENEMIES
function alertEnemy(e, silent) {
  if (e.state !== 'idle') return;
  e.state = 'chase'; e.t = 0; e.cool = rand(0.4, 1.0);
  if (!silent) Sound.play(e.def.alert, e.x, e.y);
  if (e.type === 'boss' && !S.bossMusic) { S.bossMusic = true; Sound.music(3); }
  for (const o of S.entities) if (o.kind === 'enemy' && o.state === 'idle' && o !== e) {
    const d = Math.hypot(o.x - e.x, o.y - e.y);
    if (d < 6 && lineOfSight(o.x, o.y, e.x, e.y)) { o.react = rand(0.2, 0.6); o.pendingAlert = true; }
  }
}
function updateEnemy(e, dt) {
  const def = e.def;
  e.flash = Math.max(0, e.flash - dt);
  if (e.state === 'dead') return;
  if (e.state === 'dying') {
    e.t += dt; const fi = Math.min(def.death.length - 1, Math.floor(e.t / 0.14));
    e.tex = e.frames[def.death[fi]]; e.z = 0;
    if (e.t > def.death.length * 0.14) { e.state = 'dead'; e.dead = true; }
    return;
  }
  e.t += dt; e.cool -= dt;
  const dx = P.x - e.x, dy = P.y - e.y, dist = Math.hypot(dx, dy);
  e.losT -= dt;
  if (e.losT <= 0) { e.los = P.hp > 0 && dist < 26 && lineOfSight(e.x, e.y, P.x, P.y); e.losT = rand(0.08, 0.16); }
  if (e.type === 'drone') e.z = 0.3 + Math.sin(S.time * 3 + e.walkT * 6) * 0.04;

  if (e.state === 'idle') {
    e.tex = e.frames[def.walk[0]];
    const facing = Math.abs(angDiff(Math.atan2(dy, dx), e.face)) < 1.2;
    if (e.pendingAlert || (e.los && (dist < 4.5 || facing))) {
      e.react -= dt;
      if (e.react <= 0) { e.pendingAlert = false; alertEnemy(e); }
    }
    return;
  }
  if (e.state === 'pain') { e.tex = e.frames[def.painF]; if (e.t > 0.22) { e.state = 'chase'; e.t = 0; } return; }
  if (e.state === 'attack') { updateAttack(e, dt, dist, dx, dy); return; }

  // ----- chase
  if (P.hp > 0 && e.los && e.cool <= 0 && dist < def.range) {
    if (!def.melee || dist < def.range) { e.state = 'attack'; e.t = 0; e.shots = 0; return; }
  }
  let tx = null, ty = null;
  const cx = Math.floor(e.x), cy = Math.floor(e.y), ci = cy * LV.w + cx;
  const keepAway = !def.melee && e.los && dist < (e.type === 'boss' ? 5 : 3.2);
  if (keepAway) {
    // strafe sideways instead of closing in
    const sa = Math.atan2(dy, dx) + (e.strafe || (e.strafe = Math.random() < 0.5 ? 1.57 : -1.57));
    tx = e.x + Math.cos(sa); ty = e.y + Math.sin(sa);
    if (Math.random() < dt * 0.6) e.strafe = -e.strafe;
  } else if (e.los && dist < 2.2) { tx = P.x; ty = P.y; }
  else {
    let best = flow[ci], bx = -1, by = -1;
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
      if (!ox && !oy) continue;
      const nx = cx + ox, ny = cy + oy; if (nx < 0 || ny < 0 || nx >= LV.w || ny >= LV.h) continue;
      if (ox && oy && (LV.map[cy * LV.w + nx] > 0 || LV.map[ny * LV.w + cx] > 0 || LV.doorAt[cy * LV.w + nx] >= 0 || LV.doorAt[ny * LV.w + cx] >= 0)) continue;
      const f = flow[ny * LV.w + nx] + (ox && oy ? 0.4 : 0);
      if (f < best) { best = f; bx = nx; by = ny; }
    }
    if (bx >= 0) {
      const ni = by * LV.w + bx, di = LV.doorAt[ni];
      if (di >= 0 && LV.doors[di].open < 0.9) { openDoor(LV.doors[di], false); tx = null; }
      else { tx = bx + 0.5; ty = by + 0.5; }
    }
  }
  if (tx !== null) {
    let vx = tx - e.x, vy = ty - e.y; const l = Math.hypot(vx, vy);
    if (l > 0.02) {
      const sp = def.speed * dt * (keepAway ? 0.6 : 1);
      vx = vx / l * sp; vy = vy / l * sp;
      const r = def.r * 0.85;
      if (!blockedAt(e.x + vx, e.y, r, e, false)) e.x += vx; else if (keepAway) e.strafe = -e.strafe;
      if (!blockedAt(e.x, e.y + vy, r, e, false)) e.y += vy;
      e.walkT += dt * def.speed * 1.4;
    }
  }
  // soft separation between enemies
  for (const o of S.entities) {
    if (o === e || o.kind !== 'enemy' || o.dead || o.state === 'dying') continue;
    const sx = e.x - o.x, sy = e.y - o.y, d2 = sx * sx + sy * sy, rr = e.r + o.r;
    if (d2 < rr * rr && d2 > 0.0001) {
      const d = Math.sqrt(d2), push = (rr - d) * 0.5;
      const nx = e.x + sx / d * push, ny = e.y + sy / d * push;
      if (!blockedAt(nx, ny, e.r * 0.85, e, false)) { e.x = nx; e.y = ny; }
    }
  }
  e.tex = e.frames[def.walk[Math.floor(e.walkT) % 2]];
}

function updateAttack(e, dt, dist, dx, dy) {
  const def = e.def, ang = Math.atan2(dy, dx);
  const end = (cool) => { e.state = 'chase'; e.t = 0; e.cool = cool * rand(0.7, 1.3); };
  switch (e.type) {
    case 'drone':
      e.tex = e.frames[e.t < 0.45 ? 2 : 0];
      if (!e.shots && e.t > 0.3) { e.shots = 1; Sound.play('droneFire', e.x, e.y); fireProj(e, ang + rand(-0.05, 0.05), 6.5, rand(7, 12), 'plasmaR', 0.32, [1, 0.25, 0.2]); }
      if (e.t > 0.55) end(def.cool);
      break;
    case 'mutant':
      e.tex = e.frames[e.t < 0.45 ? 2 : 0];
      if (!e.shots && e.t > 0.25) {
        e.shots = 1; Sound.play('mutantAttack', e.x, e.y);
        if (dist < 1.35 && e.los) hurtPlayer(Math.round(rand(8, 15)), e.x, e.y);
      }
      if (e.t > 0.5) end(def.cool);
      break;
    case 'sentry': {
      const shotTimes = [0.45, 0.62, 0.79];
      const firing = shotTimes.some(t => e.t > t && e.t < t + 0.07);
      e.tex = e.frames[firing ? 3 : 2];
      if (e.shots < 3 && e.t > shotTimes[e.shots]) {
        e.shots++;
        Sound.play('sentryFire', e.x, e.y);
        S.dlights.push({ x: e.x, y: e.y, r: 1, g: 0.85, b: 0.5, rad: 3, i: 0.9, life: 0.06 });
        if (e.los) {
          const moving = Math.hypot(P.vx || 0, P.vy || 0) > 1;
          const hit = clamp(0.92 - dist * 0.045 - (moving ? 0.22 : 0), 0.18, 0.9);
          if (Math.random() < hit) hurtPlayer(Math.round(rand(4, 9)), e.x, e.y);
        }
      }
      if (e.t > 0.95) end(def.cool);
      break;
    }
    case 'boss': {
      e.tex = e.frames[e.t < 0.9 ? 2 : (Math.floor(S.time * 4) % 2)];
      const rage = e.hp < def.hp * 0.5;
      if (e.pattern === 0) {          // fan of orbs
        if (!e.shots && e.t > 0.35) {
          e.shots = 1; Sound.play('bossFire', e.x, e.y);
          const n = rage ? 7 : 5;
          for (let i = 0; i < n; i++) fireProj(e, ang + (i - (n - 1) / 2) * 0.16, 5.5, 14, 'plasmaO', 0.5, [1, 0.6, 0.15]);
        }
        if (e.t > 1.0) { e.pattern = 1; end(def.cool * (rage ? 0.6 : 1)); }
      } else {                        // aimed volley
        const n = rage ? 8 : 5;
        if (e.shots < n && e.t > 0.25 + e.shots * 0.13) {
          e.shots++; Sound.play('bossFire', e.x, e.y);
          const side = e.shots % 2 ? -0.35 : 0.35;
          const ox = e.x + Math.cos(ang + Math.PI / 2) * side, oy = e.y + Math.sin(ang + Math.PI / 2) * side;
          const lead = Math.atan2(P.y + (P.vy || 0) * dist / 9 - oy, P.x + (P.vx || 0) * dist / 9 - ox);
          fireProj({ x: ox, y: oy, type: 'boss' }, lead + rand(-0.04, 0.04), 9, 9, 'plasmaO', 0.38, [1, 0.6, 0.15]);
        }
        if (e.t > 0.4 + n * 0.13) { e.pattern = 0; end(def.cool * (rage ? 0.6 : 1)); }
      }
      break;
    }
  }
}

function fireProj(src, a, speed, dmg, spr, scale, col) {
  addEnt({
    kind: 'proj', x: src.x + Math.cos(a) * 0.4, y: src.y + Math.sin(a) * 0.4, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
    dmg, frames: TEX.spr[spr], tex: TEX.spr[spr][0], scale, z: src.type === 'boss' ? 0.45 : 0.32, bright: true, col, t: 0, life: 6,
  });
}
function updateProj(p, dt) {
  p.t += dt; p.tex = p.frames[Math.floor(p.t * 12) % 2];
  const steps = 3;
  for (let s = 0; s < steps; s++) {
    p.x += p.vx * dt / steps; p.y += p.vy * dt / steps;
    if (cellSolid(Math.floor(p.x), Math.floor(p.y)) || movingHits(p.x, p.y, 0.05)) {
      p.dead = true; spawnFx('spark', p.x - p.vx * 0.01, p.y - p.vy * 0.01, p.z, 0.5); Sound.play('projHit', p.x, p.y); return;
    }
    if (P.hp > 0 && Math.hypot(P.x - p.x, P.y - p.y) < 0.32 + p.scale * 0.15) {
      p.dead = true; hurtPlayer(Math.round(p.dmg), p.x - p.vx, p.y - p.vy); spawnFx('spark', p.x, p.y, p.z, 0.5); return;
    }
    for (const b of S.entities) if (b.kind === 'barrel' && !b.exploding && Math.hypot(b.x - p.x, b.y - p.y) < 0.35) { p.dead = true; explodeBarrel(b, 0.05); return; }
  }
  if (p.t > p.life) p.dead = true;
}

function damageEnemy(e, dmg) {
  if (e.kind === 'barrel') { e.hp -= dmg; if (e.hp <= 0) explodeBarrel(e, 0.06); return; }
  if (e.state === 'dying' || e.dead) return;
  e.hp -= dmg; e.flash = 0.07;
  const fz = e.type === 'drone' ? e.z + 0.25 : e.type === 'boss' ? 0.65 : 0.55;
  const ox = (P.x - e.x) * 0.15, oy = (P.y - e.y) * 0.15;
  spawnFx(e.def.blood, e.x + ox, e.y + oy, fz + rand(-0.08, 0.08), 0.45, 16, e.def.blood === 'spark');
  Sound.play(e.type === 'boss' ? 'bossHit' : 'enemyHit', e.x, e.y);
  if (e.hp <= 0) { killEnemy(e); return; }
  if (e.state === 'idle') alertEnemy(e);
  if (Math.random() < e.def.pain) { e.state = 'pain'; e.t = 0; }
  if (e.type === 'boss') {
    if (e.phase === 0 && e.hp < e.def.hp * 0.55) { e.phase = 1; Dialog.say(STORY.bossHalf); summonDrones(e, 3); }
    else if (e.phase === 1 && e.hp < e.def.hp * 0.25) { e.phase = 2; Dialog.say(STORY.bossLow); summonDrones(e, 4); }
  }
}
function summonDrones(boss, n) {
  for (let i = 0; i < n; i++) {
    for (let tries = 0; tries < 20; tries++) {
      const a = Math.random() * 6.28, d = rand(2, 5), x = boss.x + Math.cos(a) * d, y = boss.y + Math.sin(a) * d;
      if (!blockedAt(x, y, 0.35, null, true) && lineOfSight(boss.x, boss.y, x, y)) {
        spawnEnemy('drone', x, y, true); spawnFx('explosion', x, y, 0.2, 0.6, 14); break;
      }
    }
  }
  Sound.play('droneAlert', boss.x, boss.y);
}
function killEnemy(e) {
  e.state = 'dying'; e.t = 0; e.block = false;
  S.stats.kills++; P.score += e.def.score;
  Sound.play(e.def.die, e.x, e.y);
  if (e.type === 'sentry' || (e.type === 'mutant' && Math.random() < 0.35)) {
    addEnt({ kind: 'item', item: e.type === 'sentry' ? 'A' : 'h2', x: e.x + rand(-0.15, 0.15), y: e.y + rand(-0.15, 0.15), tex: e.type === 'sentry' ? TEX.spr.ammoSmall : TEX.spr.medkit, scale: e.type === 'sentry' ? 1 : 0.7, z: 0 });
  }
  if (e.type === 'drone') { spawnFx('explosion', e.x, e.y, e.z, 0.6, 16); S.dlights.push({ x: e.x, y: e.y, r: 1, g: 0.6, b: 0.2, rad: 3, i: 1, life: 0.25 }); }
  if (e.type === 'boss') bossDeath(e);
}
function bossDeath(e) {
  S.bossDead = true;
  for (const o of S.entities) if (o.kind === 'proj') o.dead = true;
  for (const o of S.entities) if (o.kind === 'enemy' && o !== e && !o.dead && o.state !== 'dying') killEnemy(o);
  let n = 0;
  const boom = () => {
    if (S.state !== 'playing' && S.state !== 'paused') return;
    spawnFx('explosion', e.x + rand(-0.6, 0.6), e.y + rand(-0.6, 0.6), rand(0.1, 0.8), rand(0.6, 1.0), 14);
    Sound.play('explosion', e.x, e.y); S.shake = 0.4;
    S.dlights.push({ x: e.x, y: e.y, r: 1, g: 0.6, b: 0.2, rad: 6, i: 1.4, life: 0.3 });
    if (++n < 7) setTimeout(boom, 260);
    else { Dialog.clear(); Dialog.say(STORY.bossDead); Sound.music(4); showMsg('ESCAPE POD UNLOCKED', '#5aff9a'); }
  };
  boom();
}

function explodeBarrel(b, delay) { if (b.exploding) return; b.exploding = true; b.fuse = delay; }
function updateBarrel(b, dt) {
  if (!b.exploding) return;
  b.fuse -= dt; if (b.fuse > 0) return;
  b.dead = true;
  addEnt({ kind: 'decor', x: b.x, y: b.y, tex: TEX.spr.scorch, scale: 1, z: 0 });
  spawnFx('explosion', b.x, b.y, 0.05, 1.3, 14);
  Sound.play('explosion', b.x, b.y);
  S.dlights.push({ x: b.x, y: b.y, r: 1, g: 0.65, b: 0.25, rad: 6, i: 1.6, life: 0.35 });
  const pd = Math.hypot(P.x - b.x, P.y - b.y);
  S.shake = Math.max(S.shake, clamp(0.6 - pd * 0.06, 0.1, 0.6));
  const R = 2.6;
  if (pd < R && lineOfSight(b.x, b.y, P.x, P.y)) hurtPlayer(Math.round(70 * (1 - pd / R)), b.x, b.y);
  for (const o of S.entities) {
    if (o === b || o.dead) continue;
    const d = Math.hypot(o.x - b.x, o.y - b.y);
    if (d > R || !lineOfSight(b.x, b.y, o.x, o.y)) continue;
    if (o.kind === 'barrel') explodeBarrel(o, 0.15);
    else if (o.kind === 'enemy') damageEnemy(o, 110 * (1 - d / R));
  }
}

// =============================================================== PLAYER
function hurtPlayer(dmg, sx, sy) {
  if (P.hp <= 0 || S.state !== 'playing') return;
  if (S.god) dmg = 0;
  P.hp -= dmg;
  S.dmgFlash = Math.min(0.7, S.dmgFlash + 0.15 + dmg / 50);
  S.shake = Math.max(S.shake, Math.min(0.35, dmg / 40));
  S.mood = 'hurt'; S.moodT = 0.45;
  const rel = angDiff(Math.atan2(sy - P.y, sx - P.x), P.a);
  S.look = clamp(rel, -1, 1); S.lookT = 1;
  S.hitDirs.push({ a: rel, t: 0.8 });
  Sound.play('hurt');
  if (P.hp <= 0) { P.hp = 0; playerDie(); return; }
  if (P.hp < 25 && !S.lowWarned) { S.lowWarned = true; Dialog.say(STORY.lowHealth); }
}
function playerDie() {
  S.state = 'dying'; S.deathT = 0; S.firing = false;
  Sound.play('playerDeath');
  Dialog.clear();
}

function tryPickup(it) {
  const k = it.item;
  switch (k) {
    case 'h': case 'h2': {
      if (P.hp >= 100) return false;
      const amt = k === 'h' ? 25 : 10; P.hp = Math.min(100, P.hp + amt);
      Sound.play('health'); showMsg('+' + amt + ' HEALTH', '#6aff8a'); break;
    }
    case '^': if (P.hp >= 150) return false; P.hp = Math.min(150, P.hp + 50); Sound.play('overcharge'); showMsg('OVERCHARGE!', '#ffd84a'); break;
    case 'a': case 'A': {
      if (P.ammo >= 199) return false;
      const amt = k === 'a' ? 12 : 6; P.ammo = Math.min(199, P.ammo + amt);
      Sound.play('ammo'); showMsg('+' + amt + ' CELLS', '#5ae0ff');
      if (P.weapon === 'wrench' && S.autoWrench) { switchWeapon(P.weapons.rifle ? 'rifle' : 'pistol'); }
      break;
    }
    case 'r': P.keys.red = true; Sound.play('key'); showMsg('RED KEYCARD', '#ff5a6a'); Dialog.say(STORY.redKey); computeFlow(); break;
    case 'u': P.keys.blue = true; Sound.play('key'); showMsg('BLUE KEYCARD', '#5aa8ff'); Dialog.say(STORY.blueKey); computeFlow(); break;
    case 'g': {
      const first = !P.weapons.rifle;
      P.weapons.rifle = true; P.ammo = Math.min(199, P.ammo + 25);
      Sound.play('weapon'); showMsg('PLASMA RIFLE', '#5affb0');
      if (first) { Dialog.say(STORY.rifle); switchWeapon('rifle'); S.mood = 'grin'; S.moodT = 1.5; }
      break;
    }
    case 'k': P.score += 500; S.stats.items++; Sound.play('crystal'); showMsg('DATA CRYSTAL +500', '#c88aff'); break;
    case 'L': P.score += 100; Sound.play('terminal'); if (it.log) Dialog.say(it.log); break;
    default: return false;
  }
  S.pickFlash = 0.25;
  return true;
}

function switchWeapon(w) {
  if (!P.weapons[w] || (P.weapon === w && !S.wswitch)) return;
  S.wswitch = { to: w, t: 0 };
  Sound.play('weaponSwitch');
}
function tryFire() {
  const w = WEAP[P.weapon];
  if (S.wcool > 0 || S.wswitch || P.hp <= 0) return;
  if (w.ammo && P.ammo < w.ammo) {
    Sound.play('click'); S.wcool = 0.4;
    S.autoWrench = true; switchWeapon('wrench');
    return;
  }
  S.wcool = w.rate; S.wanim = 0;
  if (w.ammo) P.ammo -= w.ammo;
  Sound.play(P.weapon);
  if (w.melee) { S.pendingMelee = 0.12; return; }
  S.muzzle = 0.06;
  S.dlights.push({ x: P.x + Math.cos(P.a) * 0.6, y: P.y + Math.sin(P.a) * 0.6, r: P.weapon === 'rifle' ? 0.5 : 0.6, g: 1, b: P.weapon === 'rifle' ? 0.75 : 1, rad: 4, i: 0.9, life: 0.06 });
  makeNoise();
  const spread = P.weapon === 'rifle' ? 0.03 : 0.012;
  resolveShot(P.a + rand(-spread, spread), w, 40, 0);
}
function resolveShot(a, w, range, extraTol) {
  let best = null, bd = range;
  for (const e of S.entities) {
    const shootable = (e.kind === 'enemy' && e.state !== 'dying' && !e.dead) || (e.kind === 'barrel' && !e.exploding);
    if (!shootable) continue;
    const dx = e.x - P.x, dy = e.y - P.y, d = Math.hypot(dx, dy);
    if (d > bd) continue;
    const tol = Math.atan2(e.r * 1.15, d) + extraTol;
    if (Math.abs(angDiff(Math.atan2(dy, dx), a)) > tol) continue;
    if (Engine.castRay(P.x, P.y, Math.atan2(dy, dx), d + 1) < d - 0.35) continue;
    best = e; bd = d;
  }
  if (best) {
    let dmg = rand(w.dmg[0], w.dmg[1]);
    if (!w.melee) dmg *= bd < 2.5 ? 1.15 : Math.max(0.6, 1 - (bd - 2.5) * 0.025);
    if (w.melee) Sound.play('wrenchHit', best.x, best.y);
    damageEnemy(best, dmg);
    return true;
  }
  if (!w.melee) {
    const d = Engine.castRay(P.x, P.y, a, range);
    if (d < range) { const hx = P.x + Math.cos(a) * (d - 0.04), hy = P.y + Math.sin(a) * (d - 0.04); spawnFx('spark', hx, hy, rand(0.35, 0.6), 0.3, 22); if (d < 14) Sound.play('metalHit', hx, hy); }
  } else if (Engine.castRay(P.x, P.y, a, 2) < 1.2) Sound.play('wrenchHit');
  return false;
}

function use() {
  if (P.hp <= 0) return;
  for (const dist of [0.75, 1.15]) {
    const cx = Math.floor(P.x + Math.cos(P.a) * dist), cy = Math.floor(P.y + Math.sin(P.a) * dist);
    if (cx < 0 || cy < 0 || cx >= LV.w || cy >= LV.h) continue;
    const i = cy * LV.w + cx;
    const di = LV.doorAt[i];
    if (di >= 0) {
      const D = LV.doors[di];
      if (D.state === 'open' && !doorOccupied(D)) { D.state = 'closing'; Sound.play('doorClose', D.x + 0.5, D.y + 0.5); }
      else openDoor(D, true);
      return;
    }
    if (LV.push[i]) { startPush(cx, cy); return; }
    if (LV.exits.has(i)) {
      if (LV.def.boss && !S.bossDead) { Sound.play('denied'); Dialog.say(STORY.podLocked); return; }
      completeLevel(); return;
    }
    if (LV.term.has(i)) { Sound.play('terminal'); const t = LV.term.get(i); if (t) Dialog.say(t); return; }
    if (LV.map[i] > 0) { Sound.play('use'); return; }
  }
}

function updatePlayer(dt) {
  const k = S.keys;
  const turnKeys = (k.ArrowRight ? 1 : 0) - (k.ArrowLeft ? 1 : 0);
  P.a += S.mouseDX * S.sens + turnKeys * 2.7 * dt;
  S.mouseDX = 0;
  const fwd = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0);
  const str = (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0);
  const run = k.ShiftLeft || k.ShiftRight;
  const speed = run ? 5.4 : 3.6;
  const ca = Math.cos(P.a), sa = Math.sin(P.a);
  let tvx = (ca * fwd - sa * str), tvy = (sa * fwd + ca * str);
  const l = Math.hypot(tvx, tvy); if (l > 0) { tvx = tvx / l * speed; tvy = tvy / l * speed; }
  const acc = Math.min(1, dt * 12);
  P.vx = (P.vx || 0) + (tvx - (P.vx || 0)) * acc; P.vy = (P.vy || 0) + (tvy - (P.vy || 0)) * acc;
  const r = 0.26;
  const nx = P.x + P.vx * dt, ny = P.y + P.vy * dt;
  if (!blockedAt(nx, P.y, r, null, true)) P.x = nx; else P.vx *= 0.3;
  if (!blockedAt(P.x, ny, r, null, true)) P.y = ny; else P.vy *= 0.3;
  const sp = Math.hypot(P.vx, P.vy);
  if (sp > 0.5) {
    S.bob += dt * sp * 2.3;
    const ph = Math.floor(S.bob / Math.PI); if (ph !== S.stepPhase) { S.stepPhase = ph; Sound.play('step'); }
  } else S.bob += (Math.round(S.bob / Math.PI) * Math.PI - S.bob) * Math.min(1, dt * 8);
  S.camZ = 0.5 + Math.sin(S.bob * 2) * 0.012;

  // weapon timers
  S.wcool -= dt; S.wanim += dt;
  if (S.pendingMelee !== undefined && S.pendingMelee > 0) { S.pendingMelee -= dt; if (S.pendingMelee <= 0) resolveShot(P.a, WEAP.wrench, 1.5, 0.35); }
  if (S.wswitch) { S.wswitch.t += dt; if (S.wswitch.t >= 0.16 && P.weapon !== S.wswitch.to) { P.weapon = S.wswitch.to; } if (S.wswitch.t >= 0.32) S.wswitch = null; }
  if (S.firing || k.ControlLeft || k.ControlRight) tryFire();

  // pickups & triggers
  for (const e of S.entities) if (e.kind === 'item' && !e.dead && Math.hypot(e.x - P.x, e.y - P.y) < 0.55) { if (tryPickup(e)) e.dead = true; }
  const ci = Math.floor(P.y) * LV.w + Math.floor(P.x);
  if (LV.trig.has(ci) && !S.firedTrig.has(ci)) {
    S.firedTrig.add(ci);
    const tr = LV.def.triggers[LV.trig.get(ci)];
    if (tr) Dialog.say(tr);
    if (LV.def.boss && S.boss && S.boss.state === 'idle') alertEnemy(S.boss);
  }
  if (P.hp < 25 && P.hp > 0) { S.hbT = (S.hbT || 0) - dt; if (S.hbT <= 0) { S.hbT = 1.1; Sound.play('heartbeat'); } }
}

// ================================================================ DIALOG
const Dialog = {
  queue: [], cur: null, t: 0, shown: 0,
  say(lines) { for (const l of lines) this.queue.push(l); },
  clear() { this.queue = []; this.cur = null; $('dialog').classList.remove('show'); },
  update(dt) {
    if (!this.cur) {
      if (!this.queue.length) return;
      const [spk, txt] = this.queue.shift();
      this.cur = { spk, txt, hold: 1.8 + txt.length * 0.04 }; this.t = 0; this.shown = 0;
      const el = $('dialog');
      el.className = 'show spk-' + spk.split(' ')[0].replace(/[^A-Z]/g, '').toLowerCase();
      $('dlg-spk').textContent = spk; $('dlg-txt').textContent = '';
      if (spk === 'VASQUEZ') Sound.play('radio');
      if (spk === 'WARDEN') { Sound.play('denied'); Sound.speak(txt, 'WARDEN'); }
      if (spk.startsWith('LOG') || spk === 'TERMINAL' || spk === 'SYSTEM') Sound.play('terminal');
      return;
    }
    this.t += dt;
    const c = this.cur, n = Math.min(c.txt.length, Math.floor(this.t * 48));
    if (n !== this.shown) { if (n % 3 === 0) Sound.play('blip'); this.shown = n; $('dlg-txt').textContent = c.txt.slice(0, n); }
    if (n >= c.txt.length && this.t > c.txt.length / 48 + c.hold) {
      $('dialog').classList.remove('show'); this.cur = null;
    }
  },
};
let msgTimer = 0;
function showMsg(text, color = '#fff') {
  const el = $('msg'); el.textContent = text; el.style.color = color; el.classList.add('show'); msgTimer = 1.8;
}

// ================================================================== LOOP
function update(dt) {
  S.time += dt;
  // emissive pulses: 0 = ceiling, 2 neon, 16 core
  S.emScale[0] = 1; S.emScale[2] = 0.85 + 0.15 * Math.sin(S.time * 2.1); S.emScale[16] = 0.65 + 0.35 * Math.sin(S.time * 3.2);
  S.emScale[6] = 0.6 + 0.4 * (Math.sin(S.time * 5) > 0 ? 1 : 0.2); S.emScale[11] = 0.8 + 0.2 * Math.sin(S.time * 4);
  const pu = LV && LV.def.pulse;
  if (pu) { const k = (Math.sin(S.time * pu[3]) * 0.5 + 0.5); S.pulse[0] = pu[0] * k; S.pulse[1] = pu[1] * k; S.pulse[2] = pu[2] * k; } else S.pulse.fill(0);

  if (S.state === 'title') { S.cam.a += dt * 0.12; return; }
  if (S.state === 'dying') {
    S.deathT += dt; S.camZ = Math.max(0.12, 0.5 - S.deathT * 0.45); S.dmgFlash = Math.max(S.dmgFlash, 0.5);
    S.cam.a += dt * 0.25 * Math.max(0, 1 - S.deathT);
    if (S.deathT > 1.8 && !S.deathShown) { S.deathShown = true; showCard('death'); }
    updateWorld(dt);
    return;
  }
  if (S.state !== 'playing') return;
  S.stats.time += dt;
  updatePlayer(dt);
  updateWorld(dt);
  Dialog.update(dt);
}
function updateWorld(dt) {
  updateDoors(dt); updatePush(dt);
  flowT -= dt;
  const pc = Math.floor(P.y) * LV.w + Math.floor(P.x);
  if (flowT <= 0 || pc !== flowCell) { computeFlow(); flowT = 0.5; flowCell = pc; }
  for (const e of S.entities) {
    if (e.dead && e.kind !== 'enemy') continue;
    switch (e.kind) {
      case 'enemy': updateEnemy(e, dt); break;
      case 'proj': updateProj(e, dt); break;
      case 'barrel': updateBarrel(e, dt); break;
      case 'fx': e.t += dt; { const f = Math.floor(e.t * e.fps); if (f >= e.frames.length) e.dead = true; else e.tex = e.frames[f]; } break;
      case 'item': e.z = (e.item === 'k' || e.item === 'r' || e.item === 'u' || e.item === '^') ? 0.06 + Math.sin(S.time * 2.5 + e.bobPh) * 0.04 : 0; break;
    }
  }
  S.entities = S.entities.filter(e => !e.dead || e.kind === 'enemy');
  // dynamic lights: projectiles + transient
  S.dlights = S.dlights.filter(l => (l.life -= dt) > 0);
  if (S.muzzle > 0) S.muzzle -= dt;
  S.shake = Math.max(0, S.shake - dt * 1.5);
  S.dmgFlash = Math.max(0, S.dmgFlash - dt * 1.4);
  S.pickFlash = Math.max(0, S.pickFlash - dt * 1.5);
  S.hitDirs = S.hitDirs.filter(h => (h.t -= dt) > 0);
  if (S.moodT > 0) { S.moodT -= dt; if (S.moodT <= 0) S.mood = null; }
  S.lookT -= dt; if (S.lookT <= 0) { S.lookT = rand(1.2, 3); S.look = Math.random() < 0.5 ? 0 : rand(-1, 1); }
  if (msgTimer > 0) { msgTimer -= dt; if (msgTimer <= 0) $('msg').classList.remove('show'); }
}

const wcan = mkCanvas(VW, VH), wctx = wcan.getContext('2d');
function draw() {
  if (!LV) return;
  // camera
  if (S.state !== 'title') { S.cam.x = P.x; S.cam.y = P.y; if (S.state !== 'dying') S.cam.a = P.a; }
  const sh = S.shake;
  const cam = { x: S.cam.x, y: S.cam.y, a: S.cam.a + (sh ? rand(-sh, sh) * 0.04 : 0) };
  // sprites + projectile lights
  S.sprites.length = 0;
  const projLights = [];
  for (const e of S.entities) {
    if (e.kind === 'barrel' && e.dead) continue;
    if (e.tex) S.sprites.push(e);
    if (e.kind === 'proj' && projLights.length < 4) projLights.push({ x: e.x, y: e.y, r: e.col[0], g: e.col[1], b: e.col[2], rad: 2.2, i: 0.8 });
  }
  const saved = S.dlights; S.dlights = saved.concat(projLights);
  const view = { cam, camZ: S.camZ, camDY: sh ? rand(-sh, sh) * 6 : 0, sprites: S.sprites, dlights: S.dlights, pulse: S.pulse, emScale: S.emScale, moving: S.moving };
  const { ctx, W, H } = Engine.render(view);
  S.dlights = saved;
  if (S.state === 'title') return;

  // weapon view model
  if (P.hp > 0) {
    const w = P.weapon, frames = TEX.view[w];
    let fi = 0, kick = 0;
    if (w === 'wrench') fi = S.wanim < 0.1 ? 1 : S.wanim < 0.26 ? 2 : 0;
    else if (S.wanim < 0.07) { fi = w === 'rifle' ? 1 + (Math.floor(S.time * 30) % 2) : 1; kick = 6; }
    const sw = S.wswitch ? (S.wswitch.t < 0.16 ? S.wswitch.t / 0.16 : 1 - (S.wswitch.t - 0.16) / 0.16) : 0;
    const wh = H * 0.62, ww = wh * VW / VH;
    const bx = Math.sin(S.bob) * 6, by = Math.abs(Math.cos(S.bob)) * 5;
    // tint by local light
    const lum = clamp(0.35 + lightLum(P.x, P.y) * 0.7, 0.45, 1.1);
    wctx.globalCompositeOperation = 'source-over'; wctx.clearRect(0, 0, VW, VH); wctx.drawImage(frames[fi], 0, 0);
    if (lum < 1 && kick === 0) { wctx.globalCompositeOperation = 'source-atop'; wctx.fillStyle = `rgba(0,0,0,${1 - lum})`; wctx.fillRect(0, 0, VW, VH); }
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(wcan, Math.round(W / 2 - ww / 2 + bx + (w === 'wrench' ? ww * 0.12 : 0)), Math.round(H - wh + by + 8 + kick + sw * wh * 0.8), Math.round(ww), Math.round(wh));
  }
  // damage direction arcs
  for (const h of S.hitDirs) {
    const x = W / 2 + Math.sin(h.a) * W * 0.36, y = H / 2 - Math.cos(h.a) * H * 0.34;
    const g = ctx.createRadialGradient(x, y, 0, x, y, H * 0.28);
    g.addColorStop(0, `rgba(255,30,30,${0.55 * h.t})`); g.addColorStop(1, 'rgba(255,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  if (S.dmgFlash > 0) { ctx.fillStyle = `rgba(200,0,0,${S.dmgFlash * 0.55})`; ctx.fillRect(0, 0, W, H); }
  if (S.pickFlash > 0) { ctx.fillStyle = `rgba(255,230,120,${S.pickFlash * 0.4})`; ctx.fillRect(0, 0, W, H); }
  if (S.state === 'dying') { ctx.fillStyle = `rgba(60,0,0,${Math.min(0.7, S.deathT * 0.4)})`; ctx.fillRect(0, 0, W, H); }
  if (S.automap) drawAutomap();
  drawHUD();
}
const lumTmp = [0, 0, 0];
function lightLum(x, y) {
  // cheap: sample baked lightmap directly
  const lw = LV.lw; if (!LV.lm) return 0.5;
  const i = (Math.round(y * 4) * lw + Math.round(x * 4)) * 3;
  return (LV.lm[i] + LV.lm[i + 1] + LV.lm[i + 2]) / 3;
}

// ================================================================= HUD
const hudCache = {};
function setHud(id, v) { if (hudCache[id] !== v) { hudCache[id] = v; $(id).textContent = v; } }
const faceCtx = $('face').getContext('2d');
function drawHUD() {
  setHud('hud-level', LV.def.deck);
  setHud('hud-score', String(P.score).padStart(6, '0'));
  setHud('hud-hp', Math.ceil(P.hp) + '%');
  setHud('hud-ammo', WEAP[P.weapon].ammo ? String(P.ammo) : '--');
  setHud('hud-weapon', WEAP[P.weapon].name);
  const hpEl = $('hud-hp-box'); const low = P.hp < 25;
  if (hudCache.low !== low) { hudCache.low = low; hpEl.classList.toggle('low', low); }
  const kr = P.keys.red, kb = P.keys.blue;
  if (hudCache.kr !== kr) { hudCache.kr = kr; $('key-red').classList.toggle('on', kr); }
  if (hudCache.kb !== kb) { hudCache.kb = kb; $('key-blue').classList.toggle('on', kb); }
  const slots = ORDER.map(w => P.weapons[w] ? (w === P.weapon ? 2 : 1) : 0).join('');
  if (hudCache.slots !== slots) { hudCache.slots = slots; ORDER.forEach((w, i) => { const el = $('slot' + (i + 1)); el.className = 'slot' + (slots[i] === '2' ? ' sel' : slots[i] === '1' ? ' have' : ''); }); }
  S.faceT = (S.faceT || 0) + 1;
  if (S.faceT % 3 === 0) drawPortrait(faceCtx, P.hp, S.look, S.mood, S.time);
}

function drawAutomap() {
  const c = $('automap'), x = c.getContext('2d');
  const W = c.width = c.clientWidth, H = c.height = c.clientHeight;
  x.fillStyle = 'rgba(2,6,12,0.82)'; x.fillRect(0, 0, W, H);
  const cs = Math.floor(Math.min((W - 40) / LV.w, (H - 90) / LV.h));
  const ox = (W - cs * LV.w) / 2, oy = 60 + (H - 90 - cs * LV.h) / 2;
  for (let cy = 0; cy < LV.h; cy++) for (let cx = 0; cx < LV.w; cx++) {
    const i = cy * LV.w + cx; if (!LV.seen[i]) continue;
    const t = LV.map[i], d = LV.doorAt[i];
    if (d >= 0) { const D = LV.doors[d]; x.fillStyle = D.key === 'red' ? '#ff4a5a' : D.key === 'blue' ? '#4a8aff' : '#e8b81a'; }
    else if (t === 0) x.fillStyle = '#16222e';
    else if (LV.exits.has(i)) x.fillStyle = '#3dff7a';
    else if (t === 10) x.fillStyle = '#3dcc7a';
    else x.fillStyle = '#3e6a8a';
    x.fillRect(ox + cx * cs, oy + cy * cs, cs - (t > 0 ? 0 : 1), cs - (t > 0 ? 0 : 1));
  }
  const px = ox + P.x * cs, py = oy + P.y * cs;
  x.save(); x.translate(px, py); x.rotate(P.a);
  x.fillStyle = '#ffffff'; x.beginPath(); x.moveTo(cs * 0.8, 0); x.lineTo(-cs * 0.5, -cs * 0.45); x.lineTo(-cs * 0.5, cs * 0.45); x.closePath(); x.fill();
  x.restore();
  x.fillStyle = '#7fdbff'; x.font = '600 18px Orbitron, monospace'; x.textAlign = 'center';
  x.fillText(`${LV.def.deck}  ·  ${LV.def.name}`, W / 2, 30);
  x.font = '14px "Share Tech Mono", monospace'; x.fillStyle = '#9ab';
  const st = S.stats;
  x.fillText(`KILLS ${st.kills}/${st.totalKills}    SECRETS ${st.secrets}/${st.totalSecrets}    CRYSTALS ${st.items}/${st.totalItems}    TIME ${fmtTime(st.time)}`, W / 2, 50);
}
function fmtTime(t) { t = Math.floor(t); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); }

// =============================================================== SCREENS
function showScreen(id) { for (const s of ['title', 'card', 'pause']) $(s).classList.toggle('hidden', s !== id); $('hud').classList.toggle('hidden', id === 'title'); }
function hideScreens() { for (const s of ['title', 'card', 'pause']) $(s).classList.add('hidden'); $('hud').classList.remove('hidden'); }

let cardAction = null, tally = null;
function showCard(kind) {
  const el = $('card-body'); let html = '';
  const def = LEVELS[S.levelIdx];
  if (kind === 'intro') {
    S.state = 'card';
    html = `<div class="deck">${def.deck}</div><h2>${def.name}</h2>` + def.card.map((l, i) => `<p class="typed" style="animation-delay:${0.3 + i * 0.7}s">${l}</p>`).join('') + `<div class="cta" style="animation-delay:${0.5 + def.card.length * 0.7}s">CLICK TO DEPLOY</div>`;
    cardAction = () => beginPlay();
  } else if (kind === 'death') {
    html = `<h2 class="red">SIGNAL LOST</h2><p>Rook's vitals flatlined on ${def.deck}.</p><p class="dim">"Get up, Rook. I'm not filing that paperwork." - Vasquez</p><div class="cta">CLICK TO RETRY DECK</div>`;
    cardAction = () => { loadLevel(S.levelIdx, S.levelSnap); S.deathShown = false; beginPlay(); };
  } else if (kind === 'end') {
    const st = S.stats;
    const kp = st.totalKills ? Math.round(st.kills / st.totalKills * 100) : 100;
    const sp = st.totalSecrets ? Math.round(st.secrets / st.totalSecrets * 100) : 100;
    const ip = st.totalItems ? Math.round(st.items / st.totalItems * 100) : 100;
    const bonus = (kp === 100 ? 2500 : 0) + (sp === 100 ? 2500 : 0) + (ip === 100 ? 2500 : 0) + Math.max(0, Math.floor(def.par - st.time)) * 25;
    P.score += bonus;
    html = `<div class="deck">${def.deck} CLEARED</div><h2>${def.name}</h2>
      <table class="stats">
      <tr><td>KILLS</td><td data-v="${kp}" class="tally">0</td><td>%</td></tr>
      <tr><td>SECRETS</td><td data-v="${sp}" class="tally">0</td><td>%</td></tr>
      <tr><td>CRYSTALS</td><td data-v="${ip}" class="tally">0</td><td>%</td></tr>
      <tr><td>TIME</td><td colspan="2">${fmtTime(st.time)} <span class="dim">/ PAR ${fmtTime(def.par)}</span></td></tr>
      <tr><td>BONUS</td><td data-v="${bonus}" class="tally">0</td><td></td></tr>
      </table><div class="cta" style="animation-delay:2.2s">CLICK TO CONTINUE</div>`;
    tally = { t: 0 };
    const next = S.levelIdx + 1;
    try { localStorage.setItem('halcyon.save', JSON.stringify({ level: next, snap: snapshot(P) })); } catch (e) { }
    cardAction = () => {
      if (next >= LEVELS.length) { showCard('victory'); return; }
      loadLevel(next, snapshot(P)); showCard('intro');
    };
  } else if (kind === 'victory') {
    S.state = 'victory'; Sound.music(4);
    try { localStorage.removeItem('halcyon.save'); } catch (e) { }
    html = `<h2 class="gold">HALCYON DEEP</h2><div class="deck">MISSION COMPLETE</div>` + STORY.victory.map((l, i) => `<p class="typed" style="animation-delay:${0.4 + i * 1.1}s">${l}</p>`).join('') +
      `<p class="score">FINAL SCORE <b>${P.score}</b></p><div class="cta" style="animation-delay:4s">CLICK TO RETURN TO TITLE</div>`;
    cardAction = () => { location.href = location.pathname; };
  }
  el.innerHTML = html;
  showScreen('card');
  if (document.pointerLockElement) document.exitPointerLock();
}
function updateTally(dt) {
  if (!tally) return;
  tally.t += dt;
  let changed = false;
  document.querySelectorAll('.tally').forEach((td, i) => {
    const v = +td.dataset.v, k = clamp((tally.t - i * 0.4) / 0.7, 0, 1), cur = Math.round(v * k);
    if (td.textContent !== String(cur)) { td.textContent = cur; changed = true; }
  });
  if (changed && Math.floor(tally.t * 30) % 2 === 0) Sound.play('tick');
  if (tally.t > 3) tally = null;
}

function beginPlay() {
  hideScreens();
  S.state = 'playing';
  Sound.music(LV.def.music); S.bossMusic = false;
  if (LV.def.boss) Sound.music(3);
  requestLock();
  if (S.levelIdx === S.introFor) return;
  S.introFor = S.levelIdx;
  setTimeout(() => { if (S.state === 'playing') Dialog.say(LV.def.intro); }, 700);
}
function completeLevel() {
  S.state = 'levelEnd'; S.firing = false;
  Sound.play('levelEnd');
  Dialog.clear();
  showCard('end');
}
function pause() {
  if (S.state !== 'playing') return;
  S.state = 'paused'; S.firing = false; S.keys = {};
  showScreen('pause');
}
function resume() { hideScreens(); S.state = 'playing'; requestLock(); }
function requestLock() {
  const c = $('view');
  try { const p = c.requestPointerLock && c.requestPointerLock(); if (p && p.catch) p.catch(() => { }); } catch (e) { }
}

// ================================================================ INPUT
window.addEventListener('keydown', e => {
  if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  S.keys[e.code] = true;
  if (S.state === 'playing') {
    if (e.code === 'KeyE' || e.code === 'Space') use();
    if (e.code === 'Digit1') switchWeapon('wrench');
    if (e.code === 'Digit2') switchWeapon('pistol');
    if (e.code === 'Digit3') switchWeapon('rifle');
    if (e.code === 'Tab' || e.code === 'KeyM') { S.automap = !S.automap; $('automap').classList.toggle('hidden', !S.automap); }
    if (e.code === 'Escape' || e.code === 'KeyP') pause();
  } else if (S.state === 'paused' && (e.code === 'Escape' || e.code === 'KeyP')) resume();
  else if ((S.state === 'card' || S.state === 'levelEnd' || S.state === 'victory' || (S.state === 'dying' && S.deathShown)) && (e.code === 'Enter' || e.code === 'Space')) cardClick();
});
window.addEventListener('keyup', e => { S.keys[e.code] = false; });
window.addEventListener('mousemove', e => {
  if (document.pointerLockElement !== $('view') || S.state !== 'playing') return;
  if (performance.now() - (S.lockAt || 0) < 150) return;          // ignore the jump right after locking
  if (Math.abs(e.movementX) > 300) return;                          // browser spike
  S.mouseDX += e.movementX;
});
$('view').addEventListener('mousedown', e => {
  if (S.state !== 'playing') return;
  if (!document.pointerLockElement) requestLock();
  if (e.button === 0) S.firing = true;
});
window.addEventListener('mouseup', e => { if (e.button === 0) S.firing = false; });
window.addEventListener('wheel', e => {
  if (S.state !== 'playing') return;
  const owned = ORDER.filter(w => P.weapons[w]);
  const i = owned.indexOf(S.wswitch ? S.wswitch.to : P.weapon);
  switchWeapon(owned[(i + (e.deltaY > 0 ? 1 : -1) + owned.length) % owned.length]);
}, { passive: true });
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && S.state === 'playing' && S.hadLock) pause();
  S.hadLock = !!document.pointerLockElement;
  if (S.hadLock) S.lockAt = performance.now();
});
window.addEventListener('blur', () => { if (S.state === 'playing') pause(); });
window.addEventListener('resize', () => Engine.resize());
function cardClick() { if (cardAction) { const a = cardAction; cardAction = null; Sound.init(); a(); } }
$('card').addEventListener('click', cardClick);
$('btn-resume').addEventListener('click', resume);
$('btn-quit').addEventListener('click', () => { location.href = location.pathname; });
$('opt-sens').addEventListener('input', e => { S.sens = 0.0008 + e.target.value / 100 * 0.004; saveSettings(); });
$('opt-vol').addEventListener('input', e => { Sound.setVolume(e.target.value / 100); saveSettings(); });
$('opt-music').addEventListener('change', e => { Sound.setMusic(e.target.checked); saveSettings(); });
$('opt-voice').addEventListener('change', e => { Sound.setVoice(e.target.checked); saveSettings(); });
function saveSettings() { try { localStorage.setItem('halcyon.settings', JSON.stringify({ sens: $('opt-sens').value, vol: $('opt-vol').value, music: $('opt-music').checked, voice: $('opt-voice').checked })); } catch (e) { } }
function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem('halcyon.settings') || 'null'); if (!s) return;
    $('opt-sens').value = s.sens; $('opt-vol').value = s.vol; $('opt-music').checked = s.music; $('opt-voice').checked = s.voice;
    S.sens = 0.0008 + s.sens / 100 * 0.004; Sound.setVolume(s.vol / 100); Sound.setMusic(s.music); Sound.setVoice(s.voice);
  } catch (e) { }
}

function startGame(fromSave) {
  Sound.init();
  let idx = 0, snap = null;
  if (fromSave) { try { const s = JSON.parse(localStorage.getItem('halcyon.save')); idx = s.level; snap = s.snap; } catch (e) { } }
  const dbg = parseInt(PARAMS.get('level'), 10); if (dbg >= 1 && dbg <= LEVELS.length) idx = dbg - 1;
  loadLevel(idx, snap);
  showCard('intro');
}
$('btn-new').addEventListener('click', () => startGame(false));
$('btn-continue').addEventListener('click', () => startGame(true));

// ================================================================= BOOT
function boot() {
  buildTextures();
  Engine.init($('view'));
  loadSettings();
  loadLevel(0, null);
  S.state = 'title';
  S.cam = { x: 7.5, y: 6.5, a: 0 };
  try { if (localStorage.getItem('halcyon.save')) $('btn-continue').classList.remove('hidden'); } catch (e) { }
  showScreen('title');
  let last = performance.now();
  function frame(ts) {
    const dt = Math.min(0.05, (ts - last) / 1000); last = ts;
    update(dt); updateTally(dt);
    if (P) { Sound.listener.x = P.x; Sound.listener.y = P.y; Sound.listener.a = P.a; }
    draw();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  window.__S = S;
}
boot();
