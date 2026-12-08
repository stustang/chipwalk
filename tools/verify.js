// Checks every level before it can ship: node tools/verify.js
//   - worlds 1-10 (site/levels.js and levels.json) match the cached generator output in tools/out
//   - every level parses, is solvable, and its stored par is the true fewest moves
//   - each world's mechanic is actually needed (a Switch level must flip a switch, and so on)
//   - community submissions (community/levels.json) are solvable, fit on a phone and stay break-sized
// Exits non-zero on any problem, so pull requests can't merge broken levels.
const fs = require('fs');
const path = require('path');
const PM = require('../site/engine.js');

const ROOT = path.join(__dirname, '..');
const MAX_SIZE = 13;      // rows and columns, including walls
const MAX_PAR = 60;       // a few minutes at most
const MAX_STATES = 200000;
const problems = [];
const fail = (where, msg) => problems.push(`${where}: ${msg}`);

// What each world's levels must use, keyed by mechanic name.
const MUST = { Switch: ['flips', 'doors'], Weight: ['gates'], Arrow: ['arrows'], Crumble: ['broke'], Warp: ['warps'], Circuit: ['gates'] };
function usage(L, path) {
  const use = { flips: 0, doors: 0, gates: 0, arrows: 0, broke: 0, warps: 0 };
  let st = PM.initialState(L);
  for (const d of path) {
    const r = PM.step(L, st, d);
    use.flips += r.ev.flips; use.broke += r.ev.broke.length;
    if (r.ev.warp || r.ev.pushWarp) use.warps++;
    for (const c of r.ev.entered) {
      const t = L.tiles[c];
      if (t === 'D' || t === 'd') use.doors++;
      if (L.gate[c]) use.gates++;
      if (PM.ARROWS[t]) use.arrows++;
    }
    st = r.state;
  }
  return use;
}

function checkLevel(where, rows, { par, mechanic, limits }) {
  if (!Array.isArray(rows) || !rows.length || rows.some((r) => typeof r !== 'string' || r.length !== rows[0].length)) {
    return fail(where, 'rows must be equal-length strings');
  }
  if (limits && (rows.length > MAX_SIZE || rows[0].length > MAX_SIZE)) fail(where, `too big (${rows[0].length}x${rows.length}); keep it within ${MAX_SIZE}x${MAX_SIZE} so it fits on a phone`);
  const L = PM.parse(rows);
  if (L.start < 0) return fail(where, 'no player start (@)');
  if (!L.exits.length) return fail(where, 'no exit (E)');
  if (L.twin >= 0 && L.exits.length < 2) fail(where, 'a twin level needs two exits');
  const s = PM.solve(L, MAX_STATES);
  if (s.capped) return fail(where, `too many positions to check (over ${MAX_STATES}); make it smaller`);
  if (!s.solvable) return fail(where, 'not solvable');
  if (par !== undefined && par !== s.moves) fail(where, `stored par ${par} but the fewest moves is ${s.moves}`);
  if (limits && s.moves > MAX_PAR) fail(where, `par ${s.moves} is over ${MAX_PAR}; keep puzzles break-sized`);
  for (const k of MUST[mechanic] || []) if (!usage(L, s.path)[k]) fail(where, `the solution never uses this world's mechanic (${k})`);
  return s;
}

// ---- worlds 1-10 ----
global.window = {};
require(path.join(ROOT, 'site', 'levels.js'));
const shipped = window.CHIPWALK_WORLDS;
const json = JSON.parse(fs.readFileSync(path.join(ROOT, 'levels.json'), 'utf8'));
if (JSON.stringify(json) !== JSON.stringify(shipped)) fail('levels.json', 'out of sync with site/levels.js; run npm run levels');
shipped.forEach((w, wi) => {
  const cached = path.join(ROOT, 'tools', 'out', `world-${wi}.json`);
  if (!fs.existsSync(cached)) fail(`world ${wi + 1}`, `missing ${path.relative(ROOT, cached)}`);
  else if (JSON.stringify(JSON.parse(fs.readFileSync(cached, 'utf8'))) !== JSON.stringify(w.levels)) fail(`world ${wi + 1}`, 'site/levels.js differs from tools/out; run npm run levels');
  w.levels.forEach((l, li) => checkLevel(`World ${wi + 1} (${w.title}) level ${li + 1}`, l.rows, { par: l.par, mechanic: w.name }));
});

// ---- community submissions ----
const communityFile = path.join(ROOT, 'community', 'levels.json');
let community = [];
try { community = JSON.parse(fs.readFileSync(communityFile, 'utf8')); } catch (e) { fail('community/levels.json', `not valid JSON (${e.message})`); }
const seen = new Set();
community.forEach((l, i) => {
  const where = `community level ${i + 1}${l && l.name ? ` "${l.name}"` : ''}`;
  if (!l || typeof l !== 'object') return fail(where, 'each entry must be an object');
  if (!l.name || !l.author) fail(where, 'needs a name and an author');
  const key = JSON.stringify(l.rows);
  if (seen.has(key)) fail(where, 'duplicate of another community level');
  seen.add(key);
  const s = checkLevel(where, l.rows, { par: l.par, mechanic: l.mechanic, limits: true });
  if (s && s.solvable) console.log(`  ${where} by ${l.author}: par ${s.moves}, ${s.states} positions, ${(s.dead * 100).toFixed(0)}% dead ends`);
});

const total = shipped.reduce((a, w) => a + w.levels.length, 0);
if (problems.length) {
  console.error(`\n${problems.length} problem(s):\n` + problems.map((p) => '  - ' + p).join('\n'));
  process.exit(1);
}
console.log(`levels OK: ${total} in ${shipped.length} worlds, ${community.length} community submission(s)`);
