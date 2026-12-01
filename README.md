# HALCYON DEEP

An original, browser-playable first-person shooter set on a dead orbital research station: grid maps, keycard doors, secret push-walls, and a boss.

**Rendering:** real-time WebGL 3D via [Three.js](https://threejs.org) (vendored in `vendor/three`, MIT). Full-resolution, MSAA anti-aliased, with PBR materials, normal maps, image-based reflections, HDR bloom, ACES tone mapping, dynamic lights and particle effects. Enemies, items and weapons are real 3D models built in code.

**No build step and no downloaded assets.** Every texture is painted procedurally at 512px at startup. Every sound effect and music track is synthesized live with the Web Audio API. No AI is used anywhere in the game: enemy behaviour is a plain scripted state machine with grid pathfinding.

## Play

Serve the folder with any static web server and open it:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. A server is required because the renderer is an ES module, so opening `index.html` straight from disk will not work. It also works on GitHub Pages. A GPU-accelerated browser is needed for a smooth frame rate.

## Controls

| Key | Action |
| --- | --- |
| W A S D / arrows | move (arrows turn) |
| Z / C | strafe left / right (for arrow-key players) |
| Mouse | aim (click the view to capture the mouse) |
| Left click / X / Ctrl | fire |
| E / Space | use: open doors, push secret walls, read terminals, ride the lift |
| 1 2 3 / wheel | wrench, pulse pistol, plasma rifle |
| Shift | run |
| Tab / M | automap |
| Esc / P | pause and settings (sensitivity, volume, music) |

## What's in it

- 4 handcrafted decks: Docking Ring, Hydroponics Bay, Security Core, and the WARDEN boss fight in the reactor
- 10 secret push-wall rooms, data crystals, overcharge orbs, lore datapads and terminals
- 3 weapons, 3 enemy types (drones, mutated crew, sentry androids) plus a multi-phase boss
- Bright per-deck color themes, glowing emissive surfaces with bloom, distance haze, explosive barrels with fire and smoke, head-bob, weapon sway and recoil, damage direction indicators
- Short radio and AI dialog
- End-of-deck stats (kills, secrets, crystals, par time), automap, saved progress (CONTINUE)

Shortcuts: the title screen has JUMP TO LEVEL 1 to 4 buttons (levels 2 to 4 start with the plasma rifle and 60 cells). In game, pressing **A** sets health to 999% and cells to 999. Debug URL params: `?level=1..4` jumps to a deck, `?god=1` makes you invulnerable.

`node tools/validate-maps.js` checks every map for layout errors and reachability.
