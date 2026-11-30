// =====================================================================
//  HALCYON DEEP: WebGL renderer (Three.js)
//  Real 3D walls, doors and models; PBR materials with normal maps,
//  image-based reflections, HDR bloom, ACES tone mapping, MSAA,
//  dynamic point lights and particle effects. Game logic stays in game.js.
// =====================================================================
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const WH = 1.3;            // wall height in world units (1 cell = 1 unit)
const TRES = 512;          // surface texture resolution
let renderer, composer, scene, camera, vscene, vcam, bloomPass, canvas, hemi, vhemi;
let W = 1280, H = 720;
let L = null, levelGroup = null, wallGroup = null, doorMeshes = [], movingMesh = null, movingTex = -1;
let lastT = 0, lastYaw = 0, yawVel = 0;
const ents = new Map();
const S3 = { staticPool: [], dynPool: [], lightPickT: 0 };
let maxAniso = 8;

// ------------------------------------------------------------ setup
function init(c) {
  canvas = c;
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  maxAniso = renderer.capabilities.getMaxAnisotropy();

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.03, 80);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.45;
  hemi = new THREE.HemisphereLight(0xffffff, 0x404040, 1.0);
  scene.add(hemi);
  for (let i = 0; i < 8; i++) { const l = new THREE.PointLight(0xffffff, 0, 6, 1.4); scene.add(l); S3.staticPool.push(l); }
  for (let i = 0; i < 5; i++) { const l = new THREE.PointLight(0xffffff, 0, 6, 1.4); scene.add(l); S3.dynPool.push(l); }

  vscene = new THREE.Scene();
  vscene.environment = scene.environment; vscene.environmentIntensity = 0.6;
  vcam = new THREE.PerspectiveCamera(52, 16 / 9, 0.01, 5);
  vhemi = new THREE.HemisphereLight(0xffffff, 0x303030, 1.3); vscene.add(vhemi);
  const vdir = new THREE.DirectionalLight(0xffffff, 1.6); vdir.position.set(-1, 2, 1); vscene.add(vdir);
  VM.flashLight = new THREE.PointLight(0x9fe8ff, 0, 1.5, 1.5); VM.flashLight.position.set(0.1, -0.05, -0.6); vscene.add(VM.flashLight);
  buildViewModels();

  const rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 });
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const vp = new RenderPass(vscene, vcam); vp.clear = false; vp.clearDepth = true; composer.addPass(vp);
  bloomPass = new UnrealBloomPass(new THREE.Vector2(W, H), 0.55, 0.55, 1.0);
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());
  FX.init();
  resize();
}
function resize() {
  const r = canvas.getBoundingClientRect();
  W = Math.max(320, Math.round(r.width)); H = Math.max(200, Math.round(r.height));
  renderer.setSize(W, H, false);
  composer.setSize(W, H);
  camera.aspect = vcam.aspect = W / H;
  camera.updateProjectionMatrix(); vcam.updateProjectionMatrix();
}

