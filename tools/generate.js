// Level generator: random rooms are hill-climbed toward harder puzzles, every
// candidate is verified by the solver, then trimmed so each piece earns its place.
// Usage: node tools/generate.js [seed]  ->  writes levels.js
const fs = require('fs');
const path = require('path');
const PM = require('../site/engine.js');

const BASE_SEED = Number(/^\d+$/.test(process.argv[2] || '') ? process.argv[2] : 7);

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Worlds: hand-made intro levels first, then generated slots that ramp up.
const lerp = (a, b, t) => Math.round(a + (b - a) * t);
const WORLDS = [
  {
    name: 'Push',
    title: 'Warehouse',
    hint: 'Collect every chip to open the exit. Walk into a block to push it. You can push, never pull.',
    intro: [
      [
        '#######',
        '#@.c..#',
        '#.###.#',
        '#c#E#c#',
        '#.....#',
        '#######',
      ],
    ],
    slot: (t) => ({ w: lerp(4, 6, t), h: lerp(4, 6, t), blocks: lerp(1, 3, t), chips: lerp(1, 3, t), holes: 0, ice: 0, walls: 0.25, iters: lerp(300, 900, t), maxPar: lerp(14, 34, t) }),
  },
  {
    name: 'Fill',
    title: 'Sinkholes',
    hint: 'Push a block into a hole to fill it. Filled holes become floor. Step into an open hole and you fall in.',
    intro: [
      [
        '########',
        '#@.BO.c#',
        '###.##.#',
        '  #E...#',
        '  ######',
      ],
    ],
    slot: (t) => ({ w: lerp(5, 7, t), h: lerp(4, 6, t), blocks: lerp(2, 4, t), chips: lerp(1, 2, t), holes: lerp(1, 3, t), ice: 0, walls: 0.22, iters: lerp(300, 900, t), maxPar: lerp(16, 36, t) }),
  },
  {
    name: 'Slide',
    title: 'Glacier',
    hint: 'Ice is slippery. Once you step on it you slide until something stops you.',
    intro: [],
    slot: (t) => ({ w: lerp(5, 8, t), h: lerp(5, 7, t), blocks: t < 0.5 ? 0 : 1, chips: lerp(1, 3, t), holes: 0, ice: 0.85, walls: 0.15, iters: lerp(250, 500, t), maxPar: lerp(10, 30, t), cap: 15000 }),
  },
  {
    name: 'Switch',
    title: 'Switchyard',
    hint: 'Stepping on a switch flips every switch door: open ones close, closed ones open.',
    intro: [['#########', '#c#E#...#', '#d#D#.s.#', '#.......#', '#@......#', '#########']],
    slot: (t) => ({ w: lerp(5, 7, t), h: lerp(4, 6, t), blocks: t < 0.5 ? 0 : 1, chips: lerp(1, 3, t), switches: lerp(1, 2, t), doorsClosed: lerp(1, 3, t), doorsOpen: lerp(1, 2, t), walls: 0.22, iters: lerp(300, 800, t), maxPar: lerp(14, 34, t), must: { flips: 1, doors: 2 } }),
  },
  {
    name: 'Weight',
    title: 'Counterweight',
    hint: 'A gate opens while its plate holds something. Standing on it yourself means you cannot walk through, so use a block.',
    intro: [['########', '#@.B.p.#', '#......#', '###G####', '  #E#   ', '  ###   ']],
    slot: (t) => ({ w: lerp(5, 7, t), h: lerp(4, 6, t), blocks: lerp(1, 3, t), chips: lerp(1, 2, t), platesA: lerp(1, 2, t), gates: { G: lerp(1, 2, t) }, walls: 0.22, iters: lerp(300, 800, t), maxPar: lerp(14, 34, t), must: { gates: 1 } }),
  },
  {
    name: 'Arrow',
    title: 'One Way',
    hint: 'You can only step onto an arrow tile in the direction it points. Blocks follow the same rule.',
    intro: [['#######', '#@.>.c#', '#.###.#', '#E.<..#', '#######']],
    slot: (t) => ({ w: lerp(5, 7, t), h: lerp(5, 6, t), blocks: t < 0.4 ? 0 : lerp(1, 2, t), chips: lerp(2, 3, t), arrows: lerp(3, 8, t), walls: 0.2, iters: lerp(300, 800, t), maxPar: lerp(14, 34, t), must: { arrows: 2 } }),
  },
  {
    name: 'Crumble',
    title: 'Fault Line',
    hint: 'Cracked floor breaks into a hole once you walk off it. Plan a route that never needs it twice.',
    intro: [['#######', '#@xxxc#', '#.###x#', '#E.xxx#', '#######']],
    slot: (t) => ({ w: lerp(4, 6, t), h: lerp(4, 6, t), blocks: t < 0.5 ? 0 : 1, chips: lerp(1, 3, t), cracks: lerp(4, 10, t), walls: 0.15, iters: lerp(300, 700, t), maxPar: lerp(12, 30, t), cap: 40000, must: { broke: 3 } }),
  },
  {
    name: 'Warp',
    title: 'Wormhole',
    hint: 'Step into a portal to come out of its twin. Blocks can be pushed through too.',
    intro: [['#########', '#@.T#T.c#', '#E..#####', '#########']],
    slot: (t) => ({ w: lerp(5, 7, t), h: lerp(5, 6, t), blocks: lerp(1, 2, t), chips: lerp(2, 3, t), portals: t < 0.6 ? 1 : 2, walls: 0.22, iters: lerp(300, 800, t), maxPar: lerp(14, 34, t), must: { warps: 1 } }),
  },
  {
    name: 'Twin',
    title: 'Mirror',
    hint: 'Your twin copies every move, mirrored left to right. Walls stop one of you but not the other. Both must reach an exit.',
    intro: [['#########', '#E.@.Y.E#', '###c#####', '#########']],
    slot: (t) => ({ w: lerp(5, 8, t), h: lerp(4, 6, t), blocks: 0, chips: lerp(1, 3, t), holes: lerp(0, 2, t), twin: 1, exits: 2, walls: 0.25, iters: lerp(300, 800, t), maxPar: lerp(12, 34, t), must: {} }),
  },
  {
    name: 'Circuit',
    title: 'Mainframe',
    hint: 'Teal and violet plates power gates of their colour. Solid gates open when powered; ringed gates close when powered.',
    intro: [['###########', '#c.g.@.B.p#', '#######G###', '      #E#  ', '      ###  ']],
    slot: (t) => ({ w: lerp(6, 7, t), h: lerp(5, 6, t), blocks: lerp(2, 3, t), chips: lerp(1, 2, t), platesA: 1, platesB: t < 0.4 ? 0 : 1, gates: { G: 1, g: 1, H: t < 0.4 ? 0 : 1, h: t < 0.6 ? 0 : 1 }, mixGates: true, walls: 0.2, iters: lerp(300, 800, t), maxPar: lerp(16, 36, t), must: { gates: 2 } }),
  },
];
const PER_WORLD = 10;

