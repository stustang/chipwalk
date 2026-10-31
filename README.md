# Chipwalk

Small grid puzzles for short breaks. Collect every chip, then reach the exit.

Ten worlds of ten puzzles, each adding one idea: Push, Fill (holes), Slide (ice), Switch (flip doors), Weight (pressure plates), Arrow (one-way tiles), Crumble (floor that breaks behind you), Warp (portals), Twin (a mirrored partner) and Circuit (two-colour logic gates).

**Play:** open `site/index.html` in a browser. Nothing to install. Live at https://chipwalk.com once deployed.

| Key | Action |
|---|---|
| Arrows / WASD | Move (swipe on touch screens) |
| Z | Undo |
| R | Restart level |
| M | Sound on/off |
| Esc | World menu |

Progress saves at the end of each 10-puzzle world. Leaving mid-world means starting that world over. Each checkpoint shows a code that unlocks the world on another computer.

## Files

- `site/`: everything that goes online. `index.html` (the game), `engine.js` (move rules and solver, shared with the generator and score server) and `levels.js` (generated, don't edit by hand).
- `levels.json`: the same level set for the score server. Generated.
- `infra/`: AWS hosting as code (CDK): S3 + CloudFront + HTTPS certificate + Route 53 records for chipwalk.com.
- `worker/`: optional online score server (Cloudflare Worker). It replays every submitted solution to reject fake scores.
- `tools/generate.js`: builds `levels.js`. Run `node tools/generate.js [seed]`.

## How levels are made

Each world has a few hand-made intro levels, then generated slots that ramp up in size and piece count. For each slot the generator:

1. Builds a random room and **hill-climbs** it: moves walls and pieces around and keeps changes that make the puzzle score higher.
2. **Solves every candidate** with a full search of reachable positions. The score rewards block pushes, switching between blocks, and the share of positions you can't recover from (traps). A slot's move budget keeps puzzles short.
3. **Rejects** levels where any block goes unused in the optimal solution.
4. **Trims** each wall and block whose removal doesn't make the puzzle easier, then walls off unreachable space.

Par is the optimal move count from the solver.

Each world also names the mechanic its levels must use (`must` in `tools/generate.js`), so a Switch level only counts if its solution flips a switch and passes a door. The legend for every tile is at the top of `engine.js`.

To add a world, add an entry to `WORLDS` in `tools/generate.js`, run `node tools/generate.js --world N` then `--build`, and add a code to `CODES` in `index.html`.

## Deploy to AWS

One-time setup: sign the AWS CLI in (`aws login`), then:

```sh
cd infra
npm install
npx cdk bootstrap     # once per AWS account/region
npx cdk deploy        # creates or updates the site and uploads site/
```

Each `cdk deploy` uploads `site/` and clears the CloudFront cache, so changes are live within a minute or two.
