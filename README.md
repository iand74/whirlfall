# Whirlfall

Battling tops on a shattering glass island. **Play: https://iand74.github.io/whirlfall/**

![Whirlfall](docs/cover.jpg)

## How to play

- **Dash**: drag the way you want to go, then let go. Hold longer to hit harder.
- **Perfect dash**: let go in the moment the ring turns gold.
- **Brace**: tap just before a hit. Your attacker bounces off, stunned.
- **Brake**: winding up slows you down, which saves you at the edge.
- Big dashes crack the tile you leave, and the island shrinks. Fast tops can skim over a one-tile gap.

Keyboard: hold a direction (WASD or arrows), let go to dash, Space to brace. Gamepads work too.

## Modes

- **Solo climb**: new rivals and island shapes, an upgrade every second stage, a Colossus every fifth.
- **One screen**: 2 to 4 players on one phone, tablet or computer, plus computer rivals.
- **Online**: up to 6 players with a 4-letter room code or an invite link. The host's device runs the match, so the host keeps the game open.

## How it is built

Plain HTML, CSS and JavaScript with no build step. GitHub Pages serves the `main` branch as it is.
To run it locally: `python3 -m http.server`, then open http://localhost:8000.

| File | What it does |
| --- | --- |
| `js/sim.js` | Rules, physics and computer players |
| `js/solo.js` | Solo stages and upgrades |
| `js/main.js` | Modes, menus, controls, online play |
| `js/view.js` | 3D drawing and effects |
| `js/audio.js` | Music and sounds, all synthesised |
| `js/net.js` | Room codes and connections |
| `vendor/` | three.js (trimmed) and PeerJS |

Online play uses the free PeerJS server to introduce players, who then connect directly. Some work, school and mobile networks block that.
