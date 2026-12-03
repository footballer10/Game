# NEON ONSLAUGHT — Game Design Plan

A neon sci-fi arena survivor roguelike for the browser. Move with WASD or the arrow keys, aim with the mouse, survive 5 minutes of escalating waves, and destroy the final boss. Hosted on GitHub Pages, with no installs and no build step.

---

## 1. The core loop

1. Pick a **mode**, an **arena**, a **ship** and a **difficulty**.
2. The run starts. Your ship's weapon fires automatically at your mouse cursor.
3. Destroyed enemies drop **XP crystals**. Fill the XP bar and the game pauses to offer **3 random upgrades** (new weapons, weapon level-ups, passive items).
4. Upgrades stack into a build. A maxed weapon plus its matching passive **evolves** into a super-weapon.
5. Bosses arrive on a timer, and the run ends with a final boss fight.
6. Win or lose, you earn **Shards** (currency), submit your score to the **online leaderboard**, and spend Shards in the **Hangar** and **Lab** between runs.

### Run timeline (main mode, hard cap 5:00)

| Time | Event |
|---|---|
| 0:00 – 1:30 | Waves build up. Basic enemies at first, new enemy types every ~20s |
| 1:30 | **Mini-boss #1** (warning siren, arena edges flash) |
| 1:30 – 3:00 | Denser waves, elite enemies (drop chests), arena hazards switch on |
| 3:00 | **Mini-boss #2** |
| 3:00 – 4:00 | Peak swarm phase, the music reaches full intensity |
| 4:00 | **Final boss** arrives. Normal spawns thin out |
| 5:00 | **Core overload**: if the boss is still alive, the run ends (counts as a loss, but the score still counts) |

Defeat the final boss = **VICTORY**, with a big score bonus plus a time bonus for killing it fast.

---

## 2. Controls

| Action | Keys |
|---|---|
| Move | WASD **or** arrow keys |
| Aim | Mouse |
| Focus fire | Hold left-click: faster fire rate, slower movement |
| Dash | Space or Shift: short burst with invincibility frames |
| Ultimate | Right-click or E: charges from kills, unique per ship |
| Pause | Esc or P |
| Mute | M |
| Pick upgrade | Click, or 1 / 2 / 3 / 4 |

---

## 3. Ships (10)

Each ship has its own stats, starting weapon and ultimate.

| Ship | Style | Starting weapon | Ultimate | Unlock |
|---|---|---|---|---|
| **VANGUARD** | Balanced all-rounder | Pulse Blaster | **NOVA**: huge shockwave that clears the screen | Free |
| **STRIKER** | Very fast, fragile | Scatter Gun | **OVERDRIVE**: triple fire rate and speed for 5s | 250 Shards |
| **BULWARK** | Slow tank, high HP and armor | Orbit Blades | **AEGIS**: invincible, reflects bullets for 4s | 400 Shards |
| **PHANTOM** | Crits, short dash cooldown | Railgun | **PHASE SHIFT**: slows time, guaranteed crits | 600 Shards |
| **ENGINEER** | Support / summoner | Drones | **TURRET DROP**: deploys 4 auto-turrets | 600 Shards |
| **PYRO** | Close-range brawler | Flamethrower | **INFERNO**: expanding ring of fire | Achievement: kill 2,000 enemies total |
| **STORMCALLER** | Chain damage | Arc Lightning | **TEMPEST**: lightning strikes rain down | 900 Shards |
| **GRAVITON** | Crowd control | Gravity Well | **SINGULARITY**: black hole that eats enemies | Achievement: beat Void Nebula |
| **SPECTRE** | Laser specialist | Prism Beam | **SPECTRUM**: rotating mega-lasers | 1,200 Shards |
| **GLITCH** | Chaos: random starting weapon, 4 upgrade choices | Random | **TIME STOP**: freezes every enemy for 4s | Achievement: beat any arena on Nightmare |

---

## 4. Weapons (12) and evolutions (12)

Each weapon has 5 levels. At max level, owning its partner passive unlocks the **evolution** card.

