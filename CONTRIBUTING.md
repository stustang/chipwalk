# Contributing to Chipwalk

Thanks for helping. New puzzles are the most welcome contribution, followed by fixes and small improvements that keep the game simple.

## Submitting a puzzle

Puzzles go in [`community/levels.json`](community/levels.json). The best ones are gathered into community worlds after Worlds 1–10. The original ten worlds stay fixed, because changing their levels would reset their leaderboards.

1. Fork the repo and add your puzzle to the end of `community/levels.json`:

   ```json
   {
     "name": "Corner Pocket",
     "author": "your-github-username",
     "mechanic": "Push",
     "rows": [
       "#######",
       "#@.#..#",
       "#.B..c#",
       "#..#B.#",
       "###.E.#",
       "  #####"
     ]
   }
   ```

2. Run the checks (Node.js 20 or newer):

   ```sh
   npm install
   npm run verify
   ```

   The verifier proves your puzzle can be solved, works out its par (the fewest moves), and prints how many dead ends it has. A higher dead-end percentage usually means a more interesting puzzle.

3. Open a pull request. The same checks run automatically.

### The map legend

| Tile | Meaning |
|---|---|
| `#` | wall (a space is empty void outside the room) |
| `.` | floor |
| `@` | player start |
| `E` | exit (two for twin puzzles) |
| `c` | chip: collect them all to open the exits |
| `B` | block you can push |
| `O` | hole: push a block in to fill it; walk in and you fall |
| `_` | ice: you slide until something stops you |
| `s` | switch, flipping `D` (door, starts closed) and `d` (door, starts open) |
| `p` / `r` | plate, teal / violet |
| `G` / `H` | gate that opens while its colour's plates are all pressed (teal / violet) |
| `g` / `h` | ringed gate that opens while its colour is *not* powered |
| `^ v < >` | arrow: can only be entered moving that way |
| `x` | cracked floor: breaks into a hole when you walk off it |
| `T` | portal: portals pair up in reading order |
| `Y` | your twin, who moves mirrored left and right |

The full rules are at the top of [`site/engine.js`](site/engine.js).

### What makes a good Chipwalk puzzle

- **One idea, done well.** Use one mechanic, or two at most, and make sure the solution actually needs it.
- **Break-sized.** At most 13×13 tiles, including walls, so it fits on a phone, and a par of 60 moves or fewer. Most good puzzles have a par of 10–30.
- **Every piece earns its place.** If removing a block or wall doesn't make the puzzle easier, remove it.
- **Fair.** You should be able to see why you got stuck, then undo and try again.

## Code changes

- Keep it simple. No frameworks or build step for the site, and no new dependencies without a good reason.
- `npm test` and `npm run verify` must pass.
- Changes to `site/` show up at https://chipwalk.com when the maintainer merges them, so describe what you changed and how you checked it in the pull request.
- Level generation lives in `tools/generate.js`. Regenerating Worlds 1–10 is a maintainer decision because it resets leaderboards.

## Pull requests and deploys

Pull requests run tests and checks only. They never have access to the hosting. Merging to `main` deploys the site, so the maintainer reviews every change first.