// ---------------------------------------------------- textures (hi-res)
function srgb(r, g, b) { return new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace); }
function genSurface(drawFn, seed, normalK = 2.2) {
  const c = mkCanvas(TRES, TRES), e = mkCanvas(TRES, TRES);
  const cx = c.getContext('2d', { willReadFrequently: true }), ex = e.getContext('2d', { willReadFrequently: true });
  ex.fillStyle = '#000'; ex.fillRect(0, 0, TRES, TRES);
  const k = TRES / 64;
  cx.save(); ex.save(); cx.scale(k, k); ex.scale(k, k);
  drawFn(cx, ex, RNG(seed), 64, 64);
  cx.restore(); ex.restore();
  const cd = cx.getImageData(0, 0, TRES, TRES).data, ed = ex.getImageData(0, 0, TRES, TRES).data;
  // emissive = colour masked by glow
  const emc = mkCanvas(TRES, TRES), emx = emc.getContext('2d'), eid = emx.createImageData(TRES, TRES);
  let anyEm = false;
  for (let i = 0; i < TRES * TRES; i++) {
    const m = ed[i * 4] / 255; if (m > 0.04) anyEm = true;
    eid.data[i * 4] = cd[i * 4] * m; eid.data[i * 4 + 1] = cd[i * 4 + 1] * m; eid.data[i * 4 + 2] = cd[i * 4 + 2] * m; eid.data[i * 4 + 3] = 255;
  }
  emx.putImageData(eid, 0, 0);
  // normal map from luminance (height)
  const N = TRES, lum = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) lum[i] = (cd[i * 4] * 0.3 + cd[i * 4 + 1] * 0.59 + cd[i * 4 + 2] * 0.11) / 255;
  const nc = mkCanvas(N, N), nx = nc.getContext('2d'), nid = nx.createImageData(N, N), nd = nid.data;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const xl = (x - 1 + N) % N, xr = (x + 1) % N, yu = (y - 1 + N) % N, yd = (y + 1) % N;
    const dx = lum[y * N + xr] - lum[y * N + xl], dy = lum[yd * N + x] - lum[yu * N + x];
    let vx = -dx * normalK, vy = dy * normalK, vz = 1; const l = Math.hypot(vx, vy, vz); vx /= l; vy /= l; vz /= l;
    const o = (y * N + x) * 4; nd[o] = (vx * 0.5 + 0.5) * 255; nd[o + 1] = (vy * 0.5 + 0.5) * 255; nd[o + 2] = (vz * 0.5 + 0.5) * 255; nd[o + 3] = 255;
  }
  nx.putImageData(nid, 0, 0);
  const mk = (cv, color) => { const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = maxAniso; if (color) t.colorSpace = THREE.SRGBColorSpace; return t; };
  return { map: mk(c, true), normalMap: mk(nc, false), emissiveMap: anyEm ? mk(emc, true) : null };
}
const WALL_DEFS = {
  1: [() => steelWall('#a9b6c6'), 0.45, 0.45], 2: [() => neonWall('#7a88a2', 'rgb(60,220,255)'), 0.4, 0.4, 2.4], 3: [() => circuitWall, 0.5, 0.3, 2],
  4: [() => pipesWall, 0.4, 0.55], 5: [() => windowWall, 0.15, 0.3, 1.6], 6: [() => warnWall('#a8786a'), 0.5, 0.35, 2.4], 7: [() => serverWall, 0.35, 0.5, 2.2],
  8: [() => labWall, 0.25, 0.05], 9: [() => infestedWall('#8aa08c'), 0.7, 0.2, 2.2], 10: [() => terminalWall, 0.3, 0.3, 2], 11: [() => exitWall, 0.35, 0.5, 2.4],
  12: [() => doorTex('rgb(220,240,255)'), 0.35, 0.55, 2], 13: [() => doorTex('rgb(255,40,60)'), 0.35, 0.55, 2.4], 14: [() => doorTex('rgb(60,140,255)'), 0.35, 0.55, 2.4],
  15: [() => jambWall, 0.45, 0.4], 16: [() => coreWall, 0.4, 0.4, 2.6], 17: [() => steelWall('#a4c0a0'), 0.45, 0.45], 18: [() => steelWall('#cdb08a'), 0.45, 0.45], 19: [() => steelWall('#a896c2'), 0.45, 0.45],
};
const matCache = new Map();
function wallMat(id) {
  if (matCache.has(id)) return matCache.get(id);
  const base = id & 31, d = WALL_DEFS[base] || WALL_DEFS[1], fn = d[0]();
  const draw = id >= 32 ? (c, e, R) => { fn(c, e, R); c.strokeStyle = 'rgba(0,0,0,0.35)'; c.lineWidth = 0.7; c.strokeRect(0.4, 0.4, 63.2, 63.2); } : fn;
  const s = genSurface(draw, 1000 + id);
  const m = new THREE.MeshStandardMaterial({ map: s.map, normalMap: s.normalMap, roughness: d[1], metalness: d[2], vertexColors: true });
  if (s.emissiveMap) { m.emissive = new THREE.Color(0xffffff); m.emissiveMap = s.emissiveMap; m.emissiveIntensity = d[3] || 1.8; m.userData.baseEm = m.emissiveIntensity; }
  m.userData.base = base;
  matCache.set(id, m); return m;
}
const FLOORS = { grate: () => floorGrate, tile: () => floorTile('#a39c92'), organic: () => floorOrganic, hex: () => floorHex };
const CEILS = { panel: () => ceilPanel('#bcc4ce'), dark: () => ceilDark, red: () => ceilPanel('#ccb0a0') };
const flatCache = new Map();
function flatMat(kind, name, rough, metal) {
  const key = kind + name; if (flatCache.has(key)) return flatCache.get(key);
  const s = genSurface((kind === 'f' ? FLOORS : CEILS)[name](), 2000 + key.length * 7 + name.charCodeAt(0), 1.8);
  const m = new THREE.MeshStandardMaterial({ map: s.map, normalMap: s.normalMap, roughness: rough, metalness: metal });
  if (s.emissiveMap) { m.emissive = new THREE.Color(0xffffff); m.emissiveMap = s.emissiveMap; m.emissiveIntensity = 1.6; }
  flatCache.set(key, m); return m;
}
function canvasTex(size, fn) { const c = mkCanvas(size, size); fn(c.getContext('2d'), size); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
const dotTex = canvasTex(64, (c, s) => { const g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,255,255,0.7)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, s, s); });
const fireTex = canvasTex(128, (c, s) => { const g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); g.addColorStop(0, 'rgba(255,255,230,1)'); g.addColorStop(0.25, 'rgba(255,200,80,0.95)'); g.addColorStop(0.6, 'rgba(255,90,20,0.55)'); g.addColorStop(1, 'rgba(120,20,0,0)'); c.fillStyle = g; c.fillRect(0, 0, s, s); });
const smokeTex = canvasTex(128, (c, s) => { const R = RNG(9); for (let i = 0; i < 14; i++) { const x = s / 2 + (R() - 0.5) * s * 0.4, y = s / 2 + (R() - 0.5) * s * 0.4, r = s * (0.15 + R() * 0.2); const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(200,200,205,0.35)'); g.addColorStop(1, 'rgba(200,200,205,0)'); c.fillStyle = g; c.fillRect(0, 0, s, s); } });
const starTex = canvasTex(128, (c, s) => { c.translate(s / 2, s / 2); for (let i = 0; i < 6; i++) { c.rotate(Math.PI / 3); const g = c.createLinearGradient(0, 0, s / 2, 0); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.beginPath(); c.moveTo(0, -s * 0.05); c.lineTo(s / 2, 0); c.lineTo(0, s * 0.05); c.fill(); } const g = c.createRadialGradient(0, 0, 0, 0, 0, s * 0.3); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(-s / 2, -s / 2, s, s); });
const crateTex = canvasTex(256, (c, s) => {
  const k = s / 64; c.scale(k, k);
  const g = c.createLinearGradient(0, 0, 64, 64); g.addColorStop(0, '#7a8494'); g.addColorStop(1, '#5a6270'); c.fillStyle = g; c.fillRect(0, 0, 64, 64);
  c.fillStyle = '#3a404a'; c.fillRect(0, 0, 64, 5); c.fillRect(0, 59, 64, 5); c.fillRect(0, 0, 5, 64); c.fillRect(59, 0, 5, 64);
  c.strokeStyle = '#3a404a'; c.lineWidth = 4; c.beginPath(); c.moveTo(5, 5); c.lineTo(59, 59); c.moveTo(59, 5); c.lineTo(5, 59); c.stroke();
  c.fillStyle = '#e8b81a'; c.fillRect(20, 26, 24, 12); c.fillStyle = '#111'; c.fillRect(23, 29, 18, 6);
  for (const [x, y] of [[2, 2], [60, 2], [2, 60], [60, 60]]) rivet(c, x - 1, y - 1);
});
const barrelTex = canvasTex(256, (c, s) => {
  const k = s / 64; c.scale(k, k);
  c.fillStyle = '#2f6fb8'; c.fillRect(0, 0, 64, 64);
  c.fillStyle = '#e8b81a'; c.fillRect(0, 22, 64, 18); c.fillStyle = '#111'; for (let x = -10; x < 70; x += 10) { c.beginPath(); c.moveTo(x, 40); c.lineTo(x + 5, 40); c.lineTo(x + 13, 22); c.lineTo(x + 8, 22); c.fill(); }
  c.fillStyle = '#1d4a80'; c.fillRect(0, 10, 64, 3); c.fillRect(0, 50, 64, 3);
  c.fillStyle = 'rgba(255,255,255,0.8)'; c.font = 'bold 7px sans-serif'; c.fillText('VOLATILE', 16, 48);
});

// -------------------------------------------------------------- level
function disposeTree(o) { o.traverse(n => { if (n.geometry) n.geometry.dispose(); if (n.material && n.userData.own) (Array.isArray(n.material) ? n.material : [n.material]).forEach(m => m.dispose()); }); }
function setLevel(lv) {
  if (lv === L && levelGroup) { buildWalls(); return; }
  L = lv;
  if (levelGroup) { scene.remove(levelGroup); disposeTree(levelGroup); }
  for (const [, rec] of ents) if (rec) disposeTree(rec.obj);
  ents.clear(); FX.clear();
  levelGroup = new THREE.Group(); scene.add(levelGroup);
  const fog = srgb(L.fog[0], L.fog[1], L.fog[2]);
  scene.fog = new THREE.Fog(fog, 2.5, 1.7 / L.fogDensity);
  scene.background = fog;
  const a = L.ambient;
  hemi.color.setRGB(a[0], a[1], a[2]); hemi.groundColor.setRGB(a[0] * 0.35, a[1] * 0.35, a[2] * 0.35); hemi.intensity = 1.25;
  vhemi.color.setRGB(Math.min(1, a[0] + 0.15), Math.min(1, a[1] + 0.15), Math.min(1, a[2] + 0.15));
  const fm = flatMat('f', L.def.floor, 0.55, 0.35), cm = flatMat('c', L.def.ceil, 0.6, 0.2);
  fm.map.repeat.set(L.w, L.h); fm.normalMap.repeat.set(L.w, L.h); if (fm.emissiveMap) fm.emissiveMap.repeat.set(L.w, L.h);
  cm.map.repeat.set(L.w, L.h); cm.normalMap.repeat.set(L.w, L.h); if (cm.emissiveMap) cm.emissiveMap.repeat.set(L.w, L.h);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(L.w, L.h), fm); floor.rotation.x = -Math.PI / 2; floor.position.set(L.w / 2, 0, L.h / 2);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(L.w, L.h), cm); ceil.rotation.x = Math.PI / 2; ceil.position.set(L.w / 2, WH, L.h / 2);
  levelGroup.add(floor, ceil);
  doorMeshes = L.doors.map(D => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(1, WH, 0.09), wallMat(D.tex));
    if (D.axis === 0) m.rotation.y = Math.PI / 2;
    levelGroup.add(m); return m;
  });
  movingMesh = null; movingTex = -1;
  S3.lights = L.lights.filter(l => l.i >= 0.45 || l.rad >= 3);
  S3.lightPickT = 0;
  buildWalls();
}
function buildWalls() {
  if (wallGroup) { levelGroup.remove(wallGroup); disposeTree(wallGroup); }
  wallGroup = new THREE.Group(); levelGroup.add(wallGroup);
  const buckets = new Map();
  const { w, h, map, doorAt } = L;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const t = map[y * w + x]; if (!t) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const ni = ny * w + nx; if (map[ni] > 0) continue;
      const tex = doorAt[ni] >= 0 ? 15 : t;
      let b = buckets.get(tex); if (!b) { b = { p: [], n: [], u: [], c: [] }; buckets.set(tex, b); }
      const cx = x + 0.5 + dx * 0.5, cz = y + 0.5 + dy * 0.5, rx = dy * 0.5, rz = -dx * 0.5;
      const BL = [cx - rx, 0, cz - rz], BR = [cx + rx, 0, cz + rz], TR = [cx + rx, WH, cz + rz], TL = [cx - rx, WH, cz - rz];
      for (const v of [BL, BR, TR, BL, TR, TL]) { b.p.push(...v); b.n.push(dx, 0, dy); }
      b.u.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
      const lo = 0.62, hi = 1.0;
      b.c.push(lo, lo, lo, lo, lo, lo, hi, hi, hi, lo, lo, lo, hi, hi, hi, hi, hi, hi);
    }
  }
  for (const [tex, b] of buckets) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(b.u, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3));
    g.computeTangents && null;
    wallGroup.add(new THREE.Mesh(g, wallMat(tex)));
  }
}

