# Driftline: Aether Wars

An original real-time space strategy skirmish in the browser, built with three.js (r170, vendored in `vendor/`, MIT licence).
No build step: serve this folder with any static server and open `index.html`
(for example `npx http-server .` in this folder). ES modules need http, not file://.

All art and sound is generated in code: ships are extruded from 2D outlines, moons, planet and nebulae use canvas noise
textures, effects are particles and shaders, sounds are WebAudio synths.

## Files
- `js/sim.js` – game rules, units, economy, combat, fog of war and the enemy AI. Pure JS, runs in Node for tests.
- `js/assets.js` – procedural textures, ship and station meshes, HUD icons.
- `js/render.js` – three.js scene, camera, effects, fog plane.
- `js/ui.js` – HUD, selection, orders, hotkeys, minimap, overlays.
- `js/audio.js` – synthesised sound effects.
- `js/main.js` – menu, game loop (fixed 30 Hz simulation with interpolated rendering), end screen.

## Rules in brief
- Aether is mined from moons by mining ships and delivered to a starbase or refinery.
- Crew grows over time from starbases (and habitats) and is spent on ships.
- Construction ships build stations; shipyards build warships; the research station unlocks the battlecruiser and upgrades.
- Shields absorb damage first and recharge after 5 s out of combat. Inside the Ion Veil (map centre) shields do nothing.
- You lose when you have no stations and no construction ships left.

## Factions
- **Solari Compact** – sleek lightships; +20% shields; Kestrel frigates Phase Jump (blink and restore half shields).
- **Vashkar Dominion** – jagged warships; Wasp frigates fire an Ion Pulse that strips enemy shields nearby.
- **Lumen Choir** – living crystal ships; 25% weaker shields, but hulls slowly regrow after 8 s out of combat,
  and Glint frigates sing a Mending Chorus that restores 100 hull to every friendly ship and station nearby
  (each target can be mended once every 10 s). Crystal meshes are built by `makeChoirShip` / `makeChoirStation`.
- The start screen lets you pick your faction and an opponent (or Random among the other two).

## Play
Live on GitHub Pages: https://lewis289.github.io/driftline-aether-wars/

Controls: left-click or drag to select, right-click to move, attack or mine, Q for the selected ships' ability,
and the build and production hotkeys shown on the start screen.
