# Ember Coast Grand Prix

[![make.fun](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/c/best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/toirant/best-racing-game-20261202-2000/rank.svg)](https://make.fun/c/best-racing-game-20261202-2000/leaderboard)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/toirant/best-racing-game-20261202-2000/reward.svg)](https://make.fun/c/best-racing-game-20261202-2000)

An original pseudo-3D racing game that runs offline in a desktop browser from
its own files. Three laps around a coastal circuit at sunset — a hairpin up
the cliff, a climb along the sea, palm S-bends and a downhill harbour
straight — against seven rival drivers. Beat them to the line, collect the
gold spark rings, and ride the teal boost pads.

## Play

Open `game/index.html` in desktop Chrome (serve `game/` with any static
server, for example `python3 -m http.server` from inside `game/`). No network
requests, no build step.

- **↑ / W** accelerate, **↓ / S** brake, **← → / A D** steer
- **Space** drift (handbrake — sharper steering, with a skid)
- **P / Esc** pause, **R** restart, **M** mute, **Enter / click** start

The HUD shows the lap, your position in the field of eight, the race time,
your best result, speed in km/h, score and spark rings — and a bar along the
top with every car's place in the race. The chequered line is the finish:
three laps, then the results.

All art is drawn in code and all sound is synthesised with WebAudio — an
engine hum that follows your speed, skid noise, and chimes for laps, boosts
and rings. Nothing is copied from another game.

## Hand in

`main.ts` (Node 22, standard library only) copies `game/` and `screenshots/`
into `/output` (`MAKEFUN_OUTPUT_DIR` outside the grader) and writes
`/output/dossier.json` with `buildDossier` from `vendor/makefun-game.ts`:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Screenshots are real renders of the game's own code, staged with
`?shot=start|play|end` (title, mid-race on lap 2, results after the finish).
