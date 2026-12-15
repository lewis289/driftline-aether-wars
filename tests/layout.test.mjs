// Checks the map layout: nothing overlaps, everything is on the map, starts and the training outpost are buildable.
import { MAP, HW, HH, VEIL, TYPES, createSim, placementOK, TUTORIAL_OUTPOST } from '../js/sim.js';
let fails = 0;
const bad = (m) => { fails++; console.log('FAIL', m); };
const bodies = [
  ...MAP.planets.map((p, i) => ({ n: 'planet' + i, x: p.x, z: p.z, r: p.r, gap: 60 })),
  ...MAP.moons.map(([x, z, r], i) => ({ n: 'moon' + i, x, z, r, gap: 60 })),
  ...MAP.fields.map((f, i) => ({ n: 'field' + i, x: f.x, z: f.z, r: f.r, gap: 20, soft: true })),
  { n: 'veil', x: VEIL.x, z: VEIL.z, r: VEIL.r, gap: 40 },
  ...MAP.starts.map((s, i) => ({ n: 'start' + i, x: s.x, z: s.z, r: TYPES.starbase.r + 60, gap: 40 }))
];
for (const b of bodies) {
  if (b.x - b.r < -HW + 30 || b.x + b.r > HW - 30 || b.z - b.r < -HH + 30 || b.z + b.r > HH - 30) bad(b.n + ' off the map');
}
for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) {
  const a = bodies[i], b = bodies[j];
  const d = Math.hypot(a.x - b.x, a.z - b.z);
  if (d < a.r + b.r + Math.min(a.gap, b.gap)) bad(`${a.n} overlaps ${b.n} (gap ${Math.round(d - a.r - b.r)})`);
}
// distances from each start to its home moons are equal on both sides (point symmetry)
const sim = createSim({ bothAI: true });
for (const s of [0, 1]) {
  const st = MAP.starts[s];
  const ds = sim.moons.map(m => Math.round(Math.hypot(m.x - st.x, m.z - st.z))).sort((a, b) => a - b);
  console.log('side', s, 'nearest moons', ds.slice(0, 6).join(', '));
}
const t = createSim({ tutorial: true });
for (const [k, p] of Object.entries(TUTORIAL_OUTPOST)) {
  const e = t.entities.find(e => e.side === 1 && e.type === k);
  // placementOK ignoring the entity itself
  if (!placementOK(t, k, p.x, p.z, e.id)) bad('training ' + k + ' sits on something');
}
console.log(fails ? fails + ' problems' : 'layout OK');
process.exit(fails ? 1 : 0);
