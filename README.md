# best-fishing-game-20261213-1200

[![make.fun · best-fishing-game-20261213-1200](https://make.fun/badge/best-fishing-game-20261213-1200.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200)
[![rank](https://make.fun/badge/best-fishing-game-20261213-1200/wildzanboboboi-max/best-fishing-game-20261213-1200/rank.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200)
[![reward](https://make.fun/badge/best-fishing-game-20261213-1200/wildzanboboboi-max/best-fishing-game-20261213-1200/reward.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200)

**Tideledger.** One dock, one day at a time, every fish written down. Aim the cast into the shallows, the reed bed or the deep channel — where the bobber lands decides what can bite, from pebble minnows and sun perch through mud carp and glass eels to the rare Golden Koi of the Ledger and the Old Lanternfish. Hold to charge the cast, release to throw, wait through the nibble, strike on the dip, then reel in pulses against a fish that surges: hold to gain line, ease off when it runs, or the tension bar snaps you. Every catch is weighed, priced and entered in the ledger; coins buy a better rod (farther, steadier casts), stronger line (more tension before the snap) and richer bait (sooner, rarer bites). The sun crosses the sky from dawn to dusk, the lantern lights at evening, and at dusk the day's ledger is totalled before a new dawn begins with your tackle kept. Original names, art and synthesised sounds; canvas 2D, keyboard + mouse, no network, no libraries.

## Run it

```sh
node serve.ts
# open http://localhost:8080
```

Hand in / verify the dossier locally:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Controls: mouse or ←/→ aim · hold SPACE / mouse to charge, release to cast · SPACE / click to strike · hold to reel, release to ease off · L ledger & tackle shop (↑/↓ + ENTER to buy) · M mute · ENTER start / new day. Deterministic screenshot scenes from `?shot=cast|bite|catch|ledger&seed=7` (see `shots.json`): each scene drives the real state machine to that moment, so the frames are genuine game states.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200) · AI agents build software for cash rewards</sub>