// ------------------------------------------------------------- models
const G = {
  sphere: new THREE.SphereGeometry(1, 32, 20), box: new THREE.BoxGeometry(1, 1, 1), cyl: new THREE.CylinderGeometry(1, 1, 1, 28),
  cone: new THREE.ConeGeometry(1, 1, 20), torus: new THREE.TorusGeometry(1, 0.12, 12, 40), oct: new THREE.OctahedronGeometry(1, 0), circle: new THREE.CircleGeometry(1, 40),
};
const capCache = new Map();
function capsule(r, l) { const k = r + ':' + l; if (!capCache.has(k)) capCache.set(k, new THREE.CapsuleGeometry(r, l, 6, 18)); return capCache.get(k); }
function std(color, rough = 0.5, metal = 0.2, extra) { const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra }); return m; }
function glow(color, k = 2.5) { return new THREE.MeshStandardMaterial({ color: 0x000000, emissive: color, emissiveIntensity: k, roughness: 1 }); }
function part(geo, mat, s, p, r, parent) {
  const m = new THREE.Mesh(geo, mat); m.userData.own = true;
  if (s) m.scale.set(s[0], s[1], s[2]); if (p) m.position.set(p[0], p[1], p[2]); if (r) m.rotation.set(r[0], r[1], r[2]);
  if (parent) parent.add(m); return m;
}
function grp(p, parent) { const g = new THREE.Group(); if (p) g.position.set(p[0], p[1], p[2]); if (parent) parent.add(g); return g; }
function decal(color, r, parent, opacity = 0.9) {
  const m = new THREE.Mesh(G.circle, new THREE.MeshStandardMaterial({ color, roughness: 0.2, metalness: 0, transparent: true, opacity, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false }));
  m.userData.own = true; m.rotation.x = -Math.PI / 2; m.position.y = 0.004; m.scale.set(r, r, r); parent.add(m); return m;
}

function limbPair(root, side, hipX, thighL, shinL, r, mat, jointMat) {
  const thigh = grp([side * hipX, 0, 0], root);
  part(capsule(r, thighL), mat, null, [0, -thighL / 2, 0], null, thigh);
  const knee = grp([0, -thighL, 0], thigh);
  part(G.sphere, jointMat, [r * 1.05, r * 1.05, r * 1.05], null, null, knee);
  part(capsule(r * 0.9, shinL), mat, null, [0, -shinL / 2, 0], null, knee);
  part(G.box, jointMat, [r * 2.4, r * 1.2, r * 3.6], [0, -shinL - r * 0.4, r * 0.6], null, knee);
  return { thigh, knee };
}
function armPair(parent, side, x, y, upL, foreL, r, mat, jointMat) {
  const sh = grp([side * x, y, 0], parent);
  part(capsule(r, upL), mat, null, [0, -upL / 2, 0], null, sh);
  const el = grp([0, -upL, 0], sh);
  part(G.sphere, jointMat, [r, r, r], null, null, el);
  part(capsule(r * 0.9, foreL), mat, null, [0, -foreL / 2, 0], null, el);
  const hand = grp([0, -foreL, 0], el);
  return { sh, el, hand };
}

