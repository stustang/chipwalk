# Chipwalk

**Small grid puzzles for short breaks.** Collect every chip, then reach the exit. Each puzzle takes a minute or two.

**Play it at [chipwalk.com](https://chipwalk.com).** It's free, needs no sign-up, and works on your phone.

![Chipwalk demo](launch/chipwalk-demo.gif)

100 puzzles across 10 worlds, each adding one new idea:

| # | World | Mechanic |
|---|---|---|
| 1 | Warehouse | Push blocks. You can push, never pull |
| 2 | Sinkholes | Fill holes with blocks; walk into one and you fall |
| 3 | Glacier | Ice: you slide until something stops you |
| 4 | Switchyard | Switches flip every door |
| 5 | Counterweight | Gates open while their plates hold a block |
| 6 | One Way | Arrow tiles can only be entered one way |
| 7 | Fault Line | Cracked floor breaks behind you |
| 8 | Wormhole | Portals, for you and for blocks |
| 9 | Mainframe | Two-colour logic gates |
| 10 | Mirror | A twin who moves mirrored left and right |

Every puzzle has a **par**, the fewest moves possible, and every world has a **leaderboard** where each score is checked by replaying its moves.

## Contributing

Chipwalk is open source and new puzzles are very welcome. Add yours to `community/levels.json`, run `npm run verify`, and open a pull request. The verifier proves the puzzle can be solved and works out its par. See **[CONTRIBUTING.md](CONTRIBUTING.md)** for the map legend and what makes a good puzzle.

## Run it locally

Open `site/index.html` in a browser. Nothing to build. (Locally, scores stay on your computer, since the online leaderboard only accepts the live site.)

| Key | Action |
|---|---|
| Arrows / WASD | Move (swipe or use the on-screen pad on touch screens) |
| Z | Undo |
| R | Restart level |
| M / N | Sound / music on or off |
| T | Theme: Auto, Light, Dark |
| Esc | World menu |

For the tools: `npm install`, then `npm test` (score API) and `npm run verify` (every level).

## How the puzzles are made

Each world opens with a hand-made introduction, followed by generated puzzles that ramp up. For each one, the generator in `tools/generate.js`:

1. Builds a random room and **hill-climbs** it, moving walls and pieces and keeping changes that make the puzzle more interesting.
2. **Solves every candidate** with a full search of reachable positions (`site/engine.js`). The score rewards block pushes, switching between blocks, and positions you can't recover from (traps). A move budget keeps puzzles short.
3. **Rejects** puzzles where the world's mechanic isn't needed. Every block must be pushed, every Switch puzzle must flip a switch, and so on.
4. **Trims** any wall or piece whose removal doesn't make the puzzle easier.

Par is the solver's optimal move count.

## How it's built

| Path | What it is |
|---|---|
| `site/` | Everything that's online: the game (`index.html`), engine and solver (`engine.js`), levels (`levels.js`, generated), leaderboard and privacy pages, sharing and analytics (`social.js`), generated ambient music (`music.js`) |
| `api/` | Score and like API: replays every submitted run before accepting it (`npm test`) |
| `infra/` | AWS infrastructure as code (CDK) |
| `tools/` | Level generator (`generate.js`) and verifier (`verify.js`) |
| `community/` | Community puzzle submissions |
| `launch/` | Demo GIF and video (not deployed) |

The game is plain HTML, CSS and JavaScript drawn on a canvas, with no framework and no build step. Sounds and music are generated live with Web Audio.

### Hosting (for the maintainer)

Everything runs on AWS in `us-east-1`:

- **ChipwalkSite:** chipwalk.com. A private S3 bucket behind CloudFront, HTTPS, Route 53 records, clean URLs.
- **ChipwalkApi:** api.chipwalk.com. HTTP API to Lambda to DynamoDB, rate-limited, callable only from chipwalk.com.
- **ChipwalkGithub:** a role GitHub Actions assumes through OIDC (no stored keys), trusted only for the `main` branch.

Pull requests run tests and level checks only (`.github/workflows/ci.yml`), with no AWS access. Merging to `main` deploys everything (`.github/workflows/deploy.yml`).

Alerts (API errors and a $10/month budget for resources tagged `project=chipwalk`) go to the address in the `ALERT_EMAIL` repository variable. To deploy by hand, sign the AWS CLI in, then run `ALERT_EMAIL=you@example.com npm run deploy -- --require-approval never`.

## Credits

Inspired by the Chrome dinosaur game, Circuit Dude and Chip's Challenge. Built with [Claude](https://claude.ai) as coding partner.

## License

[MIT](LICENSE)
