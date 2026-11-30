'use strict';
// =====================================================================
//  Raycasting renderer.
//  - textured walls, sliding doors (thin walls), moving push-walls
//  - textured floor and ceiling
//  - RGB lightmap (baked) plus dynamic lights, emissive texels, fog
//  - z-buffered billboard sprites
// =====================================================================
const Engine = (() => {
  let canvas, ctx, W = 480, H = 270, img, buf, zbuf;
  const PROJ_K = 0.75;          // projScale = H / PROJ_K
  const LM = 4;                 // lightmap samples per cell
  let L = null;                 // current level render data

  function init(c) { canvas = c; ctx = c.getContext('2d', { alpha: false }); resize(); }
  function resize() {
    const r = canvas.getBoundingClientRect();
    const aspect = Math.max(1.1, Math.min(2.4, (r.width || 16) / (r.height || 9)));
    H = 270; W = Math.round(H * aspect);
    canvas.width = W; canvas.height = H;
    img = ctx.createImageData(W, H);
    buf = new Uint32Array(img.data.buffer);
    zbuf = new Float32Array(W);
  }

  // ------------------------------------------------------------ level
  function setLevel(d) { L = d; buildLightmap(); }

  function solidForLight(x, y) {
    const cx = x | 0, cy = y | 0;
    if (cx < 0 || cy < 0 || cx >= L.w || cy >= L.h) return true;
    return L.map[cy * L.w + cx] > 0;
  }
  function buildLightmap() {
    const lw = L.w * LM + 1, lh = L.h * LM + 1;
    const lm = new Float32Array(lw * lh * 3);
    const amb = L.ambient;
    for (let i = 0; i < lw * lh; i++) { lm[i * 3] = amb[0]; lm[i * 3 + 1] = amb[1]; lm[i * 3 + 2] = amb[2]; }
    for (const li of L.lights) {
      const r = li.rad, x0 = Math.max(0, Math.floor((li.x - r) * LM)), x1 = Math.min(lw - 1, Math.ceil((li.x + r) * LM));
      const y0 = Math.max(0, Math.floor((li.y - r) * LM)), y1 = Math.min(lh - 1, Math.ceil((li.y + r) * LM));
      for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
        const px = i / LM, py = j / LM, dx = px - li.x, dy = py - li.y, d = Math.sqrt(dx * dx + dy * dy);
        if (d >= r) continue;
        // line of sight from light to sample, nudged off the sample so wall faces still get lit
        const steps = Math.ceil(d / 0.2); let blocked = false;
        for (let s = 1; s < steps; s++) {
          const t = s / steps; if (t > 0.92) break;
          if (solidForLight(li.x + dx * t, li.y + dy * t)) { blocked = true; break; }
        }
        if (blocked) continue;
        const f = (1 - d / r); const k = f * f * li.i;
        const o = (j * lw + i) * 3;
        lm[o] += li.r * k; lm[o + 1] += li.g * k; lm[o + 2] += li.b * k;
      }
    }
    for (let i = 0; i < lm.length; i++) if (lm[i] > 1.45) lm[i] = 1.45;
    L.lm = lm; L.lw = lw; L.lh = lh;
  }

  // light at world point -> writes into out[0..2]
  const tmpL = [0, 0, 0];
  function lightAt(x, y, out, S) {
    const lm = L.lm, lw = L.lw;
    let gx = x * LM, gy = y * LM;
    if (gx < 0) gx = 0; else if (gx > lw - 1.001) gx = lw - 1.001;
    if (gy < 0) gy = 0; else if (gy > L.lh - 1.001) gy = L.lh - 1.001;
    const ix = gx | 0, iy = gy | 0, ax = gx - ix, ay = gy - iy;
    const i = (iy * lw + ix) * 3, j = i + lw * 3;
    const w00 = (1 - ax) * (1 - ay), w10 = ax * (1 - ay), w01 = (1 - ax) * ay, w11 = ax * ay;
    let r = lm[i] * w00 + lm[i + 3] * w10 + lm[j] * w01 + lm[j + 3] * w11;
    let g = lm[i + 1] * w00 + lm[i + 4] * w10 + lm[j + 1] * w01 + lm[j + 4] * w11;
    let b = lm[i + 2] * w00 + lm[i + 5] * w10 + lm[j + 2] * w01 + lm[j + 5] * w11;
    const dl = S.dlights;
    for (let k = 0; k < dl.length; k++) {
      const d = dl[k], dx = x - d.x, dy = y - d.y, dd = dx * dx + dy * dy, rr = d.rad * d.rad;
      if (dd < rr) { const f = 1 - Math.sqrt(dd) / d.rad, q = f * f * d.i; r += d.r * q; g += d.g * q; b += d.b * q; }
    }
    r += S.pulse[0]; g += S.pulse[1]; b += S.pulse[2];
    out[0] = r; out[1] = g; out[2] = b;
  }

  // -------------------------------------------------------------- draw
  function render(S) {
    const P = S.cam;
    const px = P.x, py = P.y, a = P.a;
    const dirX = Math.cos(a), dirY = Math.sin(a);
    const planeLen = 0.5 * PROJ_K * W / H;
    const planeX = -dirY * planeLen, planeY = dirX * planeLen;
    const projScale = H / PROJ_K;
    const horizon = (H >> 1) + (S.camDY || 0);
    const camZ = S.camZ === undefined ? 0.5 : S.camZ;
    const fogR = L.fog[0], fogG = L.fog[1], fogB = L.fog[2], dens = L.fogDensity;
    const map = L.map, mw = L.w, mh = L.h, doorAt = L.doorAt, doors = L.doors, seen = L.seen;
    const walls = TEX.walls, emScale = S.emScale;

    // ---------------- floor & ceiling
    const ft = L.floorTex, ct = L.ceilTex;
    const lA = [0, 0, 0], lB = [0, 0, 0];
    for (let y = 0; y < H; y++) {
      const isFloor = y >= horizon;
      const dy = isFloor ? (y + 0.5 - horizon) : (horizon - y - 0.5);
      const o = y * W;
      if (dy < 0.6) { const c = 0xff000000 | (fogB << 16) | (fogG << 8) | fogR; for (let x = 0; x < W; x++) buf[o + x] = c; continue; }
      const rowDist = (isFloor ? camZ : 1 - camZ) * projScale / dy;
      const fog = Math.exp(-rowDist * dens), inv = 1 - fog;
      const fr = fogR * inv, fg = fogG * inv, fb = fogB * inv;
      const sx = rowDist * 2 * planeX / W, sy = rowDist * 2 * planeY / W;
      let fx = px + rowDist * (dirX - planeX), fy = py + rowDist * (dirY - planeY);
      const tex = isFloor ? ft : ct, td = tex.data, te = tex.em;
      const ems = isFloor ? 1 : emScale[0];
      lightAt(fx, fy, lA, S);
      for (let x0 = 0; x0 < W; x0 += 8) {
        const n = Math.min(8, W - x0);
        lightAt(fx + sx * n, fy + sy * n, lB, S);
        const dr = (lB[0] - lA[0]) / n, dg = (lB[1] - lA[1]) / n, db = (lB[2] - lA[2]) / n;
        let lr = lA[0], lg = lA[1], lb = lA[2];
        for (let k = 0; k < n; k++) {
          const ti = ((fy * 64) & 63) * 64 + ((fx * 64) & 63);
          const c = td[ti]; const e = te[ti] * ems * 0.0039;
          let mr = lr * fog, mg = lg * fog, mb = lb * fog;
          if (e > 0) { const t = 1.25 * (0.4 + 0.6 * fog); mr += (t - mr) * e; mg += (t - mg) * e; mb += (t - mb) * e; }
          let r = (c & 255) * mr + fr, g = ((c >> 8) & 255) * mg + fg, b = ((c >> 16) & 255) * mb + fb;
          if (r > 255) r = 255; if (g > 255) g = 255; if (b > 255) b = 255;
          buf[o + x0 + k] = 0xff000000 | (b << 16) | (g << 8) | r;
          fx += sx; fy += sy; lr += dr; lg += dg; lb += db;
        }
        lA[0] = lB[0]; lA[1] = lB[1]; lA[2] = lB[2];
      }
    }

    // ---------------- walls
    const M = S.moving;
    const lc = [0, 0, 0];
    for (let x = 0; x < W; x++) {
      const camX = 2 * x / W - 1;
      const rdx = dirX + planeX * camX, rdy = dirY + planeY * camX;
      let mapX = px | 0, mapY = py | 0;
      const ddx = Math.abs(1 / rdx), ddy = Math.abs(1 / rdy);
      let stepX, stepY, sdx, sdy;
      if (rdx < 0) { stepX = -1; sdx = (px - mapX) * ddx; } else { stepX = 1; sdx = (mapX + 1 - px) * ddx; }
      if (rdy < 0) { stepY = -1; sdy = (py - mapY) * ddy; } else { stepY = 1; sdy = (mapY + 1 - py) * ddy; }
      let side = 0, perp = 64, texId = 1, u = 0, hit = false, prevDoor = false, isDoor = false;
      for (let it = 0; it < 80; it++) {
        if (sdx < sdy) { sdx += ddx; mapX += stepX; side = 0; } else { sdy += ddy; mapY += stepY; side = 1; }
        if (mapX < 0 || mapY < 0 || mapX >= mw || mapY >= mh) break;
        const idx = mapY * mw + mapX;
        seen[idx] = 1;
        const di = doorAt[idx];
        if (di >= 0) {
          const D = doors[di];
          if (D.axis === 0) {
            const t = (mapX + 0.5 - px) / rdx;
            if (t > 0) { const hy = py + t * rdy; if (Math.floor(hy) === mapY) { const f = hy - mapY; if (f >= D.open) { u = f - D.open; perp = t; texId = D.tex; side = 0; hit = true; isDoor = true; break; } } }
          } else {
            const t = (mapY + 0.5 - py) / rdy;
            if (t > 0) { const hx = px + t * rdx; if (Math.floor(hx) === mapX) { const f = hx - mapX; if (f >= D.open) { u = f - D.open; perp = t; texId = D.tex; side = 1; hit = true; isDoor = true; break; } } }
          }
          prevDoor = true; continue;
        }
        const t = map[idx];
        if (t > 0) {
          perp = side === 0 ? sdx - ddx : sdy - ddy;
          texId = prevDoor ? 15 : t;
          if (side === 0) { u = py + perp * rdy; u -= Math.floor(u); if (rdx > 0) u = 1 - u; }
          else { u = px + perp * rdx; u -= Math.floor(u); if (rdy < 0) u = 1 - u; }
          hit = true; break;
        }
        prevDoor = false;
      }
      // moving push-wall block
      if (M) {
        const bx = M.x, by = M.y;
        let t1 = (bx - px) / rdx, t2 = (bx + 1 - px) / rdx; if (t1 > t2) { const s = t1; t1 = t2; t2 = s; }
        let t3 = (by - py) / rdy, t4 = (by + 1 - py) / rdy; if (t3 > t4) { const s = t3; t3 = t4; t4 = s; }
        const tn = Math.max(t1, t3), tf = Math.min(t2, t4);
        if (tn < tf && tn > 0.01 && tn < perp) {
          perp = tn; texId = M.tex; isDoor = false; hit = true;
          if (t1 > t3) { side = 0; u = py + tn * rdy - by; if (rdx > 0) u = 1 - u; }
          else { side = 1; u = px + tn * rdx - bx; if (rdy < 0) u = 1 - u; }
        }
      }
      zbuf[x] = perp;
      if (!hit) continue;
      const T = walls[texId] || walls[1];
      const tx = Math.min(63, (u * 64) | 0);
      const lineH = projScale / perp;
      const top = horizon - lineH * (1 - camZ);
      const ys = Math.max(0, Math.ceil(top)), ye = Math.min(H, Math.ceil(top + lineH));
      const step = 64 / lineH;
      let tp = (ys - top) * step;
      // light sampled just in front of the hit face
      let hx = px + rdx * perp, hy = py + rdy * perp;
      if (!isDoor) { if (side === 0) hx -= stepX * 0.02; else hy -= stepY * 0.02; }
      lightAt(hx, hy, lc, S);
      const sideK = side === 1 ? 0.84 : 1;
      const fog = Math.exp(-perp * dens), inv = 1 - fog;
      const mr = lc[0] * fog * sideK, mg = lc[1] * fog * sideK, mb = lc[2] * fog * sideK;
      const fr = fogR * inv, fg = fogG * inv, fb = fogB * inv;
      const td = T.data, te = T.em, ems = emScale[texId & 31] * 0.0039;
      const et = 1.25 * (0.4 + 0.6 * fog);
      for (let y = ys; y < ye; y++) {
        const ti = ((tp | 0) & 63) * 64 + tx; tp += step;
        const c = td[ti]; const e = te[ti] * ems;
        let r, g, b;
        if (e > 0) {
          r = (c & 255) * (mr + (et - mr) * e) + fr; g = ((c >> 8) & 255) * (mg + (et - mg) * e) + fg; b = ((c >> 16) & 255) * (mb + (et - mb) * e) + fb;
        } else { r = (c & 255) * mr + fr; g = ((c >> 8) & 255) * mg + fg; b = ((c >> 16) & 255) * mb + fb; }
        if (r > 255) r = 255; if (g > 255) g = 255; if (b > 255) b = 255;
        buf[y * W + x] = 0xff000000 | (b << 16) | (g << 8) | r;
      }
    }

    // ---------------- sprites
    const spr = S.sprites;
    for (const s of spr) { const dx = s.x - px, dy = s.y - py; s._d = dx * dx + dy * dy; }
    spr.sort((p, q) => q._d - p._d);
    const invDet = 1 / (planeX * dirY - dirX * planeY);
    const ls = [0, 0, 0];
    for (const s of spr) {
      const rx = s.x - px, ry = s.y - py;
      const tX = invDet * (dirY * rx - dirX * ry);
      const tY = invDet * (-planeY * rx + planeX * ry);
      if (tY < 0.12) continue;
      const T = s.tex; if (!T) continue;
      const screenX = (W / 2) * (1 + tX / tY);
      const size = projScale / tY * s.scale;
      const floorY = horizon + camZ * projScale / tY;
      const bottom = floorY - (s.z || 0) * projScale / tY;
      const top = bottom - size;
      const left = screenX - size / 2;
      const x0 = Math.max(0, Math.ceil(left)), x1 = Math.min(W, Math.ceil(left + size));
      if (x0 >= x1) continue;
      const y0 = Math.max(0, Math.ceil(top)), y1 = Math.min(H, Math.ceil(bottom));
      if (y0 >= y1) continue;
      const fog = Math.exp(-tY * dens), inv = 1 - fog;
      let mr, mg, mb;
      if (s.bright) { mr = mg = mb = 1.15 * (0.5 + 0.5 * fog); }
      else { lightAt(s.x, s.y, ls, S); mr = ls[0] * fog; mg = ls[1] * fog; mb = ls[2] * fog; }
      if (s.flash) { mr += s.flash; mg += s.flash; mb += s.flash; }
      const fr = fogR * inv, fg = fogG * inv, fb = fogB * inv;
      const tw = T.w, th = T.h, td = T.data, te = T.em;
      const sx = tw / size, sy = th / size;
      const et = 1.25 * (0.4 + 0.6 * fog);
      for (let x = x0; x < x1; x++) {
        if (tY >= zbuf[x]) continue;
        const tx = Math.min(tw - 1, ((x - left) * sx) | 0);
        let ty = (y0 - top) * sy;
        for (let y = y0; y < y1; y++, ty += sy) {
          const ti = (ty | 0) * tw + tx;
          const c = td[ti]; if (c === 0) continue;
          const e = te[ti] * 0.0039;
          let r, g, b;
          if (e > 0) { r = (c & 255) * (mr + (et - mr) * e) + fr; g = ((c >> 8) & 255) * (mg + (et - mg) * e) + fg; b = ((c >> 16) & 255) * (mb + (et - mb) * e) + fb; }
          else { r = (c & 255) * mr + fr; g = ((c >> 8) & 255) * mg + fg; b = ((c >> 16) & 255) * mb + fb; }
          if (r > 255) r = 255; if (g > 255) g = 255; if (b > 255) b = 255;
          buf[y * W + x] = 0xff000000 | (b << 16) | (g << 8) | r;
        }
      }
    }
    ctx.putImageData(img, 0, 0);
    return { ctx, W, H, horizon };
  }

  // single ray: distance to first solid (walls / closed part of doors)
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

  return { init, resize, setLevel, render, castRay, get W() { return W; }, get H() { return H; } };
})();
