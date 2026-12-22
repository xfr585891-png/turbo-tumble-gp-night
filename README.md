# Turbo Tumble GP

[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/xfr585891-png/turbo-tumble-gp-night/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/xfr585891-png/turbo-tumble-gp-night/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

A top-down kart racer on a tropical island at sunset. Eight racers, three
laps around the Sunset Palm Circuit: a tight west hairpin, a fast north
S-bend, kerbed asphalt, boost pads, item boxes — and one sandy shortcut
across the east infield that trades grip for distance.

Grab item boxes for a turbo boost, a bubble shield, an oil slick, a homing
coconut, or a star surge. Drift through corners and release for a tiered
mini-turbo. Seven AI rivals race the same line, spend their own items,
dodge your oil, and rubber-band just enough to keep the pack honest.

Everything is drawn on one canvas and every sound is synthesized with
WebAudio — no libraries, no assets, no network requests.

## Run it

```sh
node serve.ts
# then open http://localhost:8080/
```

Any static file server pointed at `game/` works just as well, for example
`python3 -m http.server --directory game 8080`.

## Controls

| Input | Action |
| --- | --- |
| Arrow keys / WASD | Accelerate, brake/reverse, steer |
| Shift or Space (hold, with steering) | Drift — release for a mini-turbo boost |
| E | Use held item |
| R | Reset kart to the racing line |
| P | Pause |
| M | Mute / unmute |
| Mouse | Click START RACE; while racing, hold the left or right half of the screen to steer that way |
| Touch | On-screen steer / drift / gas / item buttons |

## Layout

- `game/index.html` — page shell
- `game/src/track.js` — circuit spline, surfaces, decorations, grid
- `game/src/karts.js` — racers and shared kart physics (drift, spin, grip)
- `game/src/items.js` — item boxes' contents, hazards, kart contact
- `game/src/ai.js` — rival drivers: racing line, corner braking, item use
- `game/src/render.js` — island, karts, HUD, minimap, menus
- `game/src/audio.js` — synthesized engine, SFX and island music loop
- `game/src/input.js` — keyboard, mouse and touch
- `game/src/main.js` — race state, laps, positions, screenshot poses
- `main.ts` — copies `game/` + `screenshots/` to the output dir and writes
  `dossier.json` via the vendored make.fun library
- `serve.ts` — tiny static server for local play

Screenshot poses are deterministic: append `?shot=start&seed=1`,
`?shot=play&seed=1` or `?shot=end&seed=1` to the game URL.

## License

MIT — see `LICENSE`.
