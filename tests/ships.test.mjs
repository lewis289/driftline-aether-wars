// Checks the newer ship classes: scouts, support ships, siege ships, carriers and their fighters.
import { createSim, step, spawn, enqueue, useAbility, abilityOf, wingOf, wingSize, selectable, updateFog, cellOf,
  TYPES, FACTIONS, ABILITIES, WARSHIPS } from '../js/sim.js';
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } };
const facs = Object.keys(FACTIONS);
const NEW = ['scout', 'support', 'artillery', 'carrier'];
const run = (sim, secs) => { for (let i = 0; i < Math.round(secs * 30); i++) { step(sim, 1 / 30); sim.events.length = 0; } };
// a quiet sim: no AI, both sides' starting ships removed, so nothing interferes
const quiet = (f, g) => {
  const sim = createSim({ playerFaction: f, aiFaction: g });
  sim.sides[1].ai = null;
  for (const e of sim.entities) if (e.kind === 'ship') e.dead = true;
  run(sim, 0.1);
  sim.sides[0].aether = sim.sides[1].aether = 20000; sim.sides[0].crew = sim.sides[1].crew = 400;
  return sim;
};
const at = { x: -400, z: -1700 }; // open space away from both bases

// names, abilities and models for every faction
let assets = null;
try { assets = await import('../js/assets.js'); } catch (e) { console.log('(assets need a browser here, model outlines not checked)'); }
for (const f of facs) {
  const F = FACTIONS[f], names = new Set();
  for (const t of [...NEW, 'fighter']) {
    ok(F.names[t], `${f} has a name for ${t}`);
    ok(!names.has(F.names[t]), `${f} ${t} name is unique`); names.add(F.names[t]);
    if (assets) ok(assets.SHIP_OUTLINES[f][t] && assets.SHIP_OUTLINES[f][t].length >= 4, `${f} has an outline for ${t}`);
  }
  const sim = quiet(f, f === 'vashkar' ? 'solari' : 'vashkar');
  for (const t of NEW) { const u = spawn(sim, t, 0, at.x, at.z); const ab = abilityOf(sim, u); ok(ab && ABILITIES[ab], `${f} ${t} has an ability (${ab})`); u.dead = true; }
  ok(typeof F.support === 'string' && F.wing >= 3, `${f} support text and wing size`);
}
ok(NEW.every(t => WARSHIPS.includes(t)), 'shipyard builds every new class');

// build rules: scouts and support ships straight away, siege ships and carriers need a research station
{
  const sim = quiet('solari', 'vashkar');
  const yard = spawn(sim, 'shipyard', 0, -1500, 700, { built: true });
  ok(enqueue(sim, yard, 'scout') === null, 'scout builds without a lab');
  ok(enqueue(sim, yard, 'support') === null, 'support ship builds without a lab');
  ok(enqueue(sim, yard, 'artillery') === 'Requires a research station', 'siege ship needs a lab');
  ok(enqueue(sim, yard, 'carrier') === 'Requires a research station', 'carrier needs a lab');
  spawn(sim, 'lab', 0, -1500, 450, { built: true });
  ok(enqueue(sim, yard, 'carrier') === null, 'carrier builds with a lab');
  ok(!WARSHIPS.includes('fighter'), 'fighters are not built at a shipyard');
}

// carriers grow fighters up to the faction's wing size; fighters die with their carrier and cannot be selected
for (const f of facs) {
  const sim = quiet(f, f === 'vashkar' ? 'solari' : 'vashkar');
  const c = spawn(sim, 'carrier', 0, at.x, at.z);
  run(sim, TYPES.carrier.hangar * (wingSize(sim, c) + 1) + 1);
  const w = wingOf(sim, c);
  ok(w.length === wingSize(sim, c), `${f} carrier fills its wing (${w.length}/${wingSize(sim, c)})`);
  ok(w.every(x => !selectable(x)), 'fighters cannot be selected');
  ok(w.every(x => Math.hypot(x.x - c.x, x.z - c.z) < 200), 'idle fighters stay near the carrier');
  const lost0 = sim.sides[0].stats.lost;
  c.hp = 1; c.sh = 0;
  sim.projectiles.push({ x: c.x, z: c.z, vx: 0, vz: 0, target: c.id, dmg: 50, side: 1, speed: 1, life: 1, delay: 0 });
  run(sim, 0.5);
  ok(!sim.byId.has(c.id) && wingOf(sim, c).length === 0, `${f} fighters vanish with their carrier`);
  ok(sim.sides[0].stats.lost === lost0 + 1, 'only the carrier counts as a loss');
}

