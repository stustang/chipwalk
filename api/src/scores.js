// Chipwalk score API, independent of where it runs.
//   GET  /scores?world=N   -> { board }          top 10 for a world
//   POST /scores           -> { board, rank }    submit a finished world run
//   GET  /likes            -> { likes }          how many people liked the game
//   POST /likes            -> { likes }          add a like (capped per network per day)
// Every submitted solution is replayed with the game's own engine, so a score only
// counts if the moves really solve each level. Boards are keyed by a fingerprint of
// each world's levels, so they start fresh when the levels change.
//
// `store` provides:
//   getBoard(world, hash)                   -> { entries, version }
//   putBoard(world, hash, entries, version) -> true, or false if someone else wrote first
//   getLikes()                              -> number
//   addLike(ip, day, max)                   -> new total, or null once that network used `max` likes that day
// Stores never keep raw IP addresses, only hashIp(secretSalt, ip).
const PM = require('../../site/engine.js');
const WORLDS = require('../../levels.json');

const HASHES = WORLDS.map((w) => PM.worldHash(w.levels));
const MAX_BODY = 50000;
const count = (n) => Number.isInteger(n) && n >= 0 && n <= 100000;
const reply = (status, body) => ({ status, body });
// One browser likes once (the game remembers); this cap stops scripts while letting a shared office network through.
const LIKES_PER_SOURCE_PER_DAY = 25;

async function handle(req, store) {
  if (req.path === '/likes') return likes(req, store);
  if (req.path !== '/scores') return reply(404, { error: 'Not found.' });

  if (req.method === 'GET') {
    const w = Number(req.query.world);
    if (!Number.isInteger(w) || !WORLDS[w]) return reply(400, { error: 'Unknown world.' });
    const { entries } = await store.getBoard(w, HASHES[w]);
    return reply(200, { board: entries });
  }

  if (req.method === 'POST') {
    if (!req.body || req.body.length > MAX_BODY) return reply(400, { error: 'Send the score as JSON.' });
    let body;
    try { body = JSON.parse(req.body); } catch (e) { return reply(400, { error: 'Send the score as JSON.' }); }
    const { world: w, hash, name, runs, restarts, undos } = body || {};
    if (!Number.isInteger(w) || !WORLDS[w]) return reply(400, { error: 'Unknown world.' });
    if (hash !== HASHES[w]) return reply(409, { error: 'The levels have been updated since you started. Refresh the page to play the new set.' });
    if (!PM.validName(name)) return reply(400, { error: 'Initials must be three letters.' });
    if (!count(restarts) || !count(undos)) return reply(400, { error: 'Restart and undo counts are invalid.' });
    const levels = WORLDS[w].levels;
    if (!Array.isArray(runs) || runs.length !== levels.length) return reply(400, { error: 'A score needs a solution for every level in the world.' });
    let moves = 0;
    for (let i = 0; i < levels.length; i++) {
      const n = PM.verify(levels[i].rows, runs[i]);
      if (n < 0) return reply(400, { error: `The solution for level ${i + 1} does not solve it.` });
      moves += n;
    }
    const entry = { name, moves, restarts, undos, at: Date.now() };
    // Optimistic concurrency: re-read and retry if another score landed in between.
    for (let attempt = 0; attempt < 5; attempt++) {
      const { entries, version } = await store.getBoard(w, HASHES[w]);
      const board = entries.concat([entry]).sort(PM.compareScores).slice(0, 10);
      const rank = board.indexOf(entry);
      if (rank < 0) return reply(200, { board, rank });
      if (await store.putBoard(w, HASHES[w], board, version)) return reply(200, { board, rank });
    }
    return reply(503, { error: 'The scoreboard is busy. Try again in a moment.' });
  }

  return reply(405, { error: 'Use GET or POST.' });
}

async function likes(req, store) {
  if (req.method === 'GET') return reply(200, { likes: await store.getLikes() });
  if (req.method === 'POST') {
    const day = new Date().toISOString().slice(0, 10);
    const total = await store.addLike(req.sourceIp || '', day, LIKES_PER_SOURCE_PER_DAY);
    if (total === null) return reply(429, { error: 'Thanks! That is plenty of likes from this network for today.' });
    return reply(200, { likes: total });
  }
  return reply(405, { error: 'Use GET or POST.' });
}

const crypto = require('crypto');
const hashIp = (salt, ip) => crypto.createHash('sha256').update(`${salt}:${ip}`).digest('hex').slice(0, 24);

// In-memory store for tests and local runs.
function memoryStore() {
  const boards = new Map();
  const salt = crypto.randomBytes(16).toString('hex');
  return {
    async getBoard(w, hash) { return boards.get(`${w}#${hash}`) || { entries: [], version: 0 }; },
    async putBoard(w, hash, entries, version) {
      const cur = boards.get(`${w}#${hash}`);
      if ((cur ? cur.version : 0) !== version) return false;
      boards.set(`${w}#${hash}`, { entries, version: version + 1 });
      return true;
    },
    likes: 0,
    sources: new Map(),
    async getLikes() { return this.likes; },
    async addLike(ip, day, max) {
      const k = `${hashIp(salt, ip)}#${day}`, n = this.sources.get(k) || 0;
      if (n >= max) return null;
      this.sources.set(k, n + 1);
      return ++this.likes;
    },
  };
}

module.exports = { handle, memoryStore, hashIp, HASHES };