// ---- grid helpers (grid = array of row arrays, including a wall border) ----
const OBJ = '@EcBOsDdprGgHh^v<>xTY';
const ARROW_CHARS = '^v<>';
function randomGrid(cfg, R) {
  const W = cfg.w + 2, H = cfg.h + 2;
  const g = [];
  for (let y = 0; y < H; y++) {
    g.push([]);
    for (let x = 0; x < W; x++) {
      const border = x === 0 || y === 0 || x === W - 1 || y === H - 1;
      g[y].push(border || R() < cfg.walls ? '#' : R() < cfg.ice ? '_' : '.');
    }
  }
  const place = (ch) => {
    for (;;) {
      const x = 1 + Math.floor(R() * cfg.w), y = 1 + Math.floor(R() * cfg.h);
      if (g[y][x] === '.' || g[y][x] === '_') { g[y][x] = ch; return; }
    }
  };
  const times = (n, ch) => { for (let i = 0; i < (n || 0); i++) place(typeof ch === 'function' ? ch() : ch); };
  place('@'); times(cfg.exits || 1, 'E');
  times(cfg.twin, 'Y');
  times(cfg.chips, 'c'); times(cfg.blocks, 'B'); times(cfg.holes, 'O');
  times(cfg.switches, 's'); times(cfg.doorsClosed, 'D'); times(cfg.doorsOpen, 'd');
  times(cfg.platesA, 'p'); times(cfg.platesB, 'r');
  for (const [ch, n] of Object.entries(cfg.gates || {})) times(n, ch);
  times(cfg.arrows, () => ARROW_CHARS[Math.floor(R() * 4)]);
  times(cfg.cracks, 'x'); times((cfg.portals || 0) * 2, 'T');
  return g;
}

