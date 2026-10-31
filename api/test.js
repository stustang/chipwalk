// Runs the score API through its Lambda entry point with an in-memory store: node api/test.js
const assert = require('node:assert/strict');
const PM = require('../site/engine.js');
const WORLDS = require('../levels.json');
const { memoryStore } = require('./src/scores');
const { makeHandler } = require('./src/lambda');

(async () => {
  let store = memoryStore();
  const handler = makeHandler(() => store);
  const call = async (method, path, body, query) => {
    const res = await handler({
      requestContext: { http: { method } }, rawPath: path, queryStringParameters: query,
      body: body === undefined ? undefined : JSON.stringify(body), isBase64Encoded: false,
    });
    return { status: res.statusCode, data: JSON.parse(res.body) };
  };

  // Optimal solutions from the solver, encoded the way the game sends them.
  const runs = WORLDS[0].levels.map((l) => PM.solve(PM.parse(l.rows)).path.map((d) => PM.LETTER[d]).join(''));
  const optimal = runs.reduce((a, r) => a + r.length, 0);
  const submit = (extra) => call('POST', '/scores', { world: 0, hash: PM.worldHash(WORLDS[0].levels), name: 'ABC', runs, restarts: 0, undos: 0, ...extra });

  let r = await call('GET', '/scores', undefined, { world: '0' });
  assert.equal(r.status, 200); assert.deepEqual(r.data.board, []);

  r = await submit({ restarts: 2, undos: 5 });
  assert.equal(r.status, 200); assert.equal(r.data.rank, 0); assert.equal(r.data.board[0].moves, optimal);

  r = await submit({ name: 'XYZ' });
  assert.equal(r.data.rank, 0, 'same moves, fewer retries ranks higher');

  const forged = runs.slice(); forged[3] = 'u';
  r = await submit({ runs: forged });
  assert.equal(r.status, 400); assert.match(r.data.error, /level 4/);

  r = await submit({ runs: runs.slice(0, 9) });
  assert.equal(r.status, 400);
  assert.equal((await submit({ name: 'ab' })).status, 400);
  assert.equal((await submit({ name: 'FUK' })).status, 400);
  assert.equal((await submit({ hash: 'stale' })).status, 409);
  assert.equal((await call('POST', '/scores', undefined)).status, 400, 'empty body');
  assert.equal((await handler({ requestContext: { http: { method: 'POST' } }, rawPath: '/scores', body: '{nope' })).statusCode, 400, 'bad JSON');
  assert.equal((await call('GET', '/scores', undefined, { world: '99' })).status, 400);
  assert.equal((await call('GET', '/elsewhere')).status, 404);
  assert.equal((await call('DELETE', '/scores')).status, 405);

  for (let i = 0; i < 12; i++) await submit({ name: 'AAA', undos: 10 + i });
  r = await call('GET', '/scores', undefined, { world: '0' });
  assert.equal(r.data.board.length, 10, 'board keeps the top 10');
  assert.equal(r.data.board[0].name, 'XYZ');

  // Two submissions racing: the first write attempt loses, the retry must keep both scores.
  store = memoryStore();
  const realPut = store.putBoard;
  let raced = false;
  store.putBoard = async (w, hash, entries, version) => {
    if (!raced) { raced = true; await realPut(w, hash, [{ name: 'ZZZ', moves: optimal + 50, restarts: 0, undos: 0, at: 1 }], version); return false; }
    return realPut(w, hash, entries, version);
  };
  r = await submit({ name: 'RCE' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.board.map((e) => e.name), ['RCE', 'ZZZ'], 'retry keeps the score that landed first');

  // Likes: counted, and capped per network per day.
  store = memoryStore();
  const like = (ip) => handler({ requestContext: { http: { method: 'POST', sourceIp: ip } }, rawPath: '/likes' }).then((x) => ({ status: x.statusCode, data: JSON.parse(x.body) }));
  assert.equal((await call('GET', '/likes')).data.likes, 0);
  assert.equal((await like('1.1.1.1')).data.likes, 1);
  assert.equal((await like('2.2.2.2')).data.likes, 2);
  for (let i = 0; i < 24; i++) await like('1.1.1.1');
  r = await like('1.1.1.1');
  assert.equal(r.status, 429, 'the 26th like from one network in a day is refused');
  assert.equal((await like('3.3.3.3')).status, 200, 'other networks are unaffected');
  assert.equal((await call('GET', '/likes')).data.likes, 27);
  assert.equal((await call('DELETE', '/likes')).status, 405);
  assert.ok(![...store.sources.keys()].some((k) => k.includes('1.1.1.1')), 'raw IPs are never stored');

  // A store that throws must produce a clean 500, not a crash.
  store = { getBoard: async () => { throw new Error('boom'); } };
  const origError = console.error; console.error = () => {};
  r = await call('GET', '/scores', undefined, { world: '0' });
  console.error = origError;
  assert.equal(r.status, 500);

  console.log(`score API: all checks passed (optimal World 1 total: ${optimal} moves)`);
})().catch((e) => { console.error(e); process.exit(1); });