| Weapon | Behavior | + Passive | = Evolution |
|---|---|---|---|
| Pulse Blaster | Fast aimed bolts | Overclock | **PHOTON STORM**: triple stream of piercing bolts |
| Scatter Gun | Shotgun spread | Splitter | **FLAK BARRAGE**: shells burst into shrapnel |
| Railgun | Slow, piercing beam shot | Focus Lens | **ANNIHILATOR**: screen-length beam, guaranteed crits |
| Orbit Blades | Blades circle the ship | Plating | **BUZZSAW HALO**: huge saw ring that also blocks bullets |
| Drones | Little allies that shoot | Capacitor | **HIVE MIND**: drone swarm with lasers |
| Flamethrower | Short cone of fire, burns | Power Core | **PLASMA INFERNO**: long blue flames, burns spread |
| Arc Lightning | Chains between enemies | Conductor | **THUNDER GOD**: chains endlessly, stuns |
| Gravity Well | Thrown orb that pulls and crushes | Magnet | **EVENT HORIZON**: giant wells that detonate |
| Prism Beam | Continuous laser at the cursor | Amplifier | **SPECTRUM RAY**: beam splits into a rainbow fan |
| Homing Missiles | Seek nearest enemies, explode | Velocity | **SWARM BARRAGE**: salvos of 12 micro-missiles |
| Mine Layer | Drops proximity mines | Thrusters | **WAKE OF RUIN**: continuous trail of mines as you move |
| Shockwave | Periodic ring blast around you | Nanobots | **QUAKE HEART**: bigger rings that heal you |

Up to **6 weapons** and **6 passives** per run.

## 5. Passive items (12)

Power Core (damage) · Overclock (fire rate) · Thrusters (move speed) · Plating (max HP and armor) · Magnet (pickup range) · Focus Lens (crit chance) · Amplifier (area size) · Capacitor (cooldowns and ultimate charge) · Nanobots (HP regen) · Velocity (projectile speed and duration) · Splitter (+1 projectile) · Conductor (+pierce / chain / bounce)

Upgrade cards come in **Common / Rare / Epic** rarities (bigger bonuses), and Luck improves the odds. Each run includes **rerolls** to refresh a card offer.

---

## 6. Enemies (12 types plus elites)

All are glowing geometric shapes, each with a distinct color and silhouette so they are readable in chaos.

| Enemy | Shape | Behavior |
|---|---|---|
| Drone | Triangle | Chases you |
| Swarmer | Tiny dots | Fast, arrive in packs |
| Dasher | Diamond | Telegraphs a line, then charges |
| Tank | Hexagon | Slow, lots of HP |
| Splitter | Square | Splits into 2, then 4 smaller squares |
| Shooter | Pentagon | Keeps its distance and fires bullets |
| Bomber | Pulsing circle | Rushes in and explodes |
| Shielder | Octagon | Projects shields onto nearby enemies |
| Blinker | Star | Teleports next to you |
| Orbiter | Ring | Circles you and closes in |
| Sniper | Thin cross | Long telegraphed laser shot |
| Spawner | Large square | Births drones until killed |

**Elites**: random enemies get a glowing aura, 5× HP, bigger size, and drop a **chest** (free upgrade or evolution).

## 7. Arenas (5) and bosses

Each arena has its own color palette, enemy mix, hazard, two mini-bosses, and final boss. Beat an arena to unlock the next.

| # | Arena | Palette | Hazard | Final boss |
|---|---|---|---|---|
| 1 | **NEON GRID** | Cyan / magenta | None (learn the game) | **OVERSEER**: giant eye; bullet spirals, laser sweeps, summons |
| 2 | **CRIMSON RIFT** | Red / orange | Fissures that erupt (telegraphed) | **HYDRA**: segmented serpent; tail lash, fire breath, splits |
| 3 | **CRYO VAULT** | Ice blue / white | Frost zones: slippery and slow | **CRYSTAL MATRIX**: shatters into shards that rejoin |
| 4 | **VOID NEBULA** | Purple / black | Drifting black holes pull everything | **SINGULARITY**: gravity pulls, orbiting bullet rings |
| 5 | **THE MAINFRAME** | Green / gold | Sweeping laser walls | **THE ARCHITECT**: 3 phases, remixes other bosses' attacks |

**Mini-bosses** (2 per arena): JUGGERNAUT (charger), WEAVER (laser webs), CARRIER (drone mothership), TWIN SENTINELS (paired turrets).

---

## 8. Modes

