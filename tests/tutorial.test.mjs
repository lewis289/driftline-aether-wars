// Plays the training run as a scripted player for every faction and checks each step completes.
import { createSim, step, FACTIONS, orderMove, orderMine, orderBuild, enqueue, useAbility, orderAttack, placementOK } from '../js/sim.js';
import { createTutorial } from '../js/tutorial.js';
let fails = 0;
for (const fac of Object.keys(FACTIONS)) {
  const ai = fac === 'vashkar' ? 'solari' : 'vashkar';
  const sim = createSim({ playerFaction: fac, aiFaction: ai, tutorial: true });
  const view = { cam: { x: sim.starts[0].x, z: sim.starts[0].z, h: 1150 }, selection: new Set() };
  const tut = createTutorial({ sim, view, me: 0 });
  const mine = (t) => sim.entities.filter(e => e.side === 0 && e.type === t);
  const log = [];
  const run = (secs) => { for (let i = 0; i < secs * 30 && !sim.over; i++) { step(sim, 1 / 30); sim.events.length = 0; tut.update(1 / 30); } };
  const act = {
    welcome: () => tut.next(),
    camera: () => { view.cam.x += 500; view.cam.h += 200; },
    select: () => { view.selection.clear(); view.selection.add(mine('lancer')[0].id); },
    box: () => { for (const l of mine('lancer')) view.selection.add(l.id); },
    move: () => orderMove(sim, mine('lancer'), sim.starts[0].x + 300, sim.starts[0].z - 300),
    moon: () => { view.selection.clear(); view.selection.add(sim.moons[0].id); },
    mine: () => { const h = mine('harvester')[0]; const other = sim.moons.find(m => m.id !== h.order.moon && Math.hypot(m.x - h.x, m.z - h.z) < 900); orderMine(sim, [h], other); },
    deliver: () => {},
    build: () => {
      const c = mine('constructor')[0], s = sim.starts[0];
      for (let k = 0; k < 60; k++) { const a = k * 0.7, d = 250 + k * 8, x = Math.round(s.x + Math.cos(a) * d), z = Math.round(s.z + Math.sin(a) * d); if (placementOK(sim, 'shipyard', x, z)) { const err = orderBuild(sim, c, 'shipyard', x, z); if (!err) return; } }
      throw new Error('no shipyard site');
    },
    wait: () => {},
    produce: () => { const y = mine('shipyard')[0]; enqueue(sim, y, 'warden'); enqueue(sim, y, 'warden'); },
    ability: () => { const l = mine('lancer')[0]; useAbility(sim, l, { x: l.x + 200, z: l.z - 100 }); },
    fleet: () => tut.next(),
    shields: () => tut.next(),
    attack: () => { const t = sim.entities.find(e => e.side === 1 && e.type === 'turret'); if (t) orderAttack(sim, sim.entities.filter(e => e.side === 0 && e.kind === 'ship' && e.def.weapons.length), t); },
    win: () => { const t = sim.entities.find(e => e.side === 1 && e.type === 'refinery'); if (t) orderAttack(sim, sim.entities.filter(e => e.side === 0 && e.kind === 'ship' && e.def.weapons.length), t); }
  };
  let ok = true;
  while (!tut.finished) {
    const s = tut.step(), t0 = sim.time, idx = tut.index;
    act[s.id]();
    let waited = 0;
    while (tut.index === idx && !tut.finished && waited < 240) { run(1); waited++; if (s.id === 'attack' || s.id === 'win') act[s.id](); }
    if (tut.index === idx && !tut.finished) { ok = false; log.push(`${s.id}: NOT completed`); break; }
    log.push(`${s.id} ${Math.round(sim.time - t0)}s`);
  }
  const lost = sim.sides[0].stats.lost;
  console.log(`${fac}: ${ok ? 'finished' : 'FAILED'} in ${Math.round(sim.time)}s, ships lost ${lost}, winner ${sim.winner} | ${log.join(', ')}`);
  if (!ok || sim.winner !== 0) fails++;
}
console.log(fails ? fails + ' runs failed' : 'tutorial OK for every faction');
process.exit(fails ? 1 : 0);
