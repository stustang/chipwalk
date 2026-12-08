# Chipwalk

Small grid puzzles for short breaks. Collect every chip, then reach the exit.

Ten worlds of ten puzzles, each adding one idea: Push, Fill (holes), Slide (ice), Switch (flip doors), Weight (pressure plates), Arrow (one-way tiles), Crumble (floor that breaks behind you), Warp (portals), Circuit (two-colour logic gates) and Twin (a mirrored partner).

**Play:** open `site/index.html` in a browser. Nothing to install. Live at https://chipwalk.com once deployed.

| Key | Action |
|---|---|
| Arrows / WASD | Move (swipe on touch screens) |
| Z | Undo |
| R | Restart level |
| M | Sound on/off |
| N | Music on/off |
| T | Theme: Auto, Light, Dark |
| Esc | World menu |

Progress saves at the end of each 10-puzzle world. Leaving mid-world means starting that world over. Each checkpoint shows a code that unlocks the world on another computer.

## Files

- `site/`: everything that goes online. `index.html` (the game), `engine.js` (move rules and solver, shared with the generator and score server) and `levels.js` (generated, don't edit by hand).
- `levels.json`: the same level set for the score server. Generated.
- `site/leaderboard.html`: the public leaderboard page (chipwalk.com/leaderboard).
- `site/music.js`: optional ambient music generated live with Web Audio (no audio files), with a mood per world. Off by default; Music button or N.
- `site/privacy.html`: privacy page (chipwalk.com/privacy) with an analytics on/off switch.
- `site/social.js`: share dialog (LinkedIn, X, Facebook, Reddit, Bluesky, WhatsApp, email, copy link, native share), the like counter, Google Analytics (`G-JXJQ8SHWJE`, live site only) with Consent Mode: off by default in the EU, UK and Switzerland, a consent banner for European time zones, and `track()` for gameplay and share events. Share buttons are plain links, so no third-party scripts load.
- `site/og.png`, `favicon.svg`, `apple-touch-icon.png`, `icon-*.png`, `manifest.webmanifest`: link preview image, icons and the web app manifest (Add to Home Screen).
- `launch/`: launch assets such as the demo GIF. Not deployed. (Music previews render into `launch/music-previews/`, which git ignores.)
- `api/`: the score and likes API. Likes are capped per network per day; IP addresses are only stored as hashes with a secret salt.
- `api/` files: `src/scores.js` is the logic, `src/lambda.js` the AWS entry point, `test.js` the tests (`npm test`).
- `infra/`: AWS infrastructure as code (CDK). See below.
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

Everything runs in `us-east-1` and is defined with AWS CDK in `infra/`:

- `ChipwalkSite`: chipwalk.com. Private S3 bucket behind CloudFront, HTTPS certificate, Route 53 records, clean URLs (`/leaderboard`).
- `ChipwalkApi`: api.chipwalk.com. HTTP API -> Lambda (`api/`, replays every submitted run) -> DynamoDB, rate-limited, callable only from chipwalk.com.
- `ChipwalkGithub`: a role GitHub Actions assumes through OIDC (no stored keys), limited to the `main` branch of this repo.

**Alerts:** set `alertEmail` in `infra/cdk.json` to get emails for API errors and a monthly budget (default $10) covering resources tagged `project=chipwalk`. The tag must be activated once under Billing → Cost allocation tags for the budget to see it.

**Automatic:** every push to `main` runs the API tests and deploys all stacks (`.github/workflows/deploy.yml`). The workflow reads the role from the repo variable `AWS_DEPLOY_ROLE_ARN`.

**By hand**, after signing the AWS CLI in (`aws login`):

```sh
npm install
npm test
npm run deploy -- --require-approval never
```