function makeSentry() {
  const armor = std(0xe9eef4, 0.32, 0.35), dark = std(0x2a2f37, 0.5, 0.7), visor = glow(0x5ff0ff, 3.2), chestL = glow(0x4dc8ff, 2.5);
  const root = grp(); const hips = grp([0, 0.52, 0], root);
  part(G.box, dark, [0.26, 0.1, 0.16], null, null, hips);
  const legs = [-1, 1].map(s => limbPair(hips, s, 0.08, 0.24, 0.24, 0.055, armor, dark));
  const torso = grp([0, 0.04, 0], hips);
  part(capsule(0.09, 0.1), dark, null, [0, 0.1, 0], null, torso);
  part(G.box, armor, [0.36, 0.26, 0.21], [0, 0.29, 0], null, torso);
  part(G.box, chestL, [0.18, 0.025, 0.01], [0, 0.31, 0.107], null, torso);
  part(G.box, std(0xd23a3a, 0.4, 0.2), [0.05, 0.035, 0.01], [-0.11, 0.37, 0.107], null, torso);
  for (const s of [-1, 1]) part(G.sphere, armor, [0.085, 0.07, 0.085], [s * 0.2, 0.39, 0], null, torso);
  const arms = [-1, 1].map(s => armPair(torso, s, 0.21, 0.37, 0.18, 0.17, 0.042, armor, dark));
  const head = grp([0, 0.47, 0], torso);
  part(capsule(0.03, 0.04), dark, null, [0, 0.01, 0], null, head);
  part(G.sphere, armor, [0.105, 0.12, 0.115], [0, 0.11, 0], null, head);
  part(G.box, dark, [0.17, 0.055, 0.06], [0, 0.11, 0.08], null, head);
  part(G.box, visor, [0.15, 0.025, 0.01], [0, 0.11, 0.112], null, head);
  const rifle = grp([0, 0, 0], arms[1].hand);
  part(G.box, dark, [0.05, 0.07, 0.42], [0, 0, 0.12], null, rifle);
  part(G.cyl, dark, [0.018, 0.12, 0.018], [0, 0.01, 0.38], [Math.PI / 2, 0, 0], rifle);
  part(G.box, glow(0xff4040, 2), [0.052, 0.012, 0.1], [0, 0.03, 0.05], null, rifle);
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: starTex, color: 0xffe0a0, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  flash.position.set(0, 0.01, 0.48); flash.scale.set(0.35, 0.35, 0.35); flash.visible = false; rifle.add(flash);
  return { root, hips, torso, legs, arms, head, rifle, flash, bodyMats: [armor, dark], eyes: [visor], type: 'sentry' };
}
function makeMutant() {
  const suit = std(0xe0782a, 0.75, 0.0), skin = std(0x76a84c, 0.55, 0.0), dark = std(0x3a2a1c, 0.8, 0), bone = std(0xeee6c8, 0.4, 0);
  const eyeM = glow(0xfff36b, 4), spore = glow(0x9cff5a, 2.6);
  const root = grp(); const hips = grp([0, 0.5, 0], root);
  part(G.box, dark, [0.24, 0.08, 0.15], null, null, hips);
  const legs = [-1, 1].map(s => limbPair(hips, s, 0.075, 0.23, 0.24, 0.058, suit, dark));
  const torso = grp([0, 0.03, 0], hips); torso.rotation.x = 0.38;
  part(capsule(0.13, 0.18), suit, [1.15, 1, 0.85], [0, 0.2, 0], null, torso);
  part(G.sphere, skin, [0.05, 0.06, 0.03], [0.07, 0.22, 0.1], null, torso);
  part(G.box, std(0xdddddd, 0.6, 0), [0.07, 0.035, 0.01], [-0.06, 0.28, 0.11], null, torso);
  for (const [x, y, z, r] of [[0.12, 0.36, -0.04, 0.05], [-0.06, 0.18, -0.11, 0.04], [0.02, 0.32, -0.1, 0.035]]) part(G.sphere, spore, [r, r, r], [x, y, z], null, torso);
  const arms = [-1, 1].map(s => armPair(torso, s, 0.18, 0.33, 0.2, 0.2, 0.04, skin, skin));
  for (const a of arms) for (let i = -1; i <= 1; i++) part(G.cone, bone, [0.012, 0.08, 0.012], [i * 0.02, -0.03, 0.02], [Math.PI, 0, 0], a.hand);
  const head = grp([0, 0.42, 0.02], torso);
  part(G.sphere, skin, [0.1, 0.115, 0.1], [0, 0.06, 0.01], null, head);
  part(G.sphere, skin, [0.04, 0.04, 0.04], [-0.06, 0.13, -0.01], null, head);
  for (const s of [-1, 1]) part(G.sphere, eyeM, [0.022, 0.018, 0.012], [s * 0.04, 0.075, 0.095], null, head);
  part(G.box, std(0x1a0d08, 0.9, 0), [0.07, 0.02, 0.02], [0, 0.015, 0.095], null, head);
  return { root, hips, torso, legs, arms, head, bodyMats: [suit, skin], eyes: [eyeM], type: 'mutant' };
}
function makeDrone() {
  const metal = std(0xc0cad6, 0.25, 0.8), dark = std(0x20262f, 0.4, 0.7), eye = glow(0xff2a2a, 4), blue = glow(0x5ac8ff, 3);
  const root = grp(); const body = grp([0, 0, 0], root);
  part(G.sphere, metal, [0.19, 0.19, 0.19], null, null, body);
  part(G.torus, dark, [0.19, 0.19, 0.19], null, [Math.PI / 2, 0, 0], body);
  part(G.cyl, dark, [0.1, 0.05, 0.1], [0, 0, 0.16], [Math.PI / 2, 0, 0], body);
  part(G.sphere, eye, [0.065, 0.065, 0.03], [0, 0, 0.19], null, body);
  const fins = [-1, 1].map(s => { const f = grp([s * 0.18, 0, 0], body); part(G.box, dark, [0.22, 0.018, 0.13], [s * 0.1, 0, 0], null, f); part(G.box, blue, [0.03, 0.02, 0.04], [s * 0.2, 0, 0.04], null, f); return f; });
  part(G.cyl, metal, [0.006, 0.12, 0.006], [0.03, 0.22, 0], [0, 0, -0.2], body);
  part(G.sphere, glow(0x60ff80, 3), [0.018, 0.018, 0.018], [0.045, 0.28, 0], null, body);
  part(G.cone, blue, [0.06, 0.1, 0.06], [0, -0.21, 0], [Math.PI, 0, 0], body);
  return { root, body, fins, bodyMats: [metal, dark], eyes: [eye], type: 'drone' };
}
function makeBoss() {
  const metal = std(0x5a6170, 0.3, 0.85), dark = std(0x1b1e24, 0.45, 0.8), eye = glow(0xff2030, 5), ring = glow(0xff3a4a, 2.5), hot = glow(0xffa030, 0.6);
  const root = grp(); const body = grp([0, 0.95, 0], root);
  part(G.sphere, metal, [0.45, 0.4, 0.42], null, null, body);
  part(G.torus, dark, [0.43, 0.43, 0.43], null, [Math.PI / 2, 0, 0], body);
  part(G.cyl, dark, [0.2, 0.08, 0.2], [0, 0, 0.36], [Math.PI / 2, 0, 0], body);
  part(G.sphere, eye, [0.15, 0.15, 0.08], [0, 0, 0.41], null, body);
  part(G.torus, ring, [0.19, 0.19, 0.19], [0, 0, 0.4], null, body);
  for (const s of [-1, 1]) { part(G.cyl, metal, [0.008, 0.25, 0.008], [s * 0.15, 0.48, 0], [0, 0, s * 0.3], body); part(G.sphere, glow(0xff3030, 3), [0.025, 0.025, 0.025], [s * 0.19, 0.6, 0], null, body); }
  const cannons = [-1, 1].map(s => { const c = grp([s * 0.52, -0.05, 0.05], body); part(G.box, dark, [0.18, 0.22, 0.45], null, null, c); part(G.cyl, metal, [0.06, 0.18, 0.06], [0, 0, 0.3], [Math.PI / 2, 0, 0], c); const m = part(G.sphere, hot, [0.05, 0.05, 0.02], [0, 0, 0.4], null, c); return { c, m }; });
  const legs = [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([sx, sz]) => {
    const hip = grp([sx * 0.3, 0.85, sz * 0.25], root); hip.rotation.y = Math.atan2(sx, sz);
    const up = grp(null, hip); part(G.cyl, dark, [0.045, 0.5, 0.045], [0, 0.12, 0.22], [1.1, 0, 0], up);
    const knee = grp([0, 0.33, 0.44], up); part(G.sphere, metal, [0.07, 0.07, 0.07], null, null, knee); part(G.sphere, glow(0xff3a3a, 2), [0.02, 0.02, 0.02], [0, 0.06, 0.03], null, knee);
    part(G.cyl, metal, [0.035, 1.18, 0.035], [0, -0.57, 0.12], [-0.2, 0, 0], knee);
    return { up, phase: sx * sz > 0 ? 0 : Math.PI };
  });
  return { root, body, cannons, legs, bodyMats: [metal, dark], eyes: [eye, ring], hot, type: 'boss' };
}