const clone = (g) => g.map((r) => r.slice());
const toRows = (g) => g.map((r) => r.join(''));
const interior = (g) => {
  const cells = [];
  for (let y = 1; y < g.length - 1; y++) for (let x = 1; x < g[0].length - 1; x++) cells.push([x, y]);
  return cells;
};

function mutate(g, cfg, R) {
  const n = clone(g);
  const cells = interior(n);
  const pick = () => cells[Math.floor(R() * cells.length)];
  const r = R();
  const variants = cells.filter(([x, y]) => '^v<>Dd'.includes(n[y][x]) || (cfg.mixGates && 'GgHh'.includes(n[y][x])));
  if (variants.length && R() < 0.15) {
    const [x, y] = variants[Math.floor(R() * variants.length)];
    const ch = n[y][x];
    const swap = { D: 'd', d: 'D', G: 'g', g: 'G', H: 'h', h: 'H' };
    n[y][x] = ARROW_CHARS.includes(ch) ? ARROW_CHARS[Math.floor(R() * 4)] : swap[ch];
    return n;
  }
  if (r < 0.45) {
    const [x, y] = pick();
    if (n[y][x] === '#') n[y][x] = '.';
    else if (n[y][x] === '.' || n[y][x] === '_') n[y][x] = '#';
  } else if (r < 0.85 || !cfg.ice) {
    const objs = cells.filter(([x, y]) => OBJ.includes(n[y][x]));
    const [ox, oy] = objs[Math.floor(R() * objs.length)];
    const [x, y] = pick();
    if (n[y][x] === '.') { n[y][x] = n[oy][ox]; n[oy][ox] = '.'; }
  } else {
    const [x, y] = pick();
    if (n[y][x] === '.') n[y][x] = '_';
    else if (n[y][x] === '_') n[y][x] = '.';
  }
  return n;
}

// Higher score = harder and more interesting. Every block must be pushed in the
// optimal solution, the solution must fit the slot's move budget, and walls and
// open floor cost a little so the room stays compact and uncluttered.
function evaluate(g, cfg) {
  const rows = toRows(g);
  const L = PM.parse(rows);
  const s = PM.solve(L, cfg.cap || 60000);
  if (!s.solvable || s.moves < 4) return null;
  // Replay the solution, tracking each block by identity.
  const pos = L.blocks.slice(), pushed = new Set();
  let st = PM.initialState(L), switches = 0, last = -1;
  const use = { flips: 0, doors: 0, gates: 0, arrows: 0, broke: 0, warps: 0 };
  for (const d of s.path) {
    const r = PM.step(L, st, d);
    use.flips += r.ev.flips; use.broke += r.ev.broke.length;
    if (r.ev.warp || r.ev.pushWarp) use.warps++;
    for (const c of r.ev.entered) {
      const tile = L.tiles[c];
      if (tile === 'D' || tile === 'd') use.doors++;
      if (L.gate[c]) use.gates++;
      if (PM.ARROWS[tile]) use.arrows++;
    }
    if (r.ev.push) {
      const id = pos.indexOf(r.ev.push[0]);
      pos[id] = r.ev.fill >= 0 ? -1 : r.ev.push[1];
      pushed.add(id);
      if (id !== last) switches++;
      last = id;
    }
    st = r.state;
  }
  let walls = 0, floor = 0, ice = 0;
  for (const r of rows) for (const ch of r) { if (ch === '#') walls++; else if (ch === '_') ice++; else floor++; }
  const mechanics = use.flips * 1.5 + use.doors * 0.5 + use.gates * 1.5 + use.arrows * 0.4 + use.broke * 0.4 + use.warps * 1.5;
  const score = (cfg.ice
    ? s.moves * 0.8 + s.pushes * 0.8 + switches * 1.5 + s.dead * 15 - walls * 0.2 - floor * 0.25
    : s.moves * 0.2 + s.pushes * 1.0 + switches * 2 + s.dead * 20 - walls * 0.2 - floor * 0.15) + mechanics;
  // Broken rules are penalties, not rejections, so the climb can work its way toward a valid level.
  // Each world's mechanic must actually be used by the optimal solution.
  const unpushed = L.blocks.length - pushed.size, over = Math.max(0, s.moves - cfg.maxPar);
  const unused = Object.entries(cfg.must || {}).reduce((a, [k, n]) => a + Math.max(0, n - use[k]), 0);
  const valid = unpushed === 0 && over === 0 && unused === 0;
  return { score: score - unpushed * 12 - over * 3 - unused * 8, valid, switches, use, ...s };
}

