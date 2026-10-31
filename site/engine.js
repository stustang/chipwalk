// Chipwalk engine: level parsing, move rules and a breadth-first solver.
// Shared by the game (browser), the level generator and the score server (node).
//
// Level legend:
//   #  wall          .  floor        _  ice (you slide until something stops you)
//   @  player start  E  exit         c  chip (collect all to open the exits)
//   B  block         O  hole (blocks fill it, then it is floor; step in and you fall)
//   b  block on ice  C  chip on ice   (space) empty void outside the room
//   s  switch: stepping on it flips every switch door
//   D  switch door, starts closed     d  switch door, starts open
//   p  plate, channel A               r  plate, channel B
//   G  gate A, open while A is on     g  gate A, open while A is off
//   H  gate B, open while B is on     h  gate B, open while B is off
//      (a channel is on while every one of its plates holds a block or a walker)
//   ^ v < >  arrow: can only be entered moving that way
//   x  cracked floor: breaks into a hole once you walk off it
//   T  portal: portals pair up in reading order; stepping in moves you to its twin
//   Y  twin: moves with you, mirrored left/right; both must stand on exits to win
(function (root) {
  const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  const DIR_KEYS = ['up', 'down', 'left', 'right'];
  const MIRROR = { up: 'up', down: 'down', left: 'right', right: 'left' };
  const ARROWS = { '^': 'up', v: 'down', '<': 'left', '>': 'right' };
  const GATES = { G: [0, false], g: [0, true], H: [1, false], h: [1, true] };
  const STATIC = '#._EsDdprGgHh^v<>xT';

  function parse(rows) {
    const h = rows.length, w = rows[0].length;
    const L = {
      w, h, rows, tiles: [], start: -1, twin: -1, exits: [], blocks: [], chips: [], holes: [],
      holeInit: 0, plates: [[], []], gate: {}, portal: {}, cracks: [],
    };
    const portals = [];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const ch = rows[y][x], i = y * w + x;
        let t = '.';
        if (ch === ' ') t = '#';
        else if (ch === 'b' || ch === 'C') t = '_';
        else if (STATIC.includes(ch)) t = ch;
        if (ch === '@') L.start = i;
        if (ch === 'Y') L.twin = i;
        if (ch === 'E') L.exits.push(i);
        if (ch === 'B' || ch === 'b') L.blocks.push(i);
        if (ch === 'c' || ch === 'C') L.chips.push(i);
        if (ch === 'O') { L.holeInit |= 1 << L.holes.length; L.holes.push(i); }
        if (ch === 'x') { L.cracks.push(i); L.holes.push(i); }
        if (ch === 'p') L.plates[0].push(i);
        if (ch === 'r') L.plates[1].push(i);
        if (GATES[ch]) L.gate[i] = GATES[ch];
        if (ch === 'T') portals.push(i);
        L.tiles.push(t);
      }
    }
    for (let k = 0; k + 1 < portals.length; k += 2) { L.portal[portals[k]] = portals[k + 1]; L.portal[portals[k + 1]] = portals[k]; }
    L.exit = L.exits[0];
    L.chipIdx = new Array(w * h).fill(-1);
    L.chips.forEach((c, k) => (L.chipIdx[c] = k));
    L.holeIdx = new Array(w * h).fill(-1);
    L.holes.forEach((c, k) => (L.holeIdx[c] = k));
    return L;
  }

  function initialState(L) {
    return {
      p: L.start, q: L.twin,
      blocks: L.blocks.slice().sort((a, b) => a - b),
      chips: L.chips.length ? (2 ** L.chips.length) - 1 : 0,
      holes: L.holeInit, broken: 0, flip: 0,
      won: false, fell: false,
    };
  }

  const key = (s) => s.p + ',' + s.q + ',' + s.blocks.join('.') + ',' + s.chips + ',' + s.holes + ',' + s.broken + ',' + s.flip;

  // Is a channel on? `walkers` are the cells of walkers that count as standing on plates.
  function channelOn(L, blocks, ch, walkers) {
    const pl = L.plates[ch];
    return pl.length > 0 && pl.every((c) => blocks.indexOf(c) >= 0 || walkers.indexOf(c) >= 0);
  }
  function gateOpen(L, blocks, c, walkers) {
    const g = L.gate[c];
    if (!g) return true;
    const on = channelOn(L, blocks, g[0], walkers);
    return g[1] ? !on : on;
  }
  const doorOpen = (L, c, flip) => (L.tiles[c] === 'D' ? flip === 1 : L.tiles[c] === 'd' ? flip === 0 : true);

  // Returns { state, ev } for a move, or null if nothing changes.
  // Walking or sliding into an open hole is a fall: the state has fell = true and no further moves.
  function step(L, s, dir) {
    if (s.won || s.fell) return null;
    const W = L.w;
    const nb = (i, d) => {
      const [dx, dy] = DIRS[d];
      const x = (i % W) + dx, y = ((i / W) | 0) + dy;
      return x < 0 || y < 0 || x >= W || y >= L.h ? -1 : y * W + x;
    };
    let { p, q, chips, holes, broken, flip } = s;
    let blocks = s.blocks;
    const ev = { push: null, fill: -1, got: [], path: [], won: false, fell: false, warp: null, flips: 0, broke: [], twinFrom: q, twinPath: [], entered: [] };
    const openHole = (c) => L.holeIdx[c] >= 0 && (holes >> L.holeIdx[c]) & 1;
    const chipHere = (c) => L.chipIdx[c] >= 0 && (chips >> L.chipIdx[c]) & 1;
    const hasBlock = (c) => blocks.indexOf(c) >= 0;
    const lockedExit = (c) => L.tiles[c] === 'E' && chips !== 0;
    // Can a walker step into c moving in direction d? `others` = the other walker's cell (it can hold plates).
    const blockedFor = (c, d, others) =>
      c < 0 || L.tiles[c] === '#' || lockedExit(c) || !doorOpen(L, c, flip) || !gateOpen(L, blocks, c, others) ||
      (ARROWS[L.tiles[c]] && ARROWS[L.tiles[c]] !== d) || hasBlock(c) || others.indexOf(c) >= 0;
    const fallState = () => ({ state: { p, q, blocks, chips, holes, broken, flip, won: false, fell: true }, ev });
    // Walking off cracked floor breaks it into a hole.
    const leave = (c) => {
      const k = L.holeIdx[c];
      if (k >= 0 && L.tiles[c] === 'x' && !((broken >> k) & 1)) { broken |= 1 << k; holes |= 1 << k; ev.broke.push(c); }
    };
    const arrive = (c) => {
      if (chipHere(c)) { chips &= ~(1 << L.chipIdx[c]); ev.got.push(c); }
      if (L.tiles[c] === 's') { flip ^= 1; ev.flips++; }
    };

    // ---- the player ----
    let moved = false;
    const t = nb(p, dir);
    const others = q >= 0 ? [q] : [];
    const passable = t >= 0 && L.tiles[t] !== '#' && !lockedExit(t) && doorOpen(L, t, flip) && gateOpen(L, blocks, t, others) &&
      !(ARROWS[L.tiles[t]] && ARROWS[L.tiles[t]] !== dir) && t !== q;
    if (passable && openHole(t)) { leave(p); p = t; ev.path.push(t); ev.fell = true; return fallState(); }
    let canGo = passable;
    if (canGo && hasBlock(t)) {
      // Push: blocks never enter doors, gates, exits or chips, and obey arrows.
      let b2 = nb(t, dir);
      const blockBlocked = (c) => c < 0 || L.tiles[c] === '#' || L.tiles[c] === 'E' || L.tiles[c] === 'D' || L.tiles[c] === 'd' ||
        L.gate[c] || hasBlock(c) || chipHere(c) || c === q || (ARROWS[L.tiles[c]] && ARROWS[L.tiles[c]] !== dir);
      let dest = b2, warped = false;
      if (!blockBlocked(b2) && L.portal[b2] !== undefined && !openHole(b2)) {
        const far = L.portal[b2];
        if (hasBlock(far) || chipHere(far) || far === q || far === p) dest = -1;
        else { dest = far; warped = true; }
      }
      if (blockBlocked(b2) || dest < 0) canGo = false;
      else {
        blocks = blocks.filter((b) => b !== t);
        if (openHole(dest)) { holes &= ~(1 << L.holeIdx[dest]); ev.fill = dest; }
        else { blocks.push(dest); blocks.sort((a, b) => a - b); }
        ev.push = [t, dest]; ev.pushWarp = warped;
      }
    }
    if (canGo && L.portal[t] !== undefined) {
      const far = L.portal[t];
      if (hasBlock(far) || far === q) canGo = false;
    }
    if (canGo) {
      moved = true;
      leave(p); p = t; ev.path.push(t); ev.entered.push(t); arrive(t);
      if (L.portal[t] !== undefined) { const far = L.portal[t]; ev.warp = [t, far]; p = far; ev.path.push(far); arrive(far); }
      else {
        while (L.tiles[p] === '_') {
          const n = nb(p, dir);
          if (n < 0 || n === q || L.tiles[n] === '#' || lockedExit(n) || !doorOpen(L, n, flip) || !gateOpen(L, blocks, n, others) ||
            hasBlock(n) || (ARROWS[L.tiles[n]] && ARROWS[L.tiles[n]] !== dir)) break;
          if (L.tiles[p] === 'E' && chips === 0 && q < 0) break;
          leave(p);
          if (openHole(n)) { p = n; ev.path.push(n); ev.fell = true; return fallState(); }
          p = n; ev.path.push(n); ev.entered.push(n); arrive(n);
          if (L.portal[n] !== undefined) {
            const far = L.portal[n];
            if (hasBlock(far) || far === q) break;
            ev.warp = [n, far]; p = far; ev.path.push(far); arrive(far); break;
          }
        }
      }
    }

    // ---- the twin (mirrored left/right; it never pushes) ----
    if (q >= 0) {
      const td = MIRROR[dir], t2 = nb(q, td);
      if (t2 >= 0 && !blockedFor(t2, td, [p])) {
        moved = true;
        if (openHole(t2)) { leave(q); q = t2; ev.twinPath.push(t2); ev.fell = true; return fallState(); }
        leave(q); q = t2; ev.twinPath.push(t2); arrive(t2);
      }
    }
    if (!moved) return null;

    const won = q >= 0
      ? chips === 0 && L.tiles[p] === 'E' && L.tiles[q] === 'E'
      : chips === 0 && L.tiles[p] === 'E';
    ev.won = won;
    return { state: { p, q, blocks, chips, holes, broken, flip, won, fell: false }, ev };
  }

  // Full reachable-state search. Returns optimal solution plus difficulty stats:
  //   moves    optimal number of moves
  //   pushes   block pushes in that solution
  //   states   number of reachable states
  //   dead     fraction of reachable states from which the level can no longer be won
  function solve(L, cap = 200000, keepStates = false) {
    const start = initialState(L);
    const idx = new Map([[key(start), 0]]);
    const states = [start], parent = [-1], via = [null], rev = [[]];
    const goals = [];
    for (let q = 0; q < states.length; q++) {
      const s = states[q];
      if (s.won) { goals.push(q); continue; }
      for (const d of DIR_KEYS) {
        const r = step(L, s, d);
        if (!r || r.state.fell) continue;
        const k = key(r.state);
        let j = idx.get(k);
        if (j === undefined) {
          if (states.length >= cap) return { solvable: false, capped: true };
          j = states.length;
          idx.set(k, j);
          states.push(r.state); parent.push(q); via.push(d); rev.push([]);
        }
        rev[j].push(q);
      }
    }
    if (!goals.length) return { solvable: false, states: states.length };
    // Reverse search from every winning state marks the states that can still win.
    const alive = new Uint8Array(states.length);
    const stack = goals.slice();
    goals.forEach((g) => (alive[g] = 1));
    while (stack.length) {
      for (const pq of rev[stack.pop()]) if (!alive[pq]) { alive[pq] = 1; stack.push(pq); }
    }
    let deadCount = 0;
    for (let i = 0; i < states.length; i++) if (!alive[i]) deadCount++;
    // BFS order means the first goal found is optimal.
    const path = [];
    for (let q = goals[0]; parent[q] >= 0; q = parent[q]) path.push(via[q]);
    path.reverse();
    let s = start, pushes = 0;
    for (const d of path) {
      const r = step(L, s, d);
      if (r.ev.push) pushes++;
      s = r.state;
    }
    return {
      solvable: true, moves: path.length, path, pushes,
      states: states.length, dead: deadCount / states.length,
      all: keepStates ? states : undefined,
    };
  }

  // ---- leaderboard helpers, shared by the game and the score server ----
  // A solution is stored as a string of u/d/l/r, one letter per move.
  const LETTER = { up: 'u', down: 'd', left: 'l', right: 'r' };
  const FROM_LETTER = { u: 'up', d: 'down', l: 'left', r: 'right' };

  // Replays a solution. Returns its move count if it solves the level, otherwise -1.
  function verify(rows, solution) {
    if (typeof solution !== 'string' || !/^[udlr]{1,2000}$/.test(solution)) return -1;
    const L = parse(rows);
    let s = initialState(L);
    for (const ch of solution) {
      const r = step(L, s, FROM_LETTER[ch]);
      if (!r) return -1;
      s = r.state;
    }
    return s.won ? solution.length : -1;
  }

  // Fingerprint of a world's levels, so scores reset when the levels change.
  function worldHash(levels) {
    const text = JSON.stringify(levels.map((l) => l.rows));
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  // Three letters, arcade style, minus the obvious ones.
  const BLOCKED = ['ASS', 'FUK', 'FUC', 'FCK', 'FKU', 'CUM', 'SEX', 'TIT', 'DIK', 'DIC', 'COK', 'CNT', 'KKK', 'NIG', 'NGR', 'FAG', 'JIZ', 'KYS', 'SHT', 'VAG', 'RAP', 'NAZ', 'PNS', 'XXX'];
  const validName = (n) => typeof n === 'string' && /^[A-Z]{3}$/.test(n) && !BLOCKED.includes(n);

  // Rank order: fewest moves, then fewest restarts + undos, then whoever got there first.
  const compareScores = (a, b) => a.moves - b.moves || (a.restarts + a.undos) - (b.restarts + b.undos) || a.at - b.at;

  const api = {
    DIRS, DIR_KEYS, ARROWS, GATES, parse, initialState, step, solve, key, channelOn, gateOpen, doorOpen,
    LETTER, verify, worldHash, validName, compareScores,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Chipwalk = api;
})(typeof window !== 'undefined' ? window : globalThis);