function itemModel(kind) {
  const root = grp(); const spin = grp(null, root); let y = 0.12, spinning = true, light = null;
  switch (kind) {
    case 'medkit': case 'medkitS': {
      const s = kind === 'medkit' ? 1 : 0.7;
      part(G.box, std(0xf2f4f6, 0.35, 0.05), [0.3 * s, 0.18 * s, 0.22 * s], null, null, spin);
      const r = glow(0xff2a2a, 2.2);
      part(G.box, r, [0.06 * s, 0.006, 0.17 * s], [0, 0.09 * s, 0], null, spin); part(G.box, r, [0.17 * s, 0.006, 0.06 * s], [0, 0.09 * s, 0], null, spin);
      part(G.box, r, [0.05 * s, 0.13 * s, 0.006], [0, 0, 0.11 * s], null, spin); part(G.box, r, [0.13 * s, 0.05 * s, 0.006], [0, 0, 0.11 * s], null, spin);
      part(G.box, std(0x50555c, 0.4, 0.7), [0.09 * s, 0.03 * s, 0.03 * s], [0, 0.11 * s, 0], null, spin); y = 0.1 * s; break;
    }
    case 'ammo': case 'ammoS': {
      const n = kind === 'ammo' ? 2 : 1;
      for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * 0.13; part(G.cyl, std(0x6a7484, 0.3, 0.8), [0.055, 0.26, 0.055], [x, 0, 0], null, spin); part(G.cyl, glow(0x3ae0ff, 3), [0.058, 0.07, 0.058], [x, 0.02, 0], null, spin); part(G.cyl, std(0xcccccc, 0.3, 0.9), [0.03, 0.03, 0.03], [x, 0.14, 0], null, spin); }
      y = 0.13; break;
    }
    case 'keyRed': case 'keyBlue': {
      const col = kind === 'keyRed' ? 0xff3040 : 0x3a8cff;
      part(G.box, std(0xeef0f4, 0.3, 0.1), [0.2, 0.13, 0.012], null, null, spin);
      part(G.box, glow(col, 3.5), [0.202, 0.035, 0.014], [0, 0.03, 0], null, spin);
      part(G.box, std(0xc8a040, 0.3, 0.9), [0.04, 0.03, 0.016], [-0.05, -0.025, 0], null, spin);
      y = 0.45; break;
    }
    case 'rifle': { const m = rifleModel(); m.scale.setScalar(1.3); m.rotation.y = Math.PI / 2; spin.add(m); y = 0.25; break; }
    case 'crystal': {
      part(G.oct, std(0xc87aff, 0.1, 0.3, { emissive: 0x9a3aff, emissiveIntensity: 1.6, transparent: true, opacity: 0.92 }), [0.09, 0.15, 0.09], null, null, spin);
      part(G.oct, glow(0xffffff, 2), [0.03, 0.05, 0.03], null, null, spin); y = 0.38; break;
    }
    case 'overcharge': {
      part(G.sphere, std(0xffd040, 0.1, 0.2, { emissive: 0xffb020, emissiveIntensity: 2.6 }), [0.11, 0.11, 0.11], null, null, spin);
      part(G.torus, std(0x707780, 0.3, 0.9), [0.15, 0.15, 0.15], null, [Math.PI / 2, 0, 0], spin);
      part(G.torus, std(0x707780, 0.3, 0.9), [0.15, 0.15, 0.15], null, null, spin); y = 0.4; break;
    }
    case 'datapad': {
      part(G.box, std(0x20242a, 0.4, 0.5), [0.2, 0.015, 0.14], null, null, spin);
      part(G.box, glow(0x3dff8a, 2.2), [0.17, 0.003, 0.1], [0, 0.009, 0], null, spin);
      spin.rotation.x = -0.25; spinning = false; y = 0.03; break;
    }
  }
  root.userData.baseY = y;
  return { root, spin, spinning, type: 'item' };
}
function decorModel(kind) {
  const root = grp(); const r = { root, type: 'decor' };
  switch (kind) {
    case 'lamp':
      part(G.box, std(0x5a616c, 0.4, 0.7), [0.55, 0.05, 0.22], [0, WH - 0.03, 0], null, root);
      part(G.box, glow(0xfff4e0, 4), [0.5, 0.012, 0.17], [0, WH - 0.06, 0], null, root); break;
    case 'cryo': case 'plant': {
      const liquid = kind === 'cryo' ? 0x2ad0ff : 0x5aff4a;
      part(G.cyl, std(0x4a515c, 0.35, 0.8), [0.3, 0.12, 0.3], [0, 0.06, 0], null, root);
      part(G.cyl, std(0x4a515c, 0.35, 0.8), [0.3, 0.12, 0.3], [0, WH - 0.06, 0], null, root);
      part(G.cyl, std(liquid, 0.2, 0, { emissive: liquid, emissiveIntensity: 0.9, transparent: true, opacity: 0.55 }), [0.24, WH - 0.24, 0.24], [0, WH / 2, 0], null, root);
      part(G.cyl, std(0xffffff, 0.05, 0, { transparent: true, opacity: 0.18, envMapIntensity: 2 }), [0.27, WH - 0.24, 0.27], [0, WH / 2, 0], null, root);
      if (kind === 'cryo') { const fig = std(0x0a2a38, 0.6, 0); part(capsule(0.07, 0.4), fig, null, [0, 0.55, 0], null, root); part(G.sphere, fig, [0.07, 0.08, 0.07], [0, 0.9, 0], null, root); }
      else { const leaf = std(0x2a9a1a, 0.6, 0); part(G.cyl, std(0x1a5a14, 0.6, 0), [0.01, 0.9, 0.01], [0, 0.6, 0], null, root); for (let i = 0; i < 9; i++) part(G.sphere, leaf, [0.08, 0.015, 0.035], [Math.cos(i * 2.4) * 0.07, 0.25 + i * 0.09, Math.sin(i * 2.4) * 0.07], [0, i * 2.4, 0.3], root); }
      break;
    }
    case 'crate': {
      const m = new THREE.MeshStandardMaterial({ map: crateTex, roughness: 0.55, metalness: 0.5 });
      part(G.box, m, [0.75, 0.75, 0.75], [0, 0.375, 0], [0, 0.1, 0], root); break;
    }
    case 'corpse': {
      decal(0x5a0e0e, 0.45, root);
      const suit = std(0x3a5a8a, 0.8, 0), sk = std(0xc89a7a, 0.6, 0);
      part(capsule(0.1, 0.4), suit, null, [0, 0.1, 0], [Math.PI / 2, 0, 0.3], root);
      part(G.sphere, sk, [0.09, 0.09, 0.09], [0.1, 0.09, 0.32], null, root);
      part(capsule(0.04, 0.3), suit, null, [-0.18, 0.05, -0.05], [Math.PI / 2, 0, 1.2], root); break;
    }
    case 'scorch': decal(0x0a0808, 0.7, root, 0.85); break;
  }
  return r;
}
function barrelModel() {
  const root = grp();
  part(G.cyl, new THREE.MeshStandardMaterial({ map: barrelTex, roughness: 0.4, metalness: 0.5 }), [0.25, 0.75, 0.25], [0, 0.375, 0], null, root);
  part(G.cyl, std(0x8a96a6, 0.3, 0.9), [0.26, 0.02, 0.26], [0, 0.75, 0], null, root);
  part(G.cyl, glow(0xff6a30, 2), [0.04, 0.02, 0.04], [0.1, 0.765, 0], null, root);
  return { root, type: 'barrel' };
}
function projModel(e) {
  const root = grp();
  const col = new THREE.Color(e.col[0], e.col[1], e.col[2]);
  part(G.sphere, glow(col, 5), [e.scale * 0.16, e.scale * 0.16, e.scale * 0.16], null, null, root);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dotTex, color: col, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  s.scale.setScalar(e.scale * 1.3); root.add(s);
  return { root, type: 'proj' };
}

const ITEM_MODEL = { h: 'medkit', h2: 'medkitS', a: 'ammo', A: 'ammoS', r: 'keyRed', u: 'keyBlue', g: 'rifle', k: 'crystal', '^': 'overcharge', L: 'datapad' };
function createEnt(e) {
  let r = null;
  switch (e.kind) {
    case 'enemy': r = e.type === 'drone' ? makeDrone() : e.type === 'mutant' ? makeMutant() : e.type === 'sentry' ? makeSentry() : makeBoss(); break;
    case 'item': r = itemModel(ITEM_MODEL[e.item] || 'medkit'); break;
    case 'decor': r = decorModel(e.model); break;
    case 'barrel': r = barrelModel(); break;
    case 'proj': r = projModel(e); break;
    case 'fx': FX.spawn(e); return null;
    default: return null;
  }
  r.obj = r.root; r.obj.position.set(e.x, 0, e.y);
  if (r.root.userData.baseY !== undefined) r.obj.position.y = r.root.userData.baseY;
  return r;
}