function simplify(g, best, cfg) {
  let changed = true;
  while (changed) {
    changed = false;
    for (const [x, y] of interior(g)) {
      const ch = g[y][x];
      let repl = null;
      if (ch === '#') repl = '.';
      else if (ch === 'B' && count(g, 'B') > Math.max(1, Math.min(cfg.blocks, 1))) repl = '.';
      else if (ch === 'O' && count(g, 'O') > 1) repl = '.';
      else if (ch === '.' && cfg.ice) repl = '_';
      else if ('Dd^v<>x'.includes(ch) || (L_GATE.includes(ch) && count(g, ch) > 1)) repl = '.';
      if (!repl) continue;
      const n = clone(g);
      n[y][x] = repl;
      const e = evaluate(n, cfg);
      if (e && (e.valid || !best.valid) && e.score >= best.score - 1e-9) { g = n; best = e; changed = true; }
    }
  }
  return { g, best };
}
const L_GATE = 'GgHh';
const count = (g, ch) => g.reduce((a, r) => a + r.filter((c) => c === ch).length, 0);

// Wall off cells nobody can reach, turn walls with no reachable neighbour into void, crop.
function tidy(rows) {
  const L = PM.parse(rows);
  const s = PM.solve(L, 200000, true);
  const live = new Set([L.start, ...L.exits, ...L.blocks, ...L.chips, ...L.holes]);
  if (L.twin >= 0) live.add(L.twin);
  for (const st of s.all) {
    live.add(st.p);
    if (st.q >= 0) live.add(st.q);
    for (const d of PM.DIR_KEYS) {
      const r = PM.step(L, st, d);
      if (!r) continue;
      r.ev.path.forEach((c) => live.add(c));
      r.ev.twinPath.forEach((c) => live.add(c));
      if (r.ev.push) live.add(r.ev.push[1]);
    }
  }
  const W = L.w, H = L.h;
  const g = rows.map((r) => r.split(''));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if ((g[y][x] === '.' || g[y][x] === '_') && !live.has(y * W + x)) g[y][x] = '#';
  }
  const open = (x, y) => x >= 0 && y >= 0 && x < W && y < H && g[y][x] !== '#' && g[y][x] !== ' ';
  const out = g.map((r, y) => r.map((ch, x) => {
    if (ch !== '#') return ch;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (open(x + dx, y + dy)) return '#';
    return ' ';
  }));
  let res = out.map((r) => r.join(''));
  res = res.filter((r) => r.trim().length);
  let left = Infinity, right = 0;
  for (const r of res) { left = Math.min(left, r.search(/\S/)); right = Math.max(right, r.trimEnd().length); }
  return res.map((r) => r.slice(left, right).padEnd(right - left, ' '));
}

