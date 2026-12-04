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

On touch screens, drag on the left half to move and on the right half to aim, and tap the on-screen DASH, ULT and pause buttons.

## Features

- 10 ships, each with its own starting weapon and ultimate
- 12 weapons, each with an evolution, and 12 passive upgrades
- 5 arenas with their own hazards, mini-bosses and final bosses, plus a secret sixth arena (THE CORE) with a four-phase true final boss
- Main run, Daily Challenge, Endless, Boss Rush and Gauntlet modes
- Online co-op for two players: shared team XP, both pilots pick their own upgrades on each level-up, and downed pilots can be revived
- Challenge links: send a friend your exact ship, arena and upgrade offers and see who scores higher
- Daily missions, mid-run surge events and combo milestones
- Damage-by-source breakdown on the results screen
- Touch controls for tablets and touchscreen laptops
- Automatic graphics quality that lowers the resolution on slower computers
- Normal, Hard and Nightmare difficulties
- Shards, a Research Lab, 40+ awards and a Codex for long-term progression
- Online leaderboard (see [FIREBASE_SETUP.md](FIREBASE_SETUP.md)), with a per-device leaderboard as the default
- Procedural synthwave soundtrack and sound effects

## Tech

Plain JavaScript modules and HTML5 Canvas with no build step. Co-op runs the same deterministic simulation on both computers in lockstep over a WebRTC data channel, using the bundled PeerJS library (`js/vendor/peerjs.min.js`, MIT) and the free public PeerJS server to connect the two players. Progress is saved in the browser's local storage and can be exported from the Settings screen.