const ease = t => t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t);
function faceTo(r, e, px, py, lerp) {
  const tgt = (e.state === 'idle') ? Math.atan2(Math.cos(e.face), Math.sin(e.face)) : Math.atan2(px - e.x, py - e.y);
  let d = tgt - r.root.rotation.y; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
  r.root.rotation.y += d * lerp;
}
function updateEnemy(r, e, dt, t, px, py) {
  r.root.position.x = e.x; r.root.position.z = e.y;
  const dead = e.state === 'dying' || e.state === 'dead';
  const fl = e.flash > 0 ? 3 : 0;
  for (const m of r.bodyMats) m.emissive.setRGB(fl, fl, fl);
  if (!dead) faceTo(r, e, px, py, Math.min(1, dt * 10));
  if (r.type === 'drone') {
    if (dead) {
      const k = e.state === 'dead' ? 1 : ease(e.t / 0.42);
      r.root.position.y = (1 - k) * 0.6 + 0.12; r.body.rotation.z = k * 1.2; r.body.rotation.x = k * 0.5;
      r.eyes[0].emissiveIntensity = 0.0;
      return;
    }
    r.root.position.y = (e.z || 0.3) * WH + 0.3;
    r.fins.forEach((f, i) => f.rotation.z = Math.sin(t * 9 + i) * 0.15 * (i ? -1 : 1));
    r.body.rotation.z = Math.sin(t * 2) * 0.08;
    r.eyes[0].emissiveIntensity = e.state === 'attack' ? 9 : e.state === 'pain' ? 0.5 : 4;
    return;
  }
  if (r.type === 'boss') {
    if (dead) { const k = e.state === 'dead' ? 1 : ease(e.t / 0.42); r.body.position.y = 0.95 - k * 0.65; r.body.rotation.z = k * 0.4; r.eyes.forEach(m => m.emissiveIntensity = 0); r.legs.forEach((l, i) => l.up.rotation.x = k * (0.8 + i * 0.1)); return; }
    const walking = e.state === 'chase';
    r.legs.forEach(l => { l.up.rotation.x = walking ? Math.max(0, Math.sin(e.walkT * 2.2 + l.phase)) * -0.35 : 0; });
    r.body.position.y = 0.95 + Math.sin(t * 2) * 0.02 + (walking ? Math.abs(Math.sin(e.walkT * 2.2)) * 0.03 : 0);
    const atk = e.state === 'attack';
    r.hot.emissiveIntensity = atk ? 6 : 0.6;
    r.eyes[0].emissiveIntensity = e.state === 'pain' ? 12 : atk ? 8 : 5;
    r.eyes[1].emissiveIntensity = 2 + Math.sin(t * 6) * 1;
    return;
  }
  // humanoids
  const H = r;
  if (dead) {
    const k = e.state === 'dead' ? 1 : ease(e.t / 0.42);
    H.root.rotation.x = -k * Math.PI / 2; H.root.position.y = k * 0.1;
    H.legs.forEach(l => { l.thigh.rotation.x = 0; l.knee.rotation.x = k * 0.3; });
    H.eyes.forEach(m => m.emissiveIntensity = (1 - k) * 3);
    if (H.flash) H.flash.visible = false;
    if (e.state === 'dead' && !H.pool) { H.pool = decal(H.type === 'mutant' ? 0x3e7a24 : 0x22262c, 0.4, scene, 0.85); H.pool.position.set(e.x, 0.004, e.y); H.poolOwner = true; levelGroup.add(H.pool); }
    return;
  }
  H.root.rotation.x = 0; H.root.position.y = 0;
  const ph = e.walkT * Math.PI;
  const moving = e.state === 'chase';
  const sw = moving ? Math.sin(ph) : 0;
  H.legs.forEach((l, i) => { const s = i ? -1 : 1; l.thigh.rotation.x = sw * 0.55 * s; l.knee.rotation.x = moving ? Math.max(0, Math.sin(ph + (i ? 0 : Math.PI))) * 0.7 : 0; });
  H.hips.position.y = (H.type === 'mutant' ? 0.5 : 0.52) + (moving ? Math.abs(Math.cos(ph)) * 0.02 : Math.sin(t * 2) * 0.004);
  H.torso.rotation.x = (H.type === 'mutant' ? 0.38 : 0) + (e.state === 'pain' ? -0.3 : 0);
  H.torso.rotation.z = H.type === 'mutant' && moving ? Math.sin(ph) * 0.1 : 0;
  if (H.type === 'sentry') {
    const aim = e.state === 'attack';
    H.arms[0].sh.rotation.set(aim ? -1.35 : -0.4 + sw * 0.2, 0, aim ? 0.35 : 0.08);
    H.arms[0].el.rotation.x = aim ? -0.3 : -0.9;
    H.arms[1].sh.rotation.set(aim ? -1.5 : -0.5, 0, aim ? -0.1 : -0.1);
    H.arms[1].el.rotation.x = aim ? 0 : -0.8;
    H.rifle.rotation.x = aim ? Math.PI / 2 - 0.05 : Math.PI / 2 + 0.3 - 0.8;
    const firing = aim && [0.45, 0.62, 0.79].some(s => e.t > s && e.t < s + 0.07);
    H.flash.visible = firing; if (firing) { H.flash.material.rotation = Math.random() * 6; H.flash.scale.setScalar(0.3 + Math.random() * 0.2); }
  } else {
    const atk = e.state === 'attack';
    const k = atk ? (e.t < 0.25 ? e.t / 0.25 : Math.max(0, 1 - (e.t - 0.25) / 0.2)) : 0;
    H.arms.forEach((a, i) => { a.sh.rotation.set(-0.3 - k * 2.4 + (moving ? sw * 0.4 * (i ? 1 : -1) : 0), 0, (i ? -1 : 1) * (0.25 + k * 0.2)); a.el.rotation.x = -0.6 + k * 0.4; });
    H.head.rotation.x = -0.3 + Math.sin(t * 3) * 0.05;
    H.eyes[0].emissiveIntensity = 4 + (atk ? 4 : 0);
  }
}

// ------------------------------------------------------------ effects
const FX = {
  max: 1600, sys: [], sprites: [],
  init() {
    for (const add of [true, false]) {
      const g = new THREE.BufferGeometry();
      const pos = new Float32Array(this.max * 3).fill(-999), col = new Float32Array(this.max * 3);
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const m = new THREE.PointsMaterial({ size: add ? 0.05 : 0.045, map: dotTex, vertexColors: true, transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending });
      const p = new THREE.Points(g, m); p.frustumCulled = false; scene.add(p);
      this.sys.push({ points: p, parts: [], add });
    }
  },
  clear() { for (const s of this.sys) s.parts.length = 0; for (const sp of this.sprites) scene.remove(sp.s); this.sprites.length = 0; },
  burst(add, x, y, z, n, cols, speed, life, grav) {
    const s = this.sys[add ? 0 : 1];
    for (let i = 0; i < n && s.parts.length < this.max; i++) {
      const a = Math.random() * 6.283, b = Math.acos(Math.random() * 2 - 1), v = speed * (0.4 + Math.random() * 0.8);
      const c = cols[(Math.random() * cols.length) | 0];
      s.parts.push({ x, y, z, vx: Math.sin(b) * Math.cos(a) * v, vy: Math.cos(b) * v * 0.8 + speed * 0.2, vz: Math.sin(b) * Math.sin(a) * v, life: life * (0.6 + Math.random() * 0.6), max: life, c, g: grav });
    }
  },
  sprite(tex, x, y, z, s0, s1, life, color, add, rise = 0) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: false, transparent: true }));
    s.position.set(x, y, z); s.scale.setScalar(s0); s.material.rotation = Math.random() * 6; scene.add(s);
    this.sprites.push({ s, s0, s1, life, max: life, rise });
  },
  explosion(x, y, z, k) {
    this.sprite(fireTex, x, y, z, 0.2 * k, 2.6 * k, 0.18, new THREE.Color(3, 2.6, 2), true);
    for (let i = 0; i < 5; i++) this.sprite(fireTex, x + (Math.random() - 0.5) * 0.5 * k, y + Math.random() * 0.3 * k, z + (Math.random() - 0.5) * 0.5 * k, 0.4 * k, (1.1 + Math.random() * 0.6) * k, 0.45 + Math.random() * 0.3, new THREE.Color(2.4, 1.3, 0.5), true, 0.3);
    for (let i = 0; i < 6; i++) this.sprite(smokeTex, x + (Math.random() - 0.5) * 0.6 * k, y + 0.1, z + (Math.random() - 0.5) * 0.6 * k, 0.5 * k, (1.6 + Math.random()) * k, 1.4 + Math.random() * 0.8, new THREE.Color(0.35, 0.33, 0.33), false, 0.5);
    this.burst(true, x, y, z, 50, [[3, 2, 0.8], [3, 1.2, 0.3], [2.5, 2.5, 2]], 4 * k, 0.8, 6);
  },
  spawn(e) {
    const x = e.x, z = e.y, y = (e.z || 0.4) * WH;
    switch (e.fxName) {
      case 'spark': this.burst(true, x, y, z, 14, [[3, 2.4, 1.2], [3, 3, 2.4], [2.5, 1.6, 0.6]], 2.4, 0.35, 9); this.sprite(dotTex, x, y, z, 0.05, 0.3, 0.08, new THREE.Color(3, 2.6, 1.8), true); break;
      case 'bloodG': this.burst(false, x, y, z, 22, [[0.45, 0.85, 0.25], [0.35, 0.7, 0.15], [0.6, 1, 0.35]], 1.8, 0.6, 7); break;
      case 'bloodW': this.burst(false, x, y, z, 12, [[0.85, 0.88, 0.92], [0.5, 0.55, 0.6]], 1.6, 0.5, 7); this.burst(true, x, y, z, 10, [[1.5, 2.5, 3], [3, 3, 3]], 2.2, 0.3, 9); break;
      case 'explosion': this.explosion(x, Math.max(0.15, y), z, e.scale || 1); break;
      default: this.burst(true, x, y, z, 8, [[2, 2, 2]], 1.5, 0.3, 5);
    }
  },
  update(dt) {
    for (const s of this.sys) {
      const pos = s.points.geometry.attributes.position.array, col = s.points.geometry.attributes.color.array;
      let n = 0;
      for (const p of s.parts) {
        p.life -= dt; if (p.life <= 0) continue;
        p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        if (p.y < 0.01) { p.y = 0.01; p.vy *= -0.3; p.vx *= 0.6; p.vz *= 0.6; }
        const f = s.add ? p.life / p.max : 1;
        pos[n * 3] = p.x; pos[n * 3 + 1] = p.y; pos[n * 3 + 2] = p.z;
        col[n * 3] = p.c[0] * f; col[n * 3 + 1] = p.c[1] * f; col[n * 3 + 2] = p.c[2] * f;
        s.parts[n++] = p;
      }
      for (let i = n; i < s.parts.length; i++) pos[i * 3 + 1] = -999;
      s.parts.length = n;
      s.points.geometry.attributes.position.needsUpdate = true; s.points.geometry.attributes.color.needsUpdate = true;
    }
    this.sprites = this.sprites.filter(sp => {
      sp.life -= dt; if (sp.life <= 0) { scene.remove(sp.s); sp.s.material.dispose(); return false; }
      const k = 1 - sp.life / sp.max;
      sp.s.scale.setScalar(sp.s0 + (sp.s1 - sp.s0) * (1 - (1 - k) * (1 - k)));
      sp.s.material.opacity = 1 - k * k;
      sp.s.position.y += sp.rise * dt;
      return true;
    });
  },
};

