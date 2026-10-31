// Chipwalk score server (Cloudflare Worker + KV).
//   GET  /scores?world=N   -> { board }          top 10 for a world
//   POST /scores           -> { board, rank }    submit a finished world run
// Every submitted solution is replayed with the game's own engine, so a score
// only counts if the moves really solve each level.
import PM from '../../site/engine.js';
import WORLDS from '../../levels.json' with { type: 'json' };

const HASHES = WORLDS.map((w) => PM.worldHash(w.levels));
const HEADERS = {
  'content-type': 'application/json',
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type',
};
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: HEADERS });
const boardKey = (w) => `board:${w}:${HASHES[w]}`;
const readBoard = async (env, w) => (await env.SCORES.get(boardKey(w), 'json')) || [];
const count = (n) => Number.isInteger(n) && n >= 0 && n <= 100000;

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { headers: HEADERS });
    if (url.pathname !== '/scores') return json({ error: 'Not found.' }, 404);

    if (req.method === 'GET') {
      const w = Number(url.searchParams.get('world'));
      if (!Number.isInteger(w) || !WORLDS[w]) return json({ error: 'Unknown world.' }, 400);
      return json({ board: await readBoard(env, w) });
    }

    if (req.method === 'POST') {
      const body = await req.json().catch(() => null);
      if (!body) return json({ error: 'Send the score as JSON.' }, 400);
      const { world: w, hash, name, runs, restarts, undos } = body;
      if (!Number.isInteger(w) || !WORLDS[w]) return json({ error: 'Unknown world.' }, 400);
      if (hash !== HASHES[w]) return json({ error: 'The levels have been updated since you started. Refresh the page to play the new set.' }, 409);
      if (!PM.validName(name)) return json({ error: 'Initials must be three letters.' }, 400);
      if (!count(restarts) || !count(undos)) return json({ error: 'Restart and undo counts are invalid.' }, 400);
      const levels = WORLDS[w].levels;
      if (!Array.isArray(runs) || runs.length !== levels.length) return json({ error: 'A score needs a solution for every level in the world.' }, 400);
      let moves = 0;
      for (let i = 0; i < levels.length; i++) {
        const n = PM.verify(levels[i].rows, runs[i]);
        if (n < 0) return json({ error: `The solution for level ${i + 1} does not solve it.` }, 400);
        moves += n;
      }
      const entry = { name, moves, restarts, undos, at: Date.now() };
      const board = (await readBoard(env, w)).concat([entry]).sort(PM.compareScores).slice(0, 10);
      const rank = board.indexOf(entry);
      if (rank >= 0) await env.SCORES.put(boardKey(w), JSON.stringify(board));
      return json({ board, rank });
    }

    return json({ error: 'Use GET or POST.' }, 405);
  },
};