| Mode | Description | Unlock |
|---|---|---|
| **Main Run** | 5 minutes, mini-bosses, final boss | Always |
| **Daily Challenge** | Same seed for everyone that day: fixed arena, ship, difficulty, a special modifier (e.g. "Glass Cannon": double damage, half HP), and the same upgrade offers. Own daily leaderboard | Always |
| **Endless** | No timer, a boss every 2 minutes, scaling forever | Win any main run |
| **Boss Rush** | All 5 final bosses back to back, ranked by time | Beat 2 arenas |

## 9. Difficulty

| Difficulty | Changes | Score / Shard multiplier | Unlock |
|---|---|---|---|
| Normal | Standard | ×1 | Always |
| Hard | +60% enemy HP, faster spawns, faster enemy bullets | ×1.75 | Win once on Normal |
| Nightmare | +150% HP, elite-heavy waves, bosses gain extra attacks | ×3 | Win once on Hard |

Each arena and difficulty has its own leaderboard.

---

## 10. Scoring

- Kill points by enemy type (bosses are worth a lot)
- **Combo multiplier**: chaining kills within 1.5s builds a combo up to ×5. Getting hit resets it
- Boss kill bonus plus speed bonus for a quick final-boss kill
- No-damage bonus per boss phase
- Difficulty multiplier
- A breakdown is shown on the results screen

## 11. Meta-progression (saved in the browser)

- **Shards**: earned every run (more for winning, harder difficulty, bosses)
- **Hangar**: unlock ships
- **Lab**: 12 permanent upgrades, 5 tiers each (Damage, Max HP, Speed, Pickup Range, XP Gain, Shard Gain, Armor, Rerolls, Revive, Dash Charges, Ultimate Charge, Luck)
- **Achievements**: ~35, some unlock ships or give Shards
- **Codex**: a gallery of discovered enemies, weapons and evolutions (evolutions show as "???" until found)
- **Stats**: total kills, runs, wins, time played, favorite ship, best scores

## 12. Online leaderboard (Firebase)

- Firebase Realtime Database through its REST API: plain `fetch`, no SDK, tiny and fast
- Boards: `main/{arena}/{difficulty}`, `daily/{date}`, `endless/{difficulty}`, `bossrush`
- Shows the top 50, with your best entries highlighted
- Free-text names (12 chars), remembered on your device
- Database rules allow adding scores only (no editing or deleting), plus sanity limits on values
- If Firebase is unreachable (e.g. blocked on school Wi-Fi), the game falls back to a local leaderboard

## 13. Audio (all generated in code, no files)

- **Synthwave music sequencer**: bass, arpeggios, drums and pads, with layers that build as the run goes on. Separate boss track and menu track
- **SFX**: shots, hits, explosions, XP pickups (pitch climbs with combo), level-up, dash, ultimate, boss siren
- Separate music and SFX volume sliders, plus mute (M)

## 14. Visual "juice"

- **Warping neon grid** background: a spring grid that ripples from explosions, dashes and black holes
- Pre-rendered glow sprites for bloom that stays cheap
- Screen shake, hit-stop on big hits, white hit-flashes, chromatic flash when you take damage
- Floating damage numbers (crits are bigger and colored)
- Particle explosions, ship thruster trails, boss intro cards with name banners
- Low-HP vignette pulse
- Settings: shake intensity, damage numbers on/off, particle quality

## 15. Screens

Title → Play (Mode → Arena → Ship → Difficulty) · Hangar · Lab · Leaderboards · Achievements · Codex · Stats · Settings. In-game: HUD (HP, XP, timer, combo, score, weapon/passive icons, dash and ultimate meters, boss HP bar), Level-Up, Chest, Pause (shows your build), Results (score breakdown, Shards, name entry, submit).

## 16. Technical approach

- Plain JavaScript ES modules plus HTML5 Canvas 2D. No frameworks, no build step, works on GitHub Pages as-is
- Spatial hash grid for collisions (hundreds of enemies, thousands of bullets at 60 FPS)
- Object pooling for particles and projectiles
- Seeded random number generators for the Daily Challenge (separate streams for spawns and upgrade offers)
- `localStorage` save with versioning

## 17. After the build: polish pass

Once everything above works, I'll play through it and do an improvement pass: balance tuning, difficulty curve, extra effects, bug fixes, performance, and any features that would raise the quality further (e.g. gamepad support, a tutorial hint system, a run-history screen).