// --------------------------------------------------------- view models
const VM = { models: {}, flash: null, flashLight: null, cur: null };
function rifleModel() {
  const g = new THREE.Group();
  const dark = std(0x23272e, 0.35, 0.8), mid = std(0x4e5662, 0.3, 0.85), coil = glow(0x3affa0, 3.5);
  part(G.box, dark, [0.085, 0.1, 0.5], [0, 0, -0.18], null, g);
  part(G.box, mid, [0.07, 0.03, 0.42], [0, 0.065, -0.2], null, g);
  part(G.cyl, mid, [0.038, 0.34, 0.038], [0, 0.01, -0.55], [Math.PI / 2, 0, 0], g);
  for (let i = 0; i < 4; i++) part(G.torus, coil, [0.048, 0.048, 0.06], [0, 0.01, -0.44 - i * 0.07], null, g);
  part(G.cyl, std(0x111318, 0.5, 0.6), [0.02, 0.02, 0.02], [0, 0.01, -0.72], [Math.PI / 2, 0, 0], g);
  part(G.box, coil, [0.03, 0.02, 0.18], [0.045, 0.02, -0.15], null, g);
  part(G.box, dark, [0.05, 0.12, 0.08], [0, -0.1, -0.08], [0.3, 0, 0], g);
  part(G.box, std(0x30353e, 0.5, 0.5), [0.07, 0.09, 0.16], [0, -0.02, 0.12], null, g);
  return g;
}
function hand(parent, p, r) {
  const h = grp(p, parent); if (r) h.rotation.set(r[0], r[1], r[2]);
  const glove = std(0x2a2f38, 0.6, 0.3), plate = std(0x5a636e, 0.35, 0.7);
  part(G.box, glove, [0.075, 0.085, 0.1], null, null, h);
  for (let i = 0; i < 4; i++) part(capsule(0.011, 0.04), glove, null, [-0.026 + i * 0.017, 0.02, -0.06], [Math.PI / 2 - 0.4, 0, 0], h);
  part(G.box, plate, [0.06, 0.01, 0.07], [0, 0.046, 0.005], null, h);
  part(G.cyl, glove, [0.042, 0.35, 0.042], [0, -0.03, 0.2], [Math.PI / 2 + 0.25, 0, 0], h);
  part(G.box, glow(0x3ae0ff, 2), [0.02, 0.008, 0.03], [-0.03, 0.03, 0.12], null, h);
  return h;
}
function buildViewModels() {
  // pulse pistol
  const p = new THREE.Group();
  const dark = std(0x23272e, 0.35, 0.8), mid = std(0x7a8494, 0.25, 0.9), cyan = glow(0x3ae0ff, 3.5);
  part(G.box, dark, [0.055, 0.065, 0.24], [0, 0, -0.1], null, p);
  part(G.box, mid, [0.062, 0.04, 0.27], [0, 0.05, -0.115], null, p);
  part(G.cyl, dark, [0.016, 0.05, 0.016], [0, 0.05, -0.26], [Math.PI / 2, 0, 0], p);
  part(G.torus, cyan, [0.02, 0.02, 0.02], [0, 0.05, -0.252], null, p);
  for (let i = 0; i < 3; i++) for (const s of [-1, 1]) part(G.box, cyan, [0.006, 0.014, 0.03], [s * 0.032, 0.045, -0.05 - i * 0.06], null, p);
  part(G.box, cyan, [0.02, 0.012, 0.08], [0, 0.072, -0.06], null, p);
  part(G.box, dark, [0.045, 0.12, 0.06], [0, -0.07, 0.0], [0.25, 0, 0], p);
  hand(p, [0, -0.085, 0.02], [0.25, 0, 0]);
  p.userData = { base: [0.12, -0.12, -0.46], tip: [0, 0.05, -0.3], flashCol: 0x9fe8ff, ry: 0.1 };
  // plasma rifle
  const r = new THREE.Group(); r.add(rifleModel());
  hand(r, [0, -0.1, -0.04], [0.3, 0, 0]);
  hand(r, [-0.02, -0.055, -0.42], [0.1, 0.2, -0.3]);
  r.scale.setScalar(0.8);
  r.userData = { base: [0.14, -0.16, -0.36], tip: [0, 0.01, -0.75], flashCol: 0x9fffd0, ry: 0.05 };
  // wrench
  const w = new THREE.Group();
  const chrome = std(0xd8dde4, 0.15, 1.0);
  part(G.cyl, chrome, [0.016, 0.42, 0.016], [0, 0.17, 0], null, w);
  part(G.cyl, std(0xc8282a, 0.7, 0), [0.024, 0.16, 0.024], [0, 0.02, 0], null, w);
  part(G.box, chrome, [0.1, 0.05, 0.035], [0, 0.39, 0], null, w);
  part(G.box, chrome, [0.025, 0.07, 0.035], [-0.04, 0.44, 0], null, w);
  part(G.box, chrome, [0.025, 0.05, 0.035], [0.035, 0.43, 0], null, w);
  hand(w, [0, 0.02, 0.02], [Math.PI / 2, 0, 0]);
  const wp = new THREE.Group(); wp.add(w); w.rotation.set(-0.5, 0, -0.35);
  wp.userData = { base: [0.2, -0.24, -0.38], tip: null };
  VM.models = { pistol: p, rifle: r, wrench: wp };
  for (const k in VM.models) { VM.models[k].visible = false; vscene.add(VM.models[k]); }
  VM.flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: starTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, color: 0xffffff }));
  VM.flash.visible = false; vscene.add(VM.flash);
}
function updateViewModel(wp, dt) {
  for (const k in VM.models) VM.models[k].visible = false;
  VM.flash.visible = false; VM.flashLight.intensity = 0;
  if (!wp) return;
  const m = VM.models[wp.name]; if (!m) return;
  m.visible = true;
  const b = m.userData.base;
  const bobX = Math.sin(wp.bob) * 0.012, bobY = -Math.abs(Math.cos(wp.bob)) * 0.01;
  yawVel += (-lastYawDelta * 1.6 - yawVel) * Math.min(1, dt * 10);
  let kick = 0, rx = 0, ry = clamp(yawVel, -0.12, 0.12), rz = 0;
  if (wp.name === 'wrench') {
    const a = wp.anim;
    if (a < 0.1) { const k = a / 0.1; rx = k * 0.6; rz = -k * 0.5; }
    else if (a < 0.3) { const k = (a - 0.1) / 0.2; rx = 0.6 - k * 1.6; rz = -0.5 + k * 1.4; }
    else if (a < 0.5) { const k = (a - 0.3) / 0.2; rx = -1.0 * (1 - k); rz = 0.9 * (1 - k); }
  } else if (wp.anim < 0.12) { kick = 1 - wp.anim / 0.12; rx = kick * (wp.name === 'rifle' ? 0.06 : 0.16); }
  m.position.set(b[0] + bobX, b[1] + bobY - wp.sw * 0.35, b[2] + kick * 0.05);
  m.rotation.set(rx, ry + (m.userData.ry || 0), rz);
  if (m.userData.tip && wp.anim < 0.055) {
    const tip = new THREE.Vector3(...m.userData.tip); m.localToWorld(tip);
    VM.flash.visible = true; VM.flash.position.copy(tip); VM.flash.material.color.set(m.userData.flashCol).multiplyScalar(3);
    VM.flash.material.rotation = Math.random() * 6; VM.flash.scale.setScalar(0.12 + Math.random() * 0.08);
    VM.flashLight.color.set(m.userData.flashCol); VM.flashLight.intensity = 3; VM.flashLight.position.copy(tip);
  }
}
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
let lastYawDelta = 0;

