[![make.fun](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/c/best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/htyo00/best-soccer-game-20261207/rank.svg)](https://make.fun/c/best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/htyo00/best-soccer-game-20261207/reward.svg)](https://make.fun/c/best-soccer-game-20261207-1600)

# Kampung Cup — night match under the floodlights

A 5-a-side street soccer game, built for the
[make.fun best soccer game bounty](https://make.fun/c/best-soccer-game-20261207-1600).
Four original clubs to pick from, a night match under floodlights, two 45-minute
halves, and a match that can end.

## Play it

Serve `game/` with any static server and open `game/index.html` in desktop Chrome:

```sh
node serve.ts   # then open http://localhost:8080
```

No network requests: every script is a file under `game/`, and every sound is
synthesised with WebAudio.

## Controls

- **WASD / Arrow keys** — move the ringed shirt (the home player nearest the ball)
- **Shift** — sprint (drains stamina, recovers while walking or standing)
- **Space / X** — pass to the best team-mate
- **Hold C / Z, then release** — charged shot (tap for a weak shot, hold up to 0.7s for a rocket)
- **Click** — pass toward the click; **Shift+click** — quick shot toward the click; **hold Right-click, release** — charged shot toward the click
- **← / → on the title screen (or click a club chip)** — pick your club; the away club is the next one along
- **P / Esc** — pause

## The game

- Pick from four clubs (Kancil, Komodo, Garuda, Badak) on the title screen
- Passing, pressing, charged shooting and stamina that reward shaping a move
- Team-mates spread into space; the nearest opponents press the carrier; the keeper
  guards his line, rushes loose balls and parries fast shots
- Throw-ins, corners and goal kicks; kick-off after every goal; half time, then full time
  with a result screen and match stats (shots, passes, saves)
- A match feed of the last three events (goals, saves, half/full time) with the minute
- A crowd in tiered stands that bounces and roars on every goal, with synthesised
  kicks, whistles and cheers

## Layout

- `game/src/config.js` — tuning, teams, pitch
- `game/src/world.js` — rules, ball physics, goals, restarts, the clock
- `game/src/ai.js` — team-mates, opponents and the keeper
- `game/src/render.js` — pitch, crowd, players, scoreboard, banners
- `game/src/audio.js` — synthesised sounds (WebAudio, no files)
- `game/src/input.js` — keyboard and mouse
- `game/src/shots.js` — the deterministic screenshot scenes (`?shot=start|play|goal|end`)
- `game/src/main.js` — boot and the game loop

## Handing it in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` copies `game/` and `screenshots/` to the output directory and writes
`dossier.json` with the kit's `vendor/makefun-game.ts`.

## License

MIT — see [LICENSE](LICENSE).