// Retry with fresh seeds until a level follows every rule; after a few misses,
// take the best attempt anyway so one stubborn slot can't stall the run.
function generate(cfg, seed) {
  let best = null;
  for (let attempt = 0; attempt < 6; attempt++) {
    const r = climb(cfg, seed + attempt * 7919);
    if (r.stats.valid) return r;
    if (!best || r.stats.score > best.stats.score) best = r;
  }
  return best;
}

function climb(cfg, seed) {
  const R = mulberry32(seed);
  let g, best;
  for (let tries = 0; !best; tries++) {
    if (tries > 20000) throw new Error('No solvable starting room for config ' + JSON.stringify(cfg));
    g = randomGrid(cfg, R); best = evaluate(g, cfg);
  }
  for (let i = 0; i < cfg.iters; i++) {
    const n = mutate(g, cfg, R);
    const e = evaluate(n, cfg);
    if (e && e.score >= best.score) { g = n; best = e; }
  }
  ({ g, best } = simplify(g, best, cfg));
  return { rows: tidy(toRows(g)), stats: best };
}

// node tools/generate.js [seed] --world N   generates one world into tools/out/
// node tools/generate.js --build            assembles tools/out/* into levels.js
const OUT_DIR = path.join(__dirname, 'out');
const arg = (name) => { const i = process.argv.indexOf(name); return i < 0 ? null : process.argv[i + 1]; };

function generateWorld(wi) {
  const world = WORLDS[wi];
  const levels = world.intro.map((rows) => {
    const s = PM.solve(PM.parse(rows));
    if (!s.solvable) throw new Error(`Intro level in ${world.name} is unsolvable`);
    return { rows, par: s.moves, score: 0 };
  });
  const gen = [];
  const slots = PER_WORLD - levels.length;
  for (let k = 0; k < slots; k++) {
    const t = slots === 1 ? 1 : k / (slots - 1);
    const cfg = world.slot(t);
    const runs = [0, 1].map((r) => generate(cfg, BASE_SEED * 1000 + wi * 100 + k * 7 + r * 31));
    const { rows, stats } = runs[0].stats.score >= runs[1].stats.score ? runs[0] : runs[1];
    gen.push({ rows, par: stats.moves, score: +stats.score.toFixed(1) });
    console.error(`${world.name} ${k + 1}: par ${stats.moves}, pushes ${stats.pushes}, switches ${stats.switches}, states ${stats.states}, dead ${(stats.dead * 100).toFixed(0)}%, score ${stats.score.toFixed(1)}${stats.valid ? '' : ' (relaxed)'} use ${JSON.stringify(stats.use)}`);
    console.error(rows.map((r) => '   ' + r).join('\n'));
  }
  gen.sort((a, b) => a.score - b.score);
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, `world-${wi}.json`), JSON.stringify(levels.concat(gen).map(({ rows, par }) => ({ rows, par })), null, 1));
  console.error(`wrote world ${wi}`);
}

function build() {
  const out = WORLDS.map((w, wi) => ({
    name: w.name, title: w.title, hint: w.hint,
    levels: JSON.parse(fs.readFileSync(path.join(OUT_DIR, `world-${wi}.json`), 'utf8')),
  }));
  const file = path.join(__dirname, '..', 'site', 'levels.js');
  fs.writeFileSync(file,
    '// Generated by tools/generate.js. Every level is solver-verified; par is the optimal move count.\n' +
    'window.CHIPWALK_WORLDS = ' + JSON.stringify(out, null, 1) + ';\n');
  // The score server reads the same levels to verify submitted solutions.
  fs.writeFileSync(path.join(__dirname, '..', 'levels.json'), JSON.stringify(out));
  console.error('wrote ' + file + ' and levels.json');
}

if (process.argv.includes('--build')) build();
else if (arg('--world') !== null) generateWorld(Number(arg('--world')));
else { WORLDS.forEach((_, wi) => generateWorld(wi)); build(); }