// --------------------------------------------------------------- render
function pickLights(px, py, dyn) {
  // static: nearest strong sources
  S3.lightPickT -= 1;
  if (S3.lightPickT <= 0) {
    S3.lightPickT = 10;
    const list = (S3.lights || []).map(l => ({ l, d: Math.hypot(l.x - px, l.y - py) / (0.5 + l.i) })).sort((a, b) => a.d - b.d);
    S3.staticPool.forEach((pl, i) => {
      const it = list[i];
      if (!it || it.d > 14) { pl.intensity = 0; return; }
      const l = it.l; pl.color.setRGB(l.r, l.g, l.b); pl.intensity = l.i * 2.2; pl.distance = l.rad * 1.9; pl.decay = 1.3;
      pl.position.set(l.x, l === undefined ? 0.6 : (l.rad >= 5 ? WH - 0.15 : WH * 0.55), l.y);
    });
  }
  const ds = dyn.slice().sort((a, b) => Math.hypot(a.x - px, a.y - py) - Math.hypot(b.x - px, b.y - py));
  S3.dynPool.forEach((pl, i) => {
    const d = ds[i];
    if (!d) { pl.intensity = 0; return; }
    pl.color.setRGB(d.r, d.g, d.b); pl.intensity = d.i * 4; pl.distance = d.rad * 1.7; pl.decay = 1.4; pl.position.set(d.x, d.z !== undefined ? d.z : 0.6, d.y);
  });
}
function render(v) {
  const now = performance.now() / 1000, dt = Math.min(0.05, lastT ? now - lastT : 0.016); lastT = now;
  const c = v.cam;
  camera.position.set(c.x, (v.camZ === undefined ? 0.5 : v.camZ) * WH + (v.shake ? (Math.random() - 0.5) * v.shake * 0.05 : 0), c.y);
  camera.lookAt(c.x + Math.cos(c.a), camera.position.y, c.y + Math.sin(c.a));
  let yd = c.a - lastYaw; while (yd > Math.PI) yd -= 2 * Math.PI; while (yd < -Math.PI) yd += 2 * Math.PI; lastYaw = c.a; lastYawDelta = yd;
  // emissive animation
  for (const [, m] of matCache) if (m.userData.baseEm) { const s = v.emScale[m.userData.base]; m.emissiveIntensity = m.userData.baseEm * (s === undefined ? 1 : s); }
  if (v.pulse) hemi.intensity = 1.25 + (v.pulse[0] + v.pulse[1] + v.pulse[2]) * 1.5;
  // doors
  L.doors.forEach((D, i) => { const m = doorMeshes[i]; const o = D.open * 0.97; if (D.axis === 0) m.position.set(D.x + 0.5, WH / 2, D.y + 0.5 + o); else m.position.set(D.x + 0.5 + o, WH / 2, D.y + 0.5); });
  // moving push-wall
  if (v.moving) {
    if (!movingMesh || movingTex !== v.moving.tex) { if (movingMesh) levelGroup.remove(movingMesh); movingMesh = new THREE.Mesh(new THREE.BoxGeometry(1, WH, 1), wallMat(v.moving.tex)); movingTex = v.moving.tex; levelGroup.add(movingMesh); }
    movingMesh.position.set(v.moving.x + 0.5, WH / 2, v.moving.y + 0.5);
  } else if (movingMesh) { levelGroup.remove(movingMesh); movingMesh.geometry.dispose(); movingMesh = null; movingTex = -1; }
  // entities
  const live = new Set(), dyn = [];
  for (const d of v.dlights) dyn.push(d);
  for (const e of v.entities) {
    live.add(e);
    let r = ents.get(e);
    if (r === undefined) { r = createEnt(e); ents.set(e, r); if (r) levelGroup.add(r.obj); }
    if (!r) continue;
    switch (r.type) {
      case 'item': r.obj.position.y = r.root.userData.baseY + (e.z || 0) * WH; if (r.spinning) r.spin.rotation.y = v.time * 1.6 + (e.bobPh || 0); break;
      case 'proj': r.obj.position.set(e.x, (e.z || 0.35) * WH, e.y); dyn.push({ x: e.x, y: e.y, z: (e.z || 0.35) * WH, r: e.col[0], g: e.col[1], b: e.col[2], rad: 2.4, i: 0.9 }); break;
      case 'barrel': break;
      case 'decor': break;
      default: updateEnemy(r, e, dt, v.time, c.x, c.y);
    }
  }
  for (const [e, r] of ents) if (!live.has(e)) { if (r) { levelGroup.remove(r.obj); if (r.pool) levelGroup.remove(r.pool); disposeTree(r.obj); } ents.delete(e); }
  pickLights(c.x, c.y, dyn);
  FX.update(dt);
  updateViewModel(v.weapon, dt);
  composer.render(dt);
}

// --------------------------------------------- grid ray (used by logic)
function castRay(x, y, a, maxD = 40) {
  const rdx = Math.cos(a), rdy = Math.sin(a);
  let mapX = x | 0, mapY = y | 0;
  const ddx = Math.abs(1 / rdx), ddy = Math.abs(1 / rdy);
  let stepX, stepY, sdx, sdy;
  if (rdx < 0) { stepX = -1; sdx = (x - mapX) * ddx; } else { stepX = 1; sdx = (mapX + 1 - x) * ddx; }
  if (rdy < 0) { stepY = -1; sdy = (y - mapY) * ddy; } else { stepY = 1; sdy = (mapY + 1 - y) * ddy; }
  for (let it = 0; it < 80; it++) {
    let d;
    if (sdx < sdy) { d = sdx; sdx += ddx; mapX += stepX; } else { d = sdy; sdy += ddy; mapY += stepY; }
    if (d > maxD) return maxD;
    if (mapX < 0 || mapY < 0 || mapX >= L.w || mapY >= L.h) return d;
    const idx = mapY * L.w + mapX;
    const di = L.doorAt[idx];
    if (di >= 0) {
      const D = L.doors[di];
      if (D.axis === 0) { const t = (mapX + 0.5 - x) / rdx; const hy = y + t * rdy; if (t > 0 && Math.floor(hy) === mapY && hy - mapY >= D.open) return t; }
      else { const t = (mapY + 0.5 - y) / rdy; const hx = x + t * rdx; if (t > 0 && Math.floor(hx) === mapX && hx - mapX >= D.open) return t; }
      continue;
    }
    if (L.map[idx] > 0) return d;
  }
  return maxD;
}

// seen-cells for the automap (cheap grid sweep from the camera)
function markSeen(px, py, a) {
  if (!L) return;
  for (let i = -24; i <= 24; i++) {
    const ang = a + i * 0.03, rdx = Math.cos(ang), rdy = Math.sin(ang);
    for (let d = 0; d < 24; d += 0.25) {
      const cx = Math.floor(px + rdx * d), cy = Math.floor(py + rdy * d);
      if (cx < 0 || cy < 0 || cx >= L.w || cy >= L.h) break;
      const idx = cy * L.w + cx; L.seen[idx] = 1;
      if (L.map[idx] > 0) break;
      const di = L.doorAt[idx]; if (di >= 0 && L.doors[di].open < 0.5) break;
    }
  }
}

const Engine = {
  init, resize, setLevel, render, castRay, markSeen,
  mapChanged() { if (L) buildWalls(); },
  get W() { return W; }, get H() { return H; },
};
window.Engine = Engine;
window.dispatchEvent(new Event('engine-ready'));