// fighters attack what the carrier fights
{
  const sim = quiet('vashkar', 'solari');
  const c = spawn(sim, 'carrier', 0, at.x, at.z);
  ok(!useAbility(sim, c), 'Swarm Frenzy needs fighters out');
  run(sim, TYPES.carrier.hangar + 0.5);
  ok(useAbility(sim, c) && wingOf(sim, c).every(f => f.frenzyT > sim.time), 'Swarm Frenzy speeds up the wing');
}
{
  const sim = quiet('solari', 'vashkar');
  const c = spawn(sim, 'carrier', 0, at.x, at.z);
  ok(useAbility(sim, c), 'Scramble Wing works');
  ok(wingOf(sim, c).length === wingSize(sim, c), 'Scramble Wing launches a full wing at once');
  const t = spawn(sim, 'turret', 1, at.x + 380, at.z, { built: true });
  const hp0 = t.hp + t.sh;
  run(sim, 8);
  ok(wingOf(sim, c).some(f => f.target === t.id), 'fighters engage the enemy near their carrier');
  ok(t.hp + t.sh < hp0, 'the wing does damage');
}

// sensor flare lights up a distant spot, then fades
{
  const sim = quiet('choir', 'solari');
  const s = spawn(sim, 'scout', 0, at.x, at.z);
  const pt = { x: at.x + 900, z: at.z + 200 };
  updateFog(sim);
  ok(!sim.sides[0].vis[cellOf(pt.x, pt.z)], 'flare spot starts hidden');
  ok(useAbility(sim, s, pt), 'scout fires a flare');
  run(sim, 0.3);
  ok(sim.sides[0].vis[cellOf(pt.x, pt.z)] === 1, 'flare lights up the spot');
  run(sim, ABILITIES.flare.dur + 0.5);
  ok(!sim.sides[0].vis[cellOf(pt.x, pt.z)], 'flare fades');
  const far = useAbility(sim, spawn(sim, 'scout', 0, at.x, at.z), { x: at.x + 3000, z: at.z });
  ok(far && Math.abs(sim.reveals[sim.reveals.length - 1].x - (at.x + ABILITIES.flare.range)) < 1, 'flare range is capped');
}

// bombard lands after its delay and hits every enemy in the blast, not friends
{
  const sim = quiet('vashkar', 'choir');
  const a = spawn(sim, 'artillery', 0, at.x, at.z);
  const e1 = spawn(sim, 'warden', 1, at.x + 700, at.z), e2 = spawn(sim, 'lancer', 1, at.x + 760, at.z + 40);
  e1.stance = e2.stance = 'hold'; a.stance = 'hold';
  const v = (u) => u.hp + u.sh;
  const b1 = v(e1), b2 = v(e2);
  ok(useAbility(sim, a, { x: at.x + 720, z: at.z + 10 }), 'bombard fires');
  run(sim, ABILITIES.bombard.delay * 0.5);
  ok(v(e1) === b1, 'no damage before the shells land');
  run(sim, ABILITIES.bombard.delay);
  ok(b1 - v(e1) >= ABILITIES.bombard.dmg - 1 && b2 - v(e2) >= ABILITIES.bombard.dmg - 1, 'both enemies in the blast take the full shelling');
}

