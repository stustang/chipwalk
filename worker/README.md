# Chipwalk score server

A Cloudflare Worker that stores the top 10 per world in Workers KV. It replays every submitted solution with `engine.js` and accepts a score only if the moves actually solve each level. Boards are tied to a fingerprint of each world's levels, so they start fresh when the levels change.

Until this is deployed and `LEADERBOARD_URL` is set in `index.html`, the game keeps scores on each player's own computer.

## Deploy (free tier is plenty)

You need a Cloudflare account and Node.js.

```sh
cd worker
npx wrangler login
npx wrangler kv namespace create SCORES   # paste the printed id into wrangler.toml
npx wrangler deploy                       # prints the URL, e.g. https://chipwalk-scores.<you>.workers.dev
```

Then set `const LEADERBOARD_URL = 'https://chipwalk-scores.<you>.workers.dev';` in `index.html` and redeploy the site.

After regenerating levels, run `node tools/generate.js --build` (it writes `levels.json`) and `npx wrangler deploy` again so the server checks against the new levels.

## Test locally

```sh
node worker/test.mjs
```
