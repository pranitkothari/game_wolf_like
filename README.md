# HALCYON DEEP

An original, browser-playable first-person shooter in the classic raycaster style (grid maps, keycard doors, secret push-walls), set on a dead orbital research station.

**No build step, no assets, no dependencies.** Every texture, sprite and weapon is drawn by code at startup, and every sound effect and music track is synthesized live with the Web Audio API.

## Play

Serve the folder with any static web server and open it:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. Opening `index.html` directly from disk also works. It also works on GitHub Pages.

## Controls

| Key | Action |
| --- | --- |
| W A S D / arrows | move (arrows turn) |
| Mouse | aim (click the view to capture the mouse) |
| Left click / Ctrl | fire |
| E / Space | use: open doors, push secret walls, read terminals, ride the lift |
| 1 2 3 / wheel | wrench, pulse pistol, plasma rifle |
| Shift | run |
| Tab / M | automap |
| Esc / P | pause and settings (sensitivity, volume, music, voice) |

## What's in it

- 4 handcrafted decks: Docking Ring, Hydroponics Bay, Security Core, and the WARDEN boss fight in the reactor
- 10 secret push-wall rooms, data crystals, overcharge orbs, lore datapads and terminals
- 3 weapons, 3 enemy types (drones, mutated crew, sentry androids) plus a multi-phase boss
- Colored baked lighting, emissive textures, distance fog, explosive barrels, head-bob, damage direction indicators
- Short radio and AI dialog; WARDEN speaks through speech synthesis (toggle in pause menu)
- End-of-deck stats (kills, secrets, crystals, par time), automap, saved progress (CONTINUE)

Debug URL params: `?level=1..4` jumps to a deck, `?god=1` makes you invulnerable.

`node tools/validate-maps.js` checks every map for layout errors and reachability.
