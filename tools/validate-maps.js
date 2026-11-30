// Node script: sanity-checks every level map. Run: node tools/validate-maps.js
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/../js/levels.js', 'utf8');
const LEVELS = new Function(src + '; return LEVELS;')();
const WALL = new Set('#BCPWRSHGKTXE*'.split(''));
const BLOCK_THING = new Set('ocp'.split(''));
let bad = 0;
const err = (l, m) => { bad++; console.log(`L${l + 1}: ${m}`); };
LEVELS.forEach((lv, li) => {
  const m = lv.map, h = m.length, w = m[0].length;
  m.forEach((r, y) => { if (r.length !== w) err(li, `row ${y} length ${r.length} != ${w}`); });
  const at = (x, y) => (m[y] || '')[x] || '#';
  for (let x = 0; x < w; x++) { if (!WALL.has(at(x, 0)) && at(x,0)!=='#') err(li, `open border top ${x}`); if (!WALL.has(at(x, h - 1))) err(li, `open border bottom ${x}`); }
  for (let y = 0; y < h; y++) { if (!WALL.has(at(0, y))) err(li, `open border left ${y}`); if (!WALL.has(at(w - 1, y))) err(li, `open border right ${y}`); }
  let start = null; const cnt = {};
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = at(x, y); cnt[c] = (cnt[c] || 0) + 1;
    if (c === '@') start = [x, y];
    if ('+12'.includes(c)) {
      const v = WALL.has(at(x, y - 1)) && WALL.has(at(x, y + 1)) && !WALL.has(at(x - 1, y)) && !WALL.has(at(x + 1, y));
      const hz = WALL.has(at(x - 1, y)) && WALL.has(at(x + 1, y)) && !WALL.has(at(x, y - 1)) && !WALL.has(at(x, y + 1));
      if (!v && !hz) err(li, `door at ${x},${y} not properly framed`);
    }
    if (c === '*') {
      // must have at least one open side with 1+ free cells opposite
      let ok = false;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const from = at(x - dx, y - dy), to = at(x + dx, y + dy);
        if (!WALL.has(from) && !'+12'.includes(from) && !WALL.has(to) && !'+12'.includes(to) && !BLOCK_THING.has(to)) ok = true;
      }
      if (!ok) err(li, `pushwall at ${x},${y} cannot move`);
    }
  }
  if (!start) err(li, 'no player start');
  ['!', 'L', 'T'].forEach((ch, i) => {
    const need = cnt[ch] || 0, have = [lv.triggers, lv.logs, lv.terminals][i].length;
    if (need !== have) err(li, `'${ch}' count ${need} but data has ${have}`);
  });
  // reachability: BFS, keys unlock doors, pushwalls passable (secrets)
  const keys = new Set(); let changed = true, seen;
  while (changed) {
    changed = false; seen = new Set([start.join()]); const q = [start];
    while (q.length) {
      const [x, y] = q.shift(); const c = at(x, y);
      if (c === 'r' && !keys.has('r')) { keys.add('r'); changed = true; }
      if (c === 'u' && !keys.has('u')) { keys.add('u'); changed = true; }
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy, k = nx + ',' + ny, n = at(nx, ny);
        if (seen.has(k)) continue;
        if ('#BCPWRSHGKTXE'.includes(n) || BLOCK_THING.has(n)) continue;
        if (n === '1' && !keys.has('r')) continue;
        if (n === '2' && !keys.has('u')) continue;
        seen.add(k); q.push([nx, ny]);
      }
    }
  }
  let exitOk = false;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (at(x, y) === 'X')
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (seen.has((x + dx) + ',' + (y + dy))) exitOk = true;
  if (!exitOk) err(li, 'exit not reachable');
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = at(x, y);
    if ('dmsZhargk^Lux!'.includes(c) && !seen.has(x + ',' + y)) err(li, `'${c}' at ${x},${y} unreachable`);
  }
  console.log(`L${li + 1} ${lv.name}: ${w}x${h} enemies d${cnt.d || 0} m${cnt.m || 0} s${cnt.s || 0} Z${cnt.Z || 0} secrets ${cnt['*'] || 0} crystals ${cnt.k || 0}`);
});
console.log(bad ? `${bad} problem(s)` : 'all maps OK');
process.exit(bad ? 1 : 0);