// support ships: auras and abilities
{
  // Solari: shields come back under fire; Bulwark cuts damage
  const sim = quiet('solari', 'vashkar');
  const h = spawn(sim, 'support', 0, at.x, at.z), w = spawn(sim, 'warden', 0, at.x + 60, at.z);
  w.sh = 0; w.lastHit = sim.time + 100; // pretend it keeps getting hit
  run(sim, 2);
  ok(w.sh > 30, 'Haven restores shields under fire');
  useAbility(sim, h);
  ok(w.bulwarkT > sim.time, 'Bulwark Field covers ships nearby');
  const hp0 = w.hp; w.sh = 0; w.lastHit = sim.time + 100;
  // a direct 100-point hit on the hull, through the field
  const before = w.hp; sim.entities.find(e => e === w).sh = 0;
  const x = spawn(sim, 'lancer', 1, at.x + 2000, at.z); x.stance = 'hold';
  const dmg = 100;
  // use the projectile path so the real damage code runs
  sim.projectiles.push({ x: w.x, z: w.z, vx: 0, vz: 0, target: w.id, dmg, side: 1, speed: 1, life: 1, delay: 0 });
  run(sim, 1 / 30);
  ok(Math.abs((before - w.hp) - dmg * 0.6) < 1, `Bulwark takes 40% off (${(before - w.hp).toFixed(1)})`);
}
{
  // Vashkar: jammer strips shields and stops regen; Harrow speeds reloads
  const sim = quiet('vashkar', 'solari');
  const h = spawn(sim, 'support', 0, at.x, at.z);
  const foe = spawn(sim, 'warden', 1, at.x + 150, at.z); foe.stance = 'hold'; h.stance = 'hold';
  const sh0 = foe.sh;
  useAbility(sim, h);
  ok(foe.sh <= sh0 - ABILITIES.jam.dmg + 1, 'Shield Jammer strips shields');
  foe.dead = true; run(sim, 0.1);
  const foe2 = spawn(sim, 'warden', 1, at.x + 1500, at.z); foe2.sh = 10; foe2.jamT = sim.time + 12; foe2.lastHit = -99;
  run(sim, 3);
  ok(foe2.sh === 10, 'jammed shields do not recharge');
  const w = spawn(sim, 'warden', 0, at.x + 40, at.z); w.wcd = [1, 1];
  run(sim, 0.5);
  ok(w.wcd[0] < 1 - 0.5 * 1.3, 'Harrow makes nearby weapons reload faster');
}
{
  // Choir: hull regrows under fire; Prism Shell refills shields
  const sim = quiet('choir', 'vashkar');
  const h = spawn(sim, 'support', 0, at.x, at.z), w = spawn(sim, 'warden', 0, at.x + 60, at.z);
  w.hp = 100; w.sh = 0; w.lastHit = sim.time + 100;
  run(sim, 2);
  ok(w.hp > 120, 'Cantor regrows hull under fire');
  useAbility(sim, h);
  ok(w.sh === w.maxSh, 'Prism Shell refills shields');
}
{
  // Choir carrier: Bloom heals the carrier and fills the wing
  const sim = quiet('choir', 'vashkar');
  const c = spawn(sim, 'carrier', 0, at.x, at.z); c.hp = 500;
  useAbility(sim, c);
  ok(c.hp >= 500 + ABILITIES.bloom.heal - 1 && wingOf(sim, c).length === wingSize(sim, c), 'Bloom heals and fills the wing');
}

// the computer opponent builds the new classes in a real game
{
  const sim = createSim({ playerFaction: 'choir', aiFaction: 'vashkar', bothAI: true, difficulty: 'hard' });
  const seen = new Set();
  for (let i = 0; i < 30 * 60 * 16 && !sim.over; i++) {
    step(sim, 1 / 30);
    for (const ev of sim.events) if (ev.e === 'spawned') { const u = sim.byId.get(ev.id); if (u) seen.add(u.type); }
    sim.events.length = 0;
  }
  console.log('computer built:', [...seen].join(', '));
  ok(NEW.every(t => seen.has(t)), 'the computer builds every new class within 16 minutes');
}

console.log(fails ? fails + ' problems' : 'ships OK');
process.exit(fails ? 1 : 0);
