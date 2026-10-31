// Runs the score server against an in-memory store: node worker/test.mjs
import assert from 'node:assert/strict';
import PM from '../site/engine.js';
import WORLDS from '../levels.json' with { type: 'json' };
import worker from './src/index.js';

const store = new Map();
const env = {
  SCORES: {
    get: async (k) => (store.has(k) ? JSON.parse(store.get(k)) : null),
    put: async (k, v) => void store.set(k, v),
  },
};
const call = async (method, path, body) => {
  const res = await worker.fetch(new Request('https://x' + path, { method, body: body && JSON.stringify(body) }), env);
  return { status: res.status, data: await res.json() };
};

// Optimal solutions from the solver, encoded the way the game sends them.
const runs = WORLDS[0].levels.map((l) => PM.solve(PM.parse(l.rows)).path.map((d) => PM.LETTER[d]).join(''));
const optimal = runs.reduce((a, r) => a + r.length, 0);
const submit = (extra) => call('POST', '/scores', { world: 0, hash: PM.worldHash(WORLDS[0].levels), name: 'ABC', runs, restarts: 0, undos: 0, ...extra });

let r = await call('GET', '/scores?world=0');
assert.equal(r.status, 200); assert.deepEqual(r.data.board, []);

r = await submit({ restarts: 2, undos: 5 });
assert.equal(r.status, 200); assert.equal(r.data.rank, 0); assert.equal(r.data.board[0].moves, optimal);

r = await submit({ name: 'XYZ' });
assert.equal(r.data.rank, 0, 'same moves, fewer retries ranks higher');

// Padding a solution with a wasted move pair still solves, but scores worse.
const padded = runs.slice(); padded[0] = padded[0].includes('u') ? 'du' + padded[0] : 'ud' + padded[0];
const pr = await submit({ name: 'PAD', runs: padded });
if (pr.status === 200) assert.equal(pr.data.board[pr.data.rank].moves, optimal + 2);

const forged = runs.slice(); forged[3] = 'u';
r = await submit({ runs: forged });
assert.equal(r.status, 400); assert.match(r.data.error, /level 4/);

r = await submit({ runs: runs.slice(0, 9) });
assert.equal(r.status, 400);

r = await submit({ name: 'ab' });
assert.equal(r.status, 400);
r = await submit({ name: 'FUK' });
assert.equal(r.status, 400);

r = await submit({ hash: 'stale' });
assert.equal(r.status, 409);

for (let i = 0; i < 12; i++) await submit({ name: 'AAA', undos: 10 + i });
r = await call('GET', '/scores?world=0');
assert.equal(r.data.board.length, 10, 'board keeps the top 10');
assert.equal(r.data.board[0].name, 'XYZ');

r = await call('GET', '/scores?world=99');
assert.equal(r.status, 400);

console.log(`score server: all checks passed (optimal World 1 total: ${optimal} moves)`);
