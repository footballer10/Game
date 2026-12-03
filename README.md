# NEON ONSLAUGHT

A neon arena survivor roguelike that runs in the browser. Survive five minutes of escalating swarms, build your ship from dozens of upgrades, evolve your weapons and take down the final boss before the core overloads.

## Play

Open `index.html` through any static web host (GitHub Pages works with no build step).

## Controls

| Action | Keyboard / mouse | Gamepad |
| --- | --- | --- |
| Move | WASD or arrow keys | Left stick |
| Aim | Mouse | Right stick |
| Focus fire (slower, stronger, tighter) | Hold left click | Right trigger |
| Dash | Space or Shift | A, left bumper or left trigger |
| Ultimate | Right click or E | Y or right bumper |
| Pause | Esc or P | Start |
| Mute | M | |
| Pick an upgrade | 1–4 or click | D-pad + A |
| Reroll upgrades | R | X |

## Features

- 10 ships, each with its own starting weapon and ultimate
- 12 weapons, each with an evolution, and 12 passive upgrades
- 5 arenas with their own hazards, mini-bosses and final bosses
- Main run, Daily Challenge, Endless and Boss Rush modes
- Normal, Hard and Nightmare difficulties
- Shards, a Research Lab, 40 awards and a Codex for long-term progression
- Online leaderboard (see [FIREBASE_SETUP.md](FIREBASE_SETUP.md)), with a per-device leaderboard as the default
- Procedural synthwave soundtrack and sound effects

## Tech

Plain JavaScript modules and HTML5 Canvas with no dependencies or build step. Progress is saved in the browser's local storage and can be exported from the Settings screen.
