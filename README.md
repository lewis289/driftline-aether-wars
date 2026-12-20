# Driftline: Aether Wars

An original real-time space strategy skirmish in the browser, built with three.js (r170, vendored in `vendor/`, MIT licence).
No build step: serve this folder with any static server and open `index.html`
(for example `npx http-server .` in this folder). ES modules need http, not file://.

All art and sound is generated in code: ships are extruded from 2D outlines, moons, planet and nebulae use canvas noise
textures, effects are particles and shaders, sounds are WebAudio synths.

## Files
- `js/sim.js` – game rules, units, economy, combat, fog of war and the enemy AI. Pure JS, runs in Node for tests.
- `js/assets.js` – procedural textures, ship and station meshes, HUD icons.
- `js/render.js` – three.js scene: sky baked once into a cube map, distant planets, nebulae, in-play planets and asteroid fields,
  effects (beams, trails, explosions with smoke, debris and light flashes, shield ripples), fog plane, and a small bloom pipeline.
  The FX button switches between high and low effects; the game drops to low by itself if the first seconds run slowly.
- `js/tutorial.js` – the Training run: 16 interactive steps that wait for the player to do each thing (Node-testable).
- `js/ui.js` – HUD, selection, orders, hotkeys, touch input, minimap, overlays.
- `js/touch.js` – touch gestures (tap, double tap, press and hold, drag, pinch, twist) as pure logic, plus the touch help list.
- `js/audio.js` – synthesised sound effects.
- `js/main.js` – menu, game loop (fixed 30 Hz simulation with interpolated rendering), tutorial panel, end screens.
- `tests/` – `node tests/layout.test.mjs`, `node tests/tutorial.test.mjs`, `node tests/skirmish.test.mjs [games]`,
  `node tests/touch.test.mjs` (gestures, camera turn maths, touch wording, page ids), `node tests/ui-smoke.test.mjs`
  (drives the HUD with touch and mouse against a stand-in page) and `node tests/ships.test.mjs` (the newer ship classes,
  their abilities, carrier wings and the computer building them).

## The map
A 4800 × 3400 system, point-symmetric so both starts are equal. Each side has a home cluster of three moons, a richer flank
cluster behind a ringed ice world, and a contested southern cluster; a rich moon and a hidden moon sit closer to the middle.
Planets are solid and ships steer around them. Asteroid fields slow ships to 55%. The dust clouds cut sight range by 45%.
The Ion Veil sits in the centre.

## Training run
Pick **Training run** on the start screen. It teaches the camera, selecting ships and groups, orders, mining, building a
shipyard, training warships, frigate abilities, shields and terrain, and ends with destroying a small enemy outpost.
Construction is faster in training, every step can be skipped, and you can exit at any time.

## Rules in brief
- Aether is mined from moons by mining ships and delivered to a starbase or refinery.
- Crew grows over time from starbases (and habitats) and is spent on ships.
- Construction ships build stations; shipyards build warships; the research station unlocks the siege ship, battlecruiser
  and carrier, and researches upgrades.
- Shields absorb damage first and recharge after 5 s out of combat. Inside the Ion Veil (map centre) shields do nothing.
- You lose when you have no stations and no construction ships left.

## Factions
- **Solari Compact** – sleek lightships; +20% shields; Kestrel frigates Phase Jump (blink and restore half shields).
- **Vashkar Dominion** – jagged warships; Wasp frigates fire an Ion Pulse that strips enemy shields nearby.
- **Lumen Choir** – living crystal ships; 25% weaker shields, but hulls slowly regrow after 8 s out of combat,
  and Glint frigates sing a Mending Chorus that restores 100 hull to every friendly ship and station nearby
  (each target can be mended once every 10 s). Crystal meshes are built by `makeChoirShip` / `makeChoirStation`.
- The start screen lets you pick your faction and an opponent (or Random among the other two).

## Warships
Every shipyard builds seven classes. Names differ by faction (Solari / Vashkar / Choir):

| Class | Names | Role | Hotkey |
|---|---|---|---|
| Scout | Lark / Skulk / Mote | Fast, sees far, weak gun. **Sensor Flare** lights up a spot up to 1000 away for 12 s. | E |
| Frigate | Kestrel / Wasp / Glint | Fast line ship with the faction's frigate ability (see above). | F |
| Destroyer | Aegis / Talon / Chorister | Sturdy all-rounder. **Shield Overcharge**. | D |
| Support ship | Haven / Harrow / Cantor | Aura for friendly ships within 260: Haven +20 shield/s under fire, Harrow reloads 35% faster, Cantor +16 hull/s under fire. Abilities: **Bulwark Field** (40% less damage for 6 s), **Shield Jammer** (strips 80 enemy shield and stops recharge for 12 s), **Prism Shell** (refills nearby shields). | R |
| Siege ship | Heliostat / Ballista / Shardsinger | Needs a research station. Long-range torpedoes (650) but short sight, so it needs spotters. **Bombard** shells a point up to 950 away for 220 damage in a 150 blast after 1.6 s. | B |
| Battlecruiser | Sovereign / Leviathan / Cathedral | Needs a research station. **Torpedo Barrage**. | V |
| Carrier | Zenith / Hivemaw / Orchard | Needs a research station. Leaves the yard with a full wing of fighters (Spark ×4 / Gnat ×7 / Seedling ×4) and grows a new one every 8 s; fighters guard the carrier and attack what it fights, and die with it. Abilities: **Scramble Wing** (full wing at once), **Swarm Frenzy** (fighters fire twice as fast for 8 s), **Bloom** (full wing and +300 hull). | N |

Fighters can't be selected or ordered, and don't count as losses. When several abilities are selected, Q fires them all
and each ability button fires only its own.

## Play
Live on GitHub Pages: https://lewis289.github.io/driftline-aether-wars/

Desktop controls: left-click or drag to select, right-click to move, attack or mine, Q for the selected ships' ability,
and the build and production hotkeys shown on the start screen. New players can start with the Training run.

Phones and tablets: tap to select; with ships selected, tap open space to move, an enemy to attack or a moon to mine.
Double-tap a ship to select all of that type on screen, press and hold to inspect without ordering (or to clear the
selection on open space). Drag one finger to scroll, pinch to zoom and twist to turn the view. The buttons on the right
are Box (drag a selection box), Army (all warships), Clear, Cancel (while placing or aiming) and North (after turning).
Hold any command button to see what it does and costs. The layout fits portrait and landscape, respects the notch and
home bar, and phones start on the lighter FX setting.
