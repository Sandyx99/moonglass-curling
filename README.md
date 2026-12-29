# MOONGLASS — Aurora Curling on a Frozen Lake

[![make.fun competition](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125)
[![make.fun rank](https://make.fun/badge/best-curling-game-20261228-2125/Sandyx99/moonglass-curling/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125)
[![make.fun reward](https://make.fun/badge/best-curling-game-20261228-2125/Sandyx99/moonglass-curling/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125)

**Moon-Glass Lanes & Frost Scars, 12 Rinks, 24 Rival Skips, 10 Ends, 8 Shot Calls,
Free-Guard, Takeouts, Hammer, House Magnifier, Brass Measure, Career Ladder, 3 Save Slots**

Built for the [make.fun](https://make.fun) competition
["Make the best curling game"](https://make.fun/bounty/best-curling-game-20261228-2125).

![MOONGLASS menu under the aurora](screenshots/1-menu.jpg)

## The idea

Curling on a frozen lake at night, under a breathing aurora, by lantern light. The twist is
in the ice itself:

- **Moon-glass lanes** — sweeping doesn't just carry your stone farther; it *polishes a
  glowing lane into the sheet*. The next stone that crosses that lane curls far harder and
  runs freer. Build a lane early in the end, then ride it home with a big-spin Curler.
  Lanes fade a little between ends, so they are an investment, not a road.
- **Frost scars** — hard collisions gouge pale scars into the ice. A spinning stone crossing
  a scar loses its bite and runs straight. Takeout-heavy ends literally scar the sheet
  against finesse.

Every system feeds the others: sweep to build the lane, call the Curler to use it, and mind
the scars your own takeouts left behind.

## What's in the game

- **Full matches vs an AI skip** — 4, 6 or 10 ends, 8 stones per team per end thrown
  alternately, hammer tracked and passed correctly (blank ends keep it), an extra end when
  tied, and correct scoring: only the team owning the closest stone counts, for every stone
  nearer than the opponent's best.
- **Real rules** — the free-guard zone (an opponent guard between hog line and house cannot
  be removed before the fifth stone of the end; try it and your stone is removed and the
  guard restored), the hog-line rule, stones out of the sheet removed, and a **brass
  measure** animation with centimetre readouts when two stones finish too close to call.
- **8 shot calls** — Draw, Guard, Takeout, Freeze, Raise, Peel, Chip and Curler (keys 1–8).
  Each sets a target marker and suggested weight for you, and each is a real option the AI
  skip weighs by temperament: guardians protect leads behind guards, raiders hunt takeouts,
  artists live for the big-curl draw, metronomes play percentages, gamblers try the freeze
  with the game on the line.
- **Delivery you can feel** — mouse aim with an honest-partial dotted trajectory preview
  (it fades where the ice takes over), hold-to-charge weight with guard/draw/takeout markers
  on the meter, five levels of curl (A/D), a lunging delivery animation, and interactive
  sweeping (hold, or scrub the mouse) that cuts friction, straightens the stone, throws ice
  spray — and polishes the moon-glass lane.
- **Stone physics** — friction per rink, spin that bites harder as the stone slows, elastic
  stone-on-stone collisions with spin handed over in the kiss, and lane/scar effects on every
  centimetre of travel. The AI plans by simulating candidate deliveries through the same
  physics, collisions included, then throws with an error term scaled to its skill.
- **12 named rinks** from Lantern Bay in Kittilä to The Button at World's End in Antarctica,
  each with its own friction, curl, lane-polish rate, aurora palette and character — late
  rinks are championship glass where a whisper of extra weight runs through the house.
- **24 named rival skips** with homes, quotes, skill ratings and playing styles, arranged in
  a **career ladder** of eight divisions from the Lantern Division to the Moon-Glass
  Division, ending at the Aurora Skip. Beat a skip to unlock the next rung.
- **Modes** — Quick Match (pick rink, rival and ends), Career Ladder, and Practice Ice
  (free throws, clear/reset the sheet, experiment with lanes and scars).
- **House magnifier** — a brass-rimmed top-down inset appears whenever stones crowd the
  house, so centimetres are readable while the main view stays cinematic.
- **3 save slots** in `localStorage`: career progress, wins/losses, ends won, stones thrown,
  settings and last setup, per slot.
- **Synthesized sound, no audio files** — WebAudio stone hiss pitched by speed, brush scrub,
  granite clacks, shoreline crowd cheers and groans, measure ticks, a win/lose fanfare, and
  an ambient aurora pad for music. Sound and music toggle independently (N / M).
- **The night itself** — animated aurora curtains with shimmering rays, twinkling stars, a
  cratered moon, two snow ridges, ninety swaying pines, twelve flickering lanterns pooling
  light on the ice, aurora reflections in the lake, cracked blue ice, falling snow, a timber
  far-boards sign with a string of bulbs, and a photographic vignette. All drawn in code,
  every frame; no images, no network requests, works offline.

![Sweeping a curler down a polished moon-glass lane](screenshots/2-delivery.jpg)

![A crowded house decided by the brass measure](screenshots/3-house.jpg)

![The career ladder of 24 rival skips](screenshots/4-career.jpg)

## How to play

| Action | Control |
| --- | --- |
| Aim | Mouse (or ← →) — the dotted preview is honest early, then fades |
| Curl / spin | A / D (or Q / E), five levels from hard left to hard right |
| Weight | Hold mouse or SPACE to charge, release to deliver |
| Sweep | Hold mouse / SPACE or scrub the mouse while your stone slides |
| Shot call | Keys 1–8 or click the call bar |
| Pause / help | P or Esc / H |
| Music / sound | M / N |
| Practice | C clears the sheet, R resets stones (lanes and scars remain) |

## Running it

The game is plain static files — open `game/index.html` in a browser, or serve the folder:

```sh
node serve.ts   # then open http://localhost:8080
```

`main.ts` is the make.fun entry point: it copies `game/` and `screenshots/` to the output
directory and writes the dossier. Screenshot scenes are staged deterministically with
`?shot=menu|delivery|house|career&seed=N` (see `shots.json`).

## Structure

- `game/src/data.js` — the 12 rinks, 24 rival skips, 8 shot calls, help text and flavour.
- `game/src/engine.js` — sheet geometry, stone physics, moon-glass lanes, frost scars,
  scoring, free-guard rule, shot-call targets, trajectory preview and the AI skip's
  simulation-based tactical search.
- `game/src/render.js` — the frozen-lake night scene, perspective projection, stones,
  curler, brush, house magnifier and brass measure.
- `game/src/audio.js` — the WebAudio synth bank (hiss, scrub, clack, crowd, ambient pad).
- `game/src/main.js` — screens, match state machine, input, HUD, save slots, shot staging.
