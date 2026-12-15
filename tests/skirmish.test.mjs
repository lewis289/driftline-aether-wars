// Plays computer-vs-computer games on the new map and checks they finish cleanly.
import { createSim, step, FACTIONS } from '../js/sim.js';
const facs = Object.keys(FACTIONS);
const games = +(process.argv[2] || 6);
let fails = 0;
for (let g = 0; g < games; g++) {
  const a = facs[g % 3], b = facs[(g + 1 + (g >> 1)) % 3 === g % 3 ? (g + 2) % 3 : (g + 1 + (g >> 1)) % 3];
  const sim = createSim({ playerFaction: a, aiFaction: b, bothAI: true, difficulty: ['easy', 'normal', 'hard'][g % 3] });
  const track = new Map(); let stuck = 0, stuckIds = new Set(), nan = false, maxEnt = 0;
  const DT = 1 / 30;
  while (!sim.over && sim.time < 60 * 50) {
    step(sim, DT); sim.events.length = 0;
    maxEnt = Math.max(maxEnt, sim.entities.length);
    if (Math.floor(sim.time * 30) % 150 === 0) { // every 5 s
      for (const e of sim.entities) {
        if (!Number.isFinite(e.x) || !Number.isFinite(e.z) || !Number.isFinite(e.hp)) nan = true;
        if (e.kind !== 'ship') continue;
        const moving = e.order && (e.order.type === 'move' || e.order.type === 'amove' || (e.order.type === 'mine' && e.mineState !== 'mining') || (e.order.type === 'build' && !e.building));
        const t = track.get(e.id);
        if (moving && !e.target) {
          if (t && Math.hypot(t.x - e.x, t.z - e.z) < 15) { t.n++; if (t.n >= 6 && !stuckIds.has(e.id)) { stuckIds.add(e.id); stuck++; console.log('  stuck', e.type, e.side, Math.round(e.x), Math.round(e.z), JSON.stringify(e.order), e.mineState); } }
          else track.set(e.id, { x: e.x, z: e.z, n: 0 });
        } else track.delete(e.id);
      }
    }
  }
  const m = Math.floor(sim.time / 60), s0 = sim.sides[0].stats, s1 = sim.sides[1].stats;
  console.log(`game ${g + 1}: ${a} vs ${b} (${['easy', 'normal', 'hard'][g % 3]}) -> ${sim.over ? 'side ' + sim.winner + ' won' : 'no winner'} at ${m}m; mined ${Math.round(s0.mined)}/${Math.round(s1.mined)}; built ${s0.built}/${s1.built}; killed ${s0.killed}/${s1.killed}; max entities ${maxEnt}; stuck ${stuck}${nan ? '; NaN!' : ''}`);
  if (nan || stuck > 2) fails++;
}
console.log(fails ? fails + ' games had problems' : 'all games clean');
process.exit(fails ? 1 : 0);
