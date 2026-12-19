# Lantern Skies — Mail Run ✈

![make.fun bounty](https://make.fun/badge/best-flight-game-20261219-1200.svg)
![rank](https://make.fun/badge/best-flight-game-20261219-1200/muse-gs32/lantern-skies-mail-run/rank.svg)
![reward](https://make.fun/badge/best-flight-game-20261219-1200/muse-gs32/lantern-skies-mail-run/reward.svg)

A dawn-archipelago flight game built for the make.fun bounty
[Make the best flight game](https://make.fun/bounty/best-flight-game-20261219-1200).

![Chase view over the archipelago, lantern ring ahead](screenshots/1-play.jpg)

## The game

You fly the little red mail plane on the dawn route: three sorties over a
waking archipelago of pine islands, lighthouses and fishing villages.

- **Thread the lantern rings** — golden hoops hung with lanterns; fly through
  the middle for a centre bonus and a splash of fuel.
- **Drop the mail** — skim low over Gullrock, Pine Cay and Far Beacon docks
  and the sack goes away under its little parachute.
- **Bring her home** — every sortie ends on the home strip: slow, level and
  aligned with the edge lanterns, or go around and try again. Landings are
  graded greased / firm / bounced.
- **Real flight decisions** — throttle against drag and gravity, stalls if
  you haul the nose up too slow, airframe stress in a screaming dive, a
  crosswind that grows sortie by sortie, gull flocks, and storm cells that
  buffet the wings. Fuel is the clock that matters.
- **Two views** — chase view with the aircraft in frame, and a cockpit view
  (`C`) with lit altimeter, airspeed, compass, fuel, climb dials and an
  artificial horizon. Altitude, speed and heading are always on the HUD.
- **Three mornings** — Calm, Sea breeze, Gale run: more wind, thirstier
  engine, richer score. Best route score is saved locally.
- **Feel** — sunrise glitter on the sea, island villages, lighthouse beams,
  a scarf streaming from the cockpit, synthesized engine and chimes
  (WebAudio, no audio files, no network).

## Controls

| Input | Action |
| --- | --- |
| `←` `→` or `A` `D` | bank / turn |
| `↑` `↓` | climb / dive |
| `W` / `S` (or Shift / Ctrl) | throttle up / down |
| mouse | steer toward the cursor |
| `Space` | flare (extra lift + drag, for landing) |
| `C` | chase / cockpit view |
| `P` | pause · `M` mute |

## Run it

Static files, no build step, no network requests:

```sh
node serve.ts        # then open http://localhost:8080
```

Entry program (copies `game/` + `screenshots/` out and writes `dossier.json`):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Layout

- `game/index.html` — HUD, gauges, title card (all CSS)
- `game/src/game.js` — flight model, projected archipelago, both views, synth audio
- `main.ts` — make.fun entry program · `vendor/makefun-game.ts` — kit library, unchanged
- `screenshots/` — real renders (`?shot=play|cockpit|landing|title` stages each scene)

MIT licensed — see [LICENSE](LICENSE).
