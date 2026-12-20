// Driftline: Aether Wars — game simulation (no rendering, runs in node for tests)

export const MAP_W = 4800, MAP_H = 3400;
export const HW = MAP_W / 2, HH = MAP_H / 2;
export const FOG_CELL = 50;
export const FOG_COLS = MAP_W / FOG_CELL, FOG_ROWS = MAP_H / FOG_CELL;
export const VEIL = { x: 0, z: 0, r: 420 };
export const CREW_CAP = 400;

// ---------- the Driftline system map ----------
// Player 0 starts bottom-left, player 1 top-right. Everything listed for player 0's half is mirrored
// through the centre (x, z) -> (-x, -z), so both sides get exactly the same layout.
const HALF = {
  start: { x: -1800, z: 1100 },
  // planets are solid: ships fly around them and nothing can be built on them
  planets: [
    { x: -2090, z: 1450, r: 150, look: 'ocean' },          // home world behind each starbase
    { x: -1850, z: -760, r: 125, look: 'ice', ring: true }, // the flank cluster
    { x: -470, z: 1330, r: 105, look: 'lava' }              // the southern cluster
  ],
  // [x, z, radius, aether]
  moons: [
    [-1400, 1430, 60, 9000], [-2130, 640, 58, 9000], [-1330, 760, 52, 7000],      // home moons
    [-1500, -1060, 64, 11000], [-2150, -1260, 62, 11000], [-1480, -500, 56, 9000], // flank cluster
    [-840, 1290, 62, 10000], [-150, 1050, 58, 9000], [-90, 1480, 54, 8000],       // southern cluster
    [-380, 560, 84, 16000],                                                        // rich moon on the Ion Veil's edge
    [-950, -950, 72, 14000]                                                        // hidden moon inside a dust cloud
  ],
  // asteroid fields: ships slow to 55% inside, and nothing can be built in them
  fields: [{ x: -1000, z: 300, r: 260 }, { x: -200, z: -1250, r: 270 }],
  // dust clouds: ships inside see only 55% as far
  dust: [{ x: -950, z: -720, r: 330, c1: '#ff7a4d', c2: '#7a2d6b' }]
};
function mirror(o) { return { ...o, x: -o.x, z: -o.z }; }
export const MAP = {
  starts: [HALF.start, mirror(HALF.start)],
  planets: [...HALF.planets, ...HALF.planets.map(mirror)].map(p => ({ ...p, cr: Math.round(p.r * 0.9) })),
  moons: [...HALF.moons, ...HALF.moons.map(([x, z, r, a]) => [-x, -z, r, a])],
  fields: [...HALF.fields, ...HALF.fields.map(mirror)],
  dust: [...HALF.dust, ...HALF.dust.map(mirror)]
};
export const inField = (x, z) => MAP.fields.some(f => dist2(x, z, f.x, f.z) < f.r * f.r);
export const inDust = (x, z) => MAP.dust.some(f => dist2(x, z, f.x, f.z) < f.r * f.r);

export const FACTIONS = {
  solari: {
    id: 'solari', name: 'Solari Compact', color: '#3fe0c8', accent: '#ffcf5a',
    blurb: 'Sleek lightships of a sunward trade league. Stronger shields, and Kestrels can phase-jump.', shieldBonus: 1.2,
    lancerAbility: 'jump', abilities: { lancer: 'jump', support: 'bulwark', carrier: 'scramble' }, wing: 4,
    support: 'Friendly ships nearby regain 20 shield a second, even under fire.',
    names: { constructor: 'Wright', harvester: 'Gleaner', lancer: 'Kestrel', warden: 'Aegis', basilisk: 'Sovereign',
      scout: 'Lark', support: 'Haven', artillery: 'Heliostat', carrier: 'Zenith', fighter: 'Spark',
      starbase: 'Citadel', refinery: 'Refinery', shipyard: 'Drydock', lab: 'Observatory', turret: 'Bastion', habitat: 'Habitat Ring' }
  },
  vashkar: {
    id: 'vashkar', name: 'Vashkar Dominion', color: '#ff4d6a', accent: '#b78cff',
    blurb: 'Jagged warships of a deep-void hegemony. Wasps fire shield-stripping ion pulses.', shieldBonus: 1,
    lancerAbility: 'ion', abilities: { lancer: 'ion', support: 'jam', carrier: 'swarm' }, wing: 7,
    support: 'Friendly ships nearby reload their weapons 35% faster.',
    names: { constructor: 'Shaper', harvester: 'Maw', lancer: 'Wasp', warden: 'Talon', basilisk: 'Leviathan',
      scout: 'Skulk', support: 'Harrow', artillery: 'Ballista', carrier: 'Hivemaw', fighter: 'Gnat',
      starbase: 'Spire', refinery: 'Rendery', shipyard: 'Brood Dock', lab: 'Sanctum', turret: 'Thornpost', habitat: 'Warren' }
  },
  choir: {
    id: 'choir', name: 'Lumen Choir', color: '#7dff9e', accent: '#ff9be6',
    blurb: 'Living crystal ships that slowly sing their hulls whole. Glints pulse a chorus that mends nearby allies.', shieldBonus: 0.75, hullRegen: 0.003,
    lancerAbility: 'mend', abilities: { lancer: 'mend', support: 'prism', carrier: 'bloom' }, wing: 4,
    support: 'Friendly ships nearby regrow 16 hull a second, even under fire.',
    names: { constructor: 'Tender', harvester: 'Siphon', lancer: 'Glint', warden: 'Chorister', basilisk: 'Cathedral',
      scout: 'Mote', support: 'Cantor', artillery: 'Shardsinger', carrier: 'Orchard', fighter: 'Seedling',
      starbase: 'Heartspire', refinery: 'Font', shipyard: 'Seedbed', lab: 'Resonator', turret: 'Prism', habitat: 'Grove' }
  }
};

export const ABILITIES = {
  jump: { name: 'Phase Jump', cd: 15, target: 'point', range: 450, desc: 'Blink up to 450 units to a point and restore half of your shields.' },
  ion: { name: 'Ion Pulse', cd: 30, target: 'none', radius: 220, dmg: 120, desc: 'Strips 120 shield from every enemy nearby.' },
  mend: { name: 'Mending Chorus', cd: 30, target: 'none', radius: 240, heal: 100, desc: 'Restores 100 hull to every friendly ship and station nearby (once every 10 s per target).' },
  overcharge: { name: 'Shield Overcharge', cd: 28, target: 'none', desc: 'Instantly refills shields to full.' },
  barrage: { name: 'Torpedo Barrage', cd: 32, target: 'none', count: 8, dmg: 55, range: 500, desc: 'Fires 8 torpedoes at the nearest enemy.' },
  flare: { name: 'Sensor Flare', cd: 25, target: 'point', range: 1000, radius: 380, dur: 12, desc: 'Lights up an area up to 1000 units away for 12 s, even through dust.' },
  bombard: { name: 'Bombard', cd: 24, target: 'point', range: 950, radius: 150, dmg: 220, delay: 1.6, desc: 'Shells a point up to 950 units away. After a short delay, deals 220 damage to every enemy within 150.' },
  bulwark: { name: 'Bulwark Field', cd: 35, target: 'none', radius: 280, dur: 6, desc: 'Friendly ships and stations nearby take 40% less damage for 6 s.' },
  jam: { name: 'Shield Jammer', cd: 30, target: 'none', radius: 300, dmg: 80, dur: 12, desc: 'Strips 80 shield from every enemy nearby and stops their shields recharging for 12 s.' },
  prism: { name: 'Prism Shell', cd: 30, target: 'none', radius: 260, desc: 'Refills the shields of every friendly ship nearby.' },
  scramble: { name: 'Scramble Wing', cd: 40, target: 'none', desc: 'Launches a full wing of fighters at once and refills their shields.' },
  swarm: { name: 'Swarm Frenzy', cd: 30, target: 'none', dur: 8, desc: 'Your fighters fire twice as fast for 8 s.' },
  bloom: { name: 'Bloom', cd: 40, target: 'none', heal: 300, desc: 'Grows a full wing of fighters at once and restores 300 hull to the carrier.' }
};
export const AURA_R = 260; // reach of a support ship's passive aura

const beam = (dmg, range, cd) => ({ kind: 'beam', dmg, range, cd });
const torp = (dmg, range, cd) => ({ kind: 'torp', dmg, range, cd });

export const TYPES = {
  constructor: { kind: 'ship', cls: 'Construction ship', cost: { aether: 300, crew: 4 }, hp: 240, shield: 140, speed: 75, r: 16, sight: 420, time: 10, role: 'build', weapons: [] },
  harvester: { kind: 'ship', cls: 'Mining ship', cost: { aether: 350, crew: 4 }, hp: 280, shield: 140, speed: 62, r: 17, sight: 360, time: 10, role: 'mine', cap: 150, rate: 15, weapons: [] },
  lancer: { kind: 'ship', cls: 'Frigate', cost: { aether: 300, crew: 10 }, hp: 280, shield: 220, speed: 125, r: 13, sight: 560, time: 9, weapons: [beam(13, 300, 1.0)], ability: 'lancer' },
  warden: { kind: 'ship', cls: 'Destroyer', cost: { aether: 600, crew: 20 }, hp: 640, shield: 480, speed: 88, r: 20, sight: 520, time: 16, weapons: [beam(20, 340, 1.1), torp(42, 400, 3.5)], ability: 'overcharge' },
  basilisk: { kind: 'ship', cls: 'Battlecruiser', cost: { aether: 1100, crew: 38 }, hp: 1500, shield: 950, speed: 60, r: 30, sight: 540, time: 26, weapons: [beam(26, 380, 1.0), beam(26, 380, 1.0), torp(70, 440, 4.0)], ability: 'barrage', requires: 'lab' },
  scout: { kind: 'ship', cls: 'Scout', cost: { aether: 150, crew: 3 }, hp: 150, shield: 90, speed: 175, r: 11, sight: 820, time: 6, weapons: [beam(5, 260, 1.0)], ability: 'flare' },
  support: { kind: 'ship', cls: 'Support ship', cost: { aether: 420, crew: 10 }, hp: 480, shield: 360, speed: 90, r: 18, sight: 520, time: 14, weapons: [beam(8, 280, 1.2)], ability: 'faction', aura: true },
  artillery: { kind: 'ship', cls: 'Siege ship', cost: { aether: 750, crew: 16 }, hp: 560, shield: 300, speed: 55, r: 22, sight: 480, time: 20, weapons: [torp(85, 650, 3.6)], ability: 'bombard', requires: 'lab' },
  carrier: { kind: 'ship', cls: 'Carrier', cost: { aether: 1500, crew: 45 }, hp: 1800, shield: 950, speed: 48, r: 36, sight: 600, time: 32, weapons: [beam(14, 360, 1.2), beam(14, 360, 1.2)], ability: 'faction', hangar: 8, requires: 'lab' },
  fighter: { kind: 'ship', cls: 'Fighter', cost: { aether: 0, crew: 0 }, hp: 80, shield: 40, speed: 205, r: 6, sight: 320, time: 0, role: 'wing', weapons: [beam(8, 200, 0.7)] },
  starbase: { kind: 'station', cls: 'Starbase', cost: { aether: 1800, crew: 0 }, hp: 5000, shield: 2500, r: 75, sight: 720, time: 55, produces: ['constructor', 'harvester'], dropoff: true, crewRate: 0.6, weapons: [beam(24, 420, 1.3), beam(24, 420, 1.3), beam(24, 420, 1.3)] },
  refinery: { kind: 'station', cls: 'Mining station', cost: { aether: 800, crew: 0 }, hp: 1700, shield: 700, r: 52, sight: 460, time: 28, dropoff: true, bonus: 'harvester', weapons: [] },
  shipyard: { kind: 'station', cls: 'Shipyard', cost: { aether: 1000, crew: 0 }, hp: 2200, shield: 900, r: 62, sight: 460, time: 36, produces: ['scout', 'lancer', 'warden', 'support', 'artillery', 'basilisk', 'carrier'], weapons: [] },
  lab: { kind: 'station', cls: 'Research station', cost: { aether: 700, crew: 0 }, hp: 1500, shield: 650, r: 46, sight: 420, time: 30, research: ['shields', 'hull', 'mining'], weapons: [] },
  turret: { kind: 'station', cls: 'Defense platform', cost: { aether: 450, crew: 0 }, hp: 1300, shield: 900, r: 30, sight: 540, time: 20, weapons: [beam(20, 430, 0.9), torp(45, 460, 3.2)] },
  habitat: { kind: 'station', cls: 'Crew habitat', cost: { aether: 600, crew: 0 }, hp: 1300, shield: 500, r: 46, sight: 400, time: 26, crewRate: 0.45, weapons: [] }
};
export const BUILDABLE = ['refinery', 'shipyard', 'lab', 'turret', 'habitat', 'starbase'];
export const WARSHIPS = TYPES.shipyard.produces; // what a shipyard builds, in button order
export const selectable = (e) => !e.def || e.def.role !== 'wing'; // fighters fly themselves

export const RESEARCH = {
  shields: { name: 'Shield Harmonics', cost: 800, time: 40, desc: '+30% shield on every ship and station.' },
  hull: { name: 'Lattice Hulls', cost: 800, time: 40, desc: '+25% hull on every ship and station.' },
  mining: { name: 'Swarm Drills', cost: 600, time: 30, desc: '+40% mining speed.' }
};

const DIFF = {
  easy: { income: 0.75, think: 2.0, wave0: 2800, waveStep: 1400, firstAttack: 600 },
  normal: { income: 1.0, think: 1.0, wave0: 2400, waveStep: 1200, firstAttack: 420 },
  hard: { income: 1.3, think: 0.6, wave0: 2000, waveStep: 1000, firstAttack: 300 }
};

const dist2 = (ax, az, bx, bz) => (ax - bx) ** 2 + (az - bz) ** 2;
const dist = (a, b) => Math.sqrt(dist2(a.x, a.z, b.x, b.z));
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const inVeil = (x, z) => dist2(x, z, VEIL.x, VEIL.z) < VEIL.r * VEIL.r;

export function displayName(sim, e) {
  const f = FACTIONS[sim.sides[e.side].faction];
  return f.names[e.type] || e.type;
}

export function createSim(opts = {}) {
  const sim = {
    time: 0, nextId: 1, entities: [], byId: new Map(), moons: [], projectiles: [], events: [],
    over: false, winner: -1, fogT: 0,
    sides: [0, 1].map(i => ({
      i, faction: i === 0 ? (opts.playerFaction || 'solari') : (opts.aiFaction || 'vashkar'),
      aether: 2200, crew: 60, upg: { shields: 1, hull: 1, mining: 1 }, researched: {}, researching: {},
      isAI: i === 1 || !!opts.bothAI, ai: null,
      vis: new Uint8Array(FOG_COLS * FOG_ROWS), explored: new Uint8Array(FOG_COLS * FOG_ROWS),
      stats: { built: 0, lost: 0, killed: 0, mined: 0 }, lastAlert: -99
    }))
  };
  const diff = DIFF[opts.difficulty || 'normal'];
  sim.diff = diff;

  sim.tutorial = !!opts.tutorial;
  sim.buildRate = opts.tutorial ? 2.5 : 1; // training builds run faster
  sim.planets = MAP.planets.map(p => ({ ...p }));
  for (const [x, z, r, a] of MAP.moons) {
    sim.moons.push({ id: sim.nextId++, kind: 'moon', x, z, r, aether: a, max: a, seed: Math.random() });
  }
  for (const m of sim.moons) sim.byId.set(m.id, m);

  const starts = MAP.starts;
  sim.starts = starts;
  for (let s = 0; s < 2; s++) {
    const p = starts[s], dir = s === 0 ? 1 : -1;
    if (sim.tutorial && s === 1) { spawnTutorialOutpost(sim); continue; }
    spawn(sim, 'starbase', s, p.x, p.z, { built: true });
    spawn(sim, 'constructor', s, p.x + 130 * dir, p.z - 40 * dir);
    const h1 = spawn(sim, 'harvester', s, p.x + 90 * dir, p.z + 100 * dir);
    const h2 = spawn(sim, 'harvester', s, p.x + 140 * dir, p.z + 60 * dir);
    autoMine(sim, h1); autoMine(sim, h2);
    spawn(sim, 'lancer', s, p.x + 200 * dir, p.z - 120 * dir);
    spawn(sim, 'lancer', s, p.x + 230 * dir, p.z - 70 * dir);
    if (sim.sides[s].isAI && !sim.tutorial) sim.sides[s].ai = newAI(sim, s);
  }
  if (sim.tutorial) { sim.sides[0].aether = 5000; sim.sides[0].crew = 120; }
  updateFog(sim);
  return sim;
}

export function spawn(sim, type, side, x, z, extra = {}) {
  const def = TYPES[type], sd = sim.sides[side];
  const maxHp = def.hp * sd.upg.hull, maxSh = def.shield * sd.upg.shields * FACTIONS[sd.faction].shieldBonus;
  const e = {
    id: sim.nextId++, type, def, kind: def.kind, side, x, z, vx: 0, vz: 0,
    rot: side === 0 ? -Math.PI / 4 : (3 * Math.PI) / 4,
    hp: maxHp, maxHp, sh: maxSh, maxSh, lastHit: -99, built: true, progress: 1,
    order: null, queue: [], rally: null, cargo: 0, wcd: def.weapons.map(() => Math.random() * 0.5),
    acd: 0, stance: 'aggressive', target: null, guard: { x, z }, dead: false, born: sim.time,
    mineState: null, fx: { shieldFlash: 0, mend: 0 }, everSeen: [false, false], ...extra
  };
  if (!e.built) { e.hp = maxHp * 0.1; e.sh = 0; }
  sim.entities.push(e); sim.byId.set(e.id, e);
  return e;
}

// training run: a small, passive enemy outpost on the flank cluster, no starbase and no AI
export const TUTORIAL_OUTPOST = { refinery: { x: -1720, z: -1010 }, turret: { x: -1560, z: -820 } };
function spawnTutorialOutpost(sim) {
  spawn(sim, 'refinery', 1, TUTORIAL_OUTPOST.refinery.x, TUTORIAL_OUTPOST.refinery.z, { built: true });
  spawn(sim, 'turret', 1, TUTORIAL_OUTPOST.turret.x, TUTORIAL_OUTPOST.turret.z, { built: true });
}

// ---------- commands (used by UI and AI) ----------
export function canAfford(sim, side, cost) {
  const s = sim.sides[side];
  return s.aether >= (cost.aether || 0) && s.crew >= (cost.crew || 0);
}
function pay(sim, side, cost) { const s = sim.sides[side]; s.aether -= cost.aether || 0; s.crew -= cost.crew || 0; }
function refund(sim, side, cost) { const s = sim.sides[side]; s.aether += cost.aether || 0; s.crew = Math.min(CREW_CAP, s.crew + (cost.crew || 0)); }

export function hasBuilt(sim, side, type) {
  return sim.entities.some(e => !e.dead && e.side === side && e.type === type && e.built);
}

// returns error string or null
export function enqueue(sim, st, item) {
  if (!st.built || st.dead) return 'Station not ready';
  if (st.queue.length >= 5) return 'Queue is full';
  const side = st.side;
  if (TYPES[item]) {
    const def = TYPES[item];
    if (!st.def.produces || !st.def.produces.includes(item)) return 'Cannot build that here';
    if (def.requires && !hasBuilt(sim, side, def.requires)) return 'Requires a research station';
    if (!canAfford(sim, side, def.cost)) return sim.sides[side].aether < def.cost.aether ? 'Not enough aether' : 'Not enough crew';
    pay(sim, side, def.cost);
    st.queue.push({ item, t: 0, time: def.time, cost: def.cost });
    return null;
  }
  if (RESEARCH[item]) {
    const r = RESEARCH[item], sd = sim.sides[side];
    if (sd.researched[item] || sd.researching[item]) return 'Already researched';
    if (sd.aether < r.cost) return 'Not enough aether';
    sd.aether -= r.cost; sd.researching[item] = true;
    st.queue.push({ item, t: 0, time: r.time, cost: { aether: r.cost }, research: true });
    return null;
  }
  return 'Unknown item';
}

export function cancelQueue(sim, st, idx) {
  const q = st.queue[idx]; if (!q) return;
  st.queue.splice(idx, 1);
  refund(sim, st.side, q.cost);
  if (q.research) delete sim.sides[st.side].researching[q.item];
}

export function placementOK(sim, type, x, z, ignoreId) {
  const r = TYPES[type].r;
  if (x < -HW + r + 40 || x > HW - r - 40 || z < -HH + r + 40 || z > HH - r - 40) return false;
  if (dist2(x, z, VEIL.x, VEIL.z) < (VEIL.r + r) ** 2) return false;
  for (const m of sim.moons) if (dist2(x, z, m.x, m.z) < (m.r + r + 35) ** 2) return false;
  for (const p of sim.planets) if (dist2(x, z, p.x, p.z) < (p.cr + r + 40) ** 2) return false;
  for (const f of MAP.fields) if (dist2(x, z, f.x, f.z) < (f.r + r * 0.5) ** 2) return false;
  for (const e of sim.entities) {
    if (e.dead || e.kind !== 'station' || e.id === ignoreId) continue;
    if (dist2(x, z, e.x, e.z) < (e.def.r + r + 25) ** 2) return false;
  }
  for (const e of sim.entities) { // pending sites claimed by constructors
    if (e.dead || e.type !== 'constructor' || !e.order || e.order.type !== 'build' || e.order.site) continue;
    if (e.order.x === x && e.order.z === z) continue;
    if (dist2(x, z, e.order.x, e.order.z) < (TYPES[e.order.btype].r + r + 25) ** 2) return false;
  }
  return true;
}

export function orderBuild(sim, con, btype, x, z) {
  const def = TYPES[btype];
  if (!canAfford(sim, con.side, def.cost)) return 'Not enough aether';
  if (!placementOK(sim, btype, x, z)) return 'Cannot build there';
  clearOrder(sim, con);
  pay(sim, con.side, def.cost);
  con.order = { type: 'build', btype, x, z, site: null, paid: true };
  return null;
}

function clearOrder(sim, e) {
  if (e.order && e.order.type === 'build' && !e.order.site && e.order.paid) refund(sim, e.side, TYPES[e.order.btype].cost);
  e.order = null; e.target = null; e.mineState = null;
}

export function orderMove(sim, units, x, z, attackMove = false) {
  const ships = units.filter(u => u.kind === 'ship');
  const n = ships.length;
  const cols = Math.ceil(Math.sqrt(n));
  let cx = 0, cz = 0; for (const u of ships) { cx += u.x; cz += u.z; } cx /= n || 1; cz /= n || 1;
  const ang = Math.atan2(z - cz, x - cx);
  const spacing = 60;
  ships.sort((a, b) => b.def.r - a.def.r);
  ships.forEach((u, i) => {
    const row = Math.floor(i / cols), col = i % cols;
    const ox = (col - (cols - 1) / 2) * spacing, oz = row * spacing;
    // rotate offsets so the formation faces the direction of travel
    const fx = x + Math.cos(ang + Math.PI / 2) * ox - Math.cos(ang) * oz;
    const fz = z + Math.sin(ang + Math.PI / 2) * ox - Math.sin(ang) * oz;
    clearOrder(sim, u);
    u.order = { type: attackMove ? 'amove' : 'move', x: clamp(fx, -HW + 30, HW - 30), z: clamp(fz, -HH + 30, HH - 30) };
  });
  for (const u of units) if (u.kind === 'station' && u.def.produces) u.rally = { x, z };
}

export function orderAttack(sim, units, target) {
  for (const u of units) {
    if (u.kind !== 'ship') continue;
    if (u.def.weapons.length) { clearOrder(sim, u); u.order = { type: 'attack', target: target.id }; }
    else { clearOrder(sim, u); u.order = { type: 'move', x: u.x + (target.x - u.x) * 0.5, z: u.z + (target.z - u.z) * 0.5 }; }
  }
}

export function orderMine(sim, units, moon) {
  for (const u of units) if (u.def.role === 'mine') { clearOrder(sim, u); u.order = { type: 'mine', moon: moon.id }; u.mineState = 'go'; }
}

export function orderHelp(sim, units, site) {
  for (const u of units) if (u.def.role === 'build') { clearOrder(sim, u); u.order = { type: 'build', btype: site.type, x: site.x, z: site.z, site: site.id }; }
}

export function orderStop(sim, units) { for (const u of units) if (u.kind === 'ship') { clearOrder(sim, u); u.guard = { x: u.x, z: u.z }; } }

export function abilityOf(sim, u) {
  if (!u.def.ability) return null;
  if (u.def.ability === 'lancer' || u.def.ability === 'faction') return FACTIONS[sim.sides[u.side].faction].abilities[u.type];
  return u.def.ability;
}

export function useAbility(sim, u, pt) {
  const ab = abilityOf(sim, u); if (!ab || u.acd > 0 || u.dead) return false;
  const A = ABILITIES[ab];
  if (ab === 'jump') {
    if (!pt) return false;
    let dx = pt.x - u.x, dz = pt.z - u.z, d = Math.hypot(dx, dz);
    if (d < 1) return false;
    const k = Math.min(1, A.range / d);
    const nx = clamp(u.x + dx * k, -HW + 30, HW - 30), nz = clamp(u.z + dz * k, -HH + 30, HH - 30);
    sim.events.push({ e: 'jump', x1: u.x, z1: u.z, x2: nx, z2: nz, side: u.side });
    u.sh = Math.min(u.maxSh, u.sh + u.maxSh * 0.5); u.x = nx; u.z = nz; u.rot = Math.atan2(dz, dx); u.px = nx; u.pz = nz; u.prot = u.rot;
    if (u.order && (u.order.type === 'move' || u.order.type === 'amove')) u.order = null;
  } else if (ab === 'ion') {
    sim.events.push({ e: 'ion', x: u.x, z: u.z, r: A.radius, side: u.side });
    for (const t of sim.entities) {
      if (t.dead || t.side === u.side || !t.built) continue;
      if (dist2(t.x, t.z, u.x, u.z) < (A.radius + t.def.r) ** 2) { t.sh = Math.max(0, t.sh - A.dmg); t.lastHit = sim.time; t.fx.shieldFlash = 1; }
    }
  } else if (ab === 'mend') {
    const healed = [];
    for (const t of sim.entities) {
      if (t.dead || t.side !== u.side || !t.built) continue;
      if ((t.mendT || -99) > sim.time - 10) continue; // one chorus at a time
      if (dist2(t.x, t.z, u.x, u.z) < (A.radius + t.def.r) ** 2) { t.hp = Math.min(t.maxHp, t.hp + A.heal); t.fx.mend = 1; t.mendT = sim.time; healed.push(t.id); }
    }
    sim.events.push({ e: 'mend', x: u.x, z: u.z, r: A.radius, side: u.side, ids: healed });
  } else if (ab === 'overcharge') {
    u.sh = u.maxSh; u.fx.shieldFlash = 1.5;
    sim.events.push({ e: 'overcharge', id: u.id, side: u.side });
  } else if (ab === 'barrage') {
    const t = (u.target && sim.byId.get(u.target)) || nearestEnemy(sim, u, A.range, true);
    if (!t || t.dead) return false;
    for (let i = 0; i < A.count; i++) {
      const a = u.rot + (i - (A.count - 1) / 2) * 0.22;
      sim.projectiles.push({ x: u.x + Math.cos(a) * u.def.r, z: u.z + Math.sin(a) * u.def.r, vx: Math.cos(a) * 160, vz: Math.sin(a) * 160, target: t.id, dmg: A.dmg, side: u.side, speed: 300, life: 6, delay: i * 0.08, big: true });
    }
    sim.events.push({ e: 'barrage', id: u.id, side: u.side });
  } else if (ab === 'flare' || ab === 'bombard') {
    if (!pt) return false;
    const dx = pt.x - u.x, dz = pt.z - u.z, d = Math.hypot(dx, dz), k = d > A.range ? A.range / d : 1;
    const x = clamp(u.x + dx * k, -HW + 30, HW - 30), z = clamp(u.z + dz * k, -HH + 30, HH - 30);
    if (ab === 'flare') {
      (sim.reveals || (sim.reveals = [])).push({ side: u.side, x, z, r: A.radius, until: sim.time + A.dur });
      sim.fogT = 0;
      sim.events.push({ e: 'flare', x1: u.x, z1: u.z, x, z, r: A.radius, side: u.side });
    } else {
      (sim.strikes || (sim.strikes = [])).push({ x, z, t: A.delay, r: A.radius, dmg: A.dmg, side: u.side });
      sim.events.push({ e: 'bombard', id: u.id, x1: u.x, z1: u.z, x, z, r: A.radius, delay: A.delay, side: u.side });
      u.rot = Math.atan2(dz, dx);
    }
  } else if (ab === 'bulwark' || ab === 'prism') {
    const ids = [];
    for (const t of sim.entities) {
      if (t.dead || t.side !== u.side || !t.built || (ab === 'prism' && t.kind !== 'ship')) continue;
      if (dist2(t.x, t.z, u.x, u.z) >= (A.radius + t.def.r) ** 2) continue;
      if (ab === 'bulwark') t.bulwarkT = sim.time + A.dur; else { t.sh = t.maxSh; t.fx.shieldFlash = 1.2; }
      ids.push(t.id);
    }
    sim.events.push({ e: ab, x: u.x, z: u.z, r: A.radius, side: u.side, ids });
  } else if (ab === 'jam') {
    for (const t of sim.entities) {
      if (t.dead || t.side === u.side || !t.built) continue;
      if (dist2(t.x, t.z, u.x, u.z) < (A.radius + t.def.r) ** 2) { t.sh = Math.max(0, t.sh - A.dmg); t.jamT = sim.time + A.dur; t.lastHit = sim.time; t.fx.shieldFlash = 1; }
    }
    sim.events.push({ e: 'jam', x: u.x, z: u.z, r: A.radius, side: u.side });
  } else if (ab === 'scramble' || ab === 'bloom') {
    const cap = wingSize(sim, u);
    let n = wingOf(sim, u).length;
    while (n < cap) { launchFighter(sim, u); n++; }
    for (const f of wingOf(sim, u)) f.sh = f.maxSh;
    if (ab === 'bloom') { u.hp = Math.min(u.maxHp, u.hp + A.heal); u.fx.mend = 1; }
    sim.events.push({ e: ab, id: u.id, x: u.x, z: u.z, side: u.side });
  } else if (ab === 'swarm') {
    const w = wingOf(sim, u);
    if (!w.length) return false;
    for (const f of w) f.frenzyT = sim.time + A.dur;
    sim.events.push({ e: 'swarm', id: u.id, ids: w.map(f => f.id), side: u.side });
  }
  u.acd = A.cd;
  return true;
}

// ---------- carriers ----------
export function wingSize(sim, c) { return FACTIONS[sim.sides[c.side].faction].wing || 4; }
export function wingOf(sim, c) { return sim.entities.filter(f => !f.dead && f.parent === c.id); }
function launchFighter(sim, c) {
  const a = c.rot + Math.PI + (Math.random() - 0.5) * 1.2;
  const f = spawn(sim, 'fighter', c.side, c.x + Math.cos(a) * (c.def.r + 10), c.z + Math.sin(a) * (c.def.r + 10), { parent: c.id, orbit: Math.random() * Math.PI * 2 });
  f.rot = a;
  sim.events.push({ e: 'launch', id: f.id, side: c.side });
  return f;
}

export function autoMine(sim, h) {
  const m = nearestMoon(sim, h.x, h.z, h.side);
  if (m) { h.order = { type: 'mine', moon: m.id }; h.mineState = 'go'; }
}

function nearestMoon(sim, x, z, side) {
  let best = null, bd = Infinity;
  for (const m of sim.moons) {
    if (m.aether <= 0) continue;
    let d = dist2(x, z, m.x, m.z);
    // avoid moons that the enemy obviously holds
    for (const e of sim.entities) if (!e.dead && e.side !== side && e.kind === 'station' && dist2(e.x, e.z, m.x, m.z) < 450 * 450) d += 4e6;
    if (d < bd) { bd = d; best = m; }
  }
  return best;
}

function nearestDropoff(sim, u) {
  let best = null, bd = Infinity;
  for (const e of sim.entities) {
    if (e.dead || e.side !== u.side || !e.built || !e.def.dropoff) continue;
    const d = dist2(u.x, u.z, e.x, e.z);
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}

export function visibleTo(sim, e, side) {
  if (e.side === side) return true;
  const c = cellOf(e.x, e.z);
  return sim.sides[side].vis[c] === 1;
}
export function cellOf(x, z) {
  const cx = clamp(Math.floor((x + HW) / FOG_CELL), 0, FOG_COLS - 1), cz = clamp(Math.floor((z + HH) / FOG_CELL), 0, FOG_ROWS - 1);
  return cz * FOG_COLS + cx;
}

function nearestEnemy(sim, u, range, preferCombat) {
  let best = null, bs = Infinity;
  for (const t of sim.entities) {
    if (t.dead || t.side === u.side) continue;
    const d = Math.sqrt(dist2(u.x, u.z, t.x, t.z)) - t.def.r;
    if (d > range) continue;
    if (!visibleTo(sim, t, u.side)) continue;
    let s = d;
    if (preferCombat) { if (t.def.weapons.length) s -= 160; if (!t.built) s += 200; }
    if (s < bs) { bs = s; best = t; }
  }
  return best;
}

function maxRange(def) { let r = 0; for (const w of def.weapons) r = Math.max(r, w.range); return r; }

// ---------- damage ----------
function damage(sim, t, dmg, srcSide, srcX, srcZ) {
  if (t.dead) return;
  t.lastHit = sim.time;
  if (t.bulwarkT > sim.time) dmg *= 0.6;
  let shieldHit = false;
  if (t.sh > 0 && !inVeil(t.x, t.z) && t.built) {
    const a = Math.min(t.sh, dmg); t.sh -= a; dmg -= a; shieldHit = true; t.fx.shieldFlash = 1;
  }
  t.hp -= dmg;
  if (srcX !== undefined) t.fx.hitDir = Math.atan2(srcZ - t.z, srcX - t.x);
  if (t.hp <= 0) kill(sim, t, srcSide);
  return shieldHit;
}

function kill(sim, t, bySide) {
  if (t.dead) return;
  t.dead = true; t.hp = 0;
  sim.events.push({ e: 'explode', x: t.x, z: t.z, size: t.def.r, station: t.kind === 'station', side: t.side, id: t.id });
  const wing = t.def.role === 'wing';
  if (!wing) sim.sides[t.side].stats.lost++;
  if (!wing && bySide !== undefined && bySide !== t.side) sim.sides[bySide].stats.killed++;
  if (t.order && t.order.type === 'build' && !t.order.site && t.order.paid) refund(sim, t.side, TYPES[t.order.btype].cost);
  // a site with no constructor left keeps its progress; queues are lost
  for (const q of t.queue) if (q.research) delete sim.sides[t.side].researching[q.item];
}

// ---------- main step ----------
export function step(sim, dt) {
  if (sim.over) return;
  CUR = sim;
  sim.time += dt;
  const ents = sim.entities;

  for (const sd of sim.sides) {
    // crew generation
    let rate = 0;
    for (const e of ents) if (!e.dead && e.side === sd.i && e.built && e.def.crewRate) rate += e.def.crewRate;
    sd.crew = Math.min(CREW_CAP, sd.crew + rate * dt);
  }

  applyAuras(sim, dt);

  for (const e of ents) {
    if (e.dead) continue;
    if (e.acd > 0) e.acd -= dt;
    const rof = (e.rofT > sim.time ? 1.35 : 1) * (e.frenzyT > sim.time ? 2 : 1);
    for (let i = 0; i < e.wcd.length; i++) if (e.wcd[i] > 0) e.wcd[i] -= dt * rof;
    if (e.fx.shieldFlash > 0) e.fx.shieldFlash -= dt * 2.5;
    // shield regen
    if (e.built && sim.time - e.lastHit > 5 && e.sh < e.maxSh && !inVeil(e.x, e.z) && !(e.jamT > sim.time)) e.sh = Math.min(e.maxSh, e.sh + e.maxSh * 0.05 * dt);
    // Lumen Choir hulls slowly regrow out of combat
    const hr = FACTIONS[sim.sides[e.side].faction].hullRegen;
    if (hr && e.built && sim.time - e.lastHit > 8 && e.hp < e.maxHp) e.hp = Math.min(e.maxHp, e.hp + e.maxHp * hr * dt);
    if (e.fx.mend > 0) e.fx.mend -= dt * 1.5;
    if (e.kind === 'station') stepStation(sim, e, dt); else stepShip(sim, e, dt);
  }

  stepProjectiles(sim, dt);
  stepStrikes(sim, dt);
  separate(sim, dt);

  // cleanup
  if (ents.some(e => e.dead)) {
    for (const e of ents) if (e.dead) sim.byId.delete(e.id);
    sim.entities = ents.filter(e => !e.dead);
  }

  if (sim.reveals && sim.reveals.some(r => r.until !== undefined && r.until <= sim.time)) sim.reveals = sim.reveals.filter(r => r.until === undefined || r.until > sim.time);
  sim.fogT -= dt;
  if (sim.fogT <= 0) { sim.fogT = 0.2; updateFog(sim); }

  for (const sd of sim.sides) if (sd.ai) aiThink(sim, sd.ai, dt);

  // victory check
  for (let s = 0; s < 2; s++) {
    const alive = sim.entities.some(e => e.side === s && (e.kind === 'station' || e.type === 'constructor'));
    if (!alive) { sim.over = true; sim.winner = 1 - s; sim.events.push({ e: 'gameover', winner: 1 - s }); break; }
  }
}

// support ships: each faction's aura works on friendly ships nearby (marks them for this step)
function applyAuras(sim, dt) {
  const sup = sim.entities.filter(e => !e.dead && e.def.aura && e.built);
  if (!sup.length) return;
  for (const t of sim.entities) {
    if (t.dead || t.kind !== 'ship' || !t.built) continue;
    for (const s of sup) {
      if (s.side !== t.side || dist2(s.x, s.z, t.x, t.z) > (AURA_R + t.def.r) ** 2) continue;
      const f = sim.sides[s.side].faction;
      if (f === 'solari') { if (!inVeil(t.x, t.z) && !(t.jamT > sim.time)) t.sh = Math.min(t.maxSh, t.sh + 20 * dt); }
      else if (f === 'vashkar') t.rofT = sim.time + dt; // read in the weapon cooldown below
      else t.hp = Math.min(t.maxHp, t.hp + 16 * dt);
      break; // auras of the same kind do not stack
    }
  }
}

// bombardment shells land after a delay and hit everything hostile in the blast
function stepStrikes(sim, dt) {
  if (!sim.strikes || !sim.strikes.length) return;
  for (const s of sim.strikes) {
    s.t -= dt;
    if (s.t > 0) continue;
    for (const t of sim.entities) {
      if (t.dead || t.side === s.side) continue;
      if (dist2(t.x, t.z, s.x, s.z) < (s.r + t.def.r) ** 2) damage(sim, t, s.dmg, s.side, s.x, s.z);
    }
    sim.events.push({ e: 'strike', x: s.x, z: s.z, r: s.r, side: s.side });
  }
  sim.strikes = sim.strikes.filter(s => s.t > 0);
}

function stepStation(sim, st, dt) {
  if (!st.built) return;
  const sd = sim.sides[st.side];
  const q = st.queue[0];
  if (q) {
    q.t += dt * (sim.buildRate || 1);
    if (q.t >= q.time) {
      st.queue.shift();
      if (q.research) {
        delete sd.researching[q.item]; sd.researched[q.item] = true;
        applyResearch(sim, st.side, q.item);
        sim.events.push({ e: 'msg', side: st.side, text: RESEARCH[q.item].name + ' complete' });
      } else {
        const a = st.side === 0 ? -0.6 : 2.5;
        const u = spawn(sim, q.item, st.side, st.x + Math.cos(a) * (st.def.r + 30), st.z + Math.sin(a) * (st.def.r + 30));
        sd.stats.built++;
        sim.events.push({ e: 'spawned', id: u.id, side: st.side });
        if (u.def.role === 'mine') autoMine(sim, u);
        if (u.def.hangar) for (let i = 0; i < wingSize(sim, u); i++) launchFighter(sim, u); // carriers leave the yard with a full wing
        else if (st.rally) { u.order = { type: 'move', x: st.rally.x + (Math.random() - 0.5) * 80, z: st.rally.z + (Math.random() - 0.5) * 80 }; }
        else u.order = { type: 'move', x: st.x + Math.cos(a) * (st.def.r + 110), z: st.z + Math.sin(a) * (st.def.r + 110) };
      }
    }
  }
  // weapons
  if (st.def.weapons.length) fireWeapons(sim, st, null);
}

function applyResearch(sim, side, item) {
  const sd = sim.sides[side];
  if (item === 'shields') sd.upg.shields = 1.3;
  if (item === 'hull') sd.upg.hull = 1.25;
  if (item === 'mining') sd.upg.mining = 1.4;
  for (const e of sim.entities) {
    if (e.side !== side || e.dead) continue;
    const mh = e.def.hp * sd.upg.hull, ms = e.def.shield * sd.upg.shields * FACTIONS[sd.faction].shieldBonus;
    e.hp *= mh / e.maxHp; e.sh *= ms / e.maxSh; e.maxHp = mh; e.maxSh = ms;
  }
}

function fireWeapons(sim, u, preferred) {
  const def = u.def;
  for (let i = 0; i < def.weapons.length; i++) {
    if (u.wcd[i] > 0) continue;
    const w = def.weapons[i];
    let t = null;
    if (preferred && !preferred.dead && dist(u, preferred) - preferred.def.r <= w.range && visibleTo(sim, preferred, u.side)) t = preferred;
    else t = nearestEnemy(sim, u, w.range, true);
    if (!t) continue;
    u.wcd[i] = w.cd * (0.9 + Math.random() * 0.2);
    if (w.kind === 'beam') {
      const sh = damage(sim, t, w.dmg, u.side, u.x, u.z);
      sim.events.push({ e: 'beam', from: u.id, to: t.id, x1: u.x, z1: u.z, x2: t.x, z2: t.z, side: u.side, shield: sh, slot: i, tr: t.def.r });
    } else {
      sim.projectiles.push({ x: u.x, z: u.z, vx: Math.cos(u.rot) * 120, vz: Math.sin(u.rot) * 120, target: t.id, dmg: w.dmg, side: u.side, speed: 280, life: 5, delay: 0 });
      sim.events.push({ e: 'torp', x: u.x, z: u.z, side: u.side });
    }
    if (t.side === 0 || t.side === 1) alertSide(sim, t);
  }
}

function alertSide(sim, t) {
  const sd = sim.sides[t.side];
  if (sim.time - sd.lastAlert > 20) {
    sd.lastAlert = sim.time;
    sim.events.push({ e: 'alert', side: t.side, x: t.x, z: t.z, text: t.kind === 'station' ? 'Our station is under attack' : 'Our ships are under attack' });
  }
}

function stepProjectiles(sim, dt) {
  for (const p of sim.projectiles) {
    if (p.delay > 0) { p.delay -= dt; continue; }
    p.life -= dt;
    const t = sim.byId.get(p.target);
    if (t && !t.dead) {
      const dx = t.x - p.x, dz = t.z - p.z, d = Math.hypot(dx, dz);
      // homing: steer velocity toward target
      const tx = (dx / d) * p.speed, tz = (dz / d) * p.speed;
      const k = Math.min(1, dt * 4);
      p.vx += (tx - p.vx) * k; p.vz += (tz - p.vz) * k;
      if (d < t.def.r + 6) {
        const sh = damage(sim, t, p.dmg, p.side, p.x, p.z);
        sim.events.push({ e: 'hit', x: p.x, z: p.z, shield: sh, big: !!p.big, side: t.side });
        p.life = -1;
      }
    }
    p.x += p.vx * dt; p.z += p.vz * dt;
  }
  sim.projectiles = sim.projectiles.filter(p => p.life > 0);
}

// steer around planets and moons that sit between a ship and where it is going
let CUR = null; // the sim being stepped (set in step)
function avoidAngle(u, tx, tz, desired) {
  if (!CUR) return desired;
  const dx = tx - u.x, dz = tz - u.z, D = Math.hypot(dx, dz);
  if (D < 1) return desired;
  const nx = dx / D, nz = dz / D;
  let best = null, bestAlong = Infinity;
  const check = (ox, oz, or) => {
    if (dist2(tx, tz, ox, oz) < (or + 70) ** 2) return; // heading to this body (mining a moon, say)
    const R = or + u.def.r + 14;
    const wx = ox - u.x, wz = oz - u.z;
    const along = wx * nx + wz * nz;
    if (along < -R * 0.3 || along > D + R || along > R + 320) return;
    const lat = Math.abs(wx * nz - wz * nx);
    if (lat >= R) return;
    if (along < bestAlong) { bestAlong = along; best = { wx, wz, R }; }
  };
  for (const p of CUR.planets) check(p.x, p.z, p.cr);
  for (const m of CUR.moons) check(m.x, m.z, m.r);
  if (u.def.r >= 18) for (const e of CUR.entities) if (e.kind === 'station' && !e.dead) check(e.x, e.z, e.def.r - 4); // big hulls steer round stations too
  if (!best) return desired;
  const w = Math.hypot(best.wx, best.wz), toC = Math.atan2(best.wz, best.wx);
  const off = w > best.R ? Math.asin(Math.min(1, best.R / w)) : Math.PI / 2 + 0.25;
  const a1 = toC + off, a2 = toC - off;
  const diff = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return Math.abs(d); };
  // keep turning the same way around a body so ships do not dither on the far side
  if (u.avoidSide && u.avoidT > (CUR.time - 1)) return u.avoidSide > 0 ? a1 : a2;
  const pickA = diff(a1, desired) <= diff(a2, desired);
  u.avoidSide = pickA ? 1 : -1; u.avoidT = CUR.time;
  return pickA ? a1 : a2;
}
export function terrainSpeed(x, z) { return inField(x, z) ? 0.55 : 1; }

function moveToward(u, tx, tz, dt, arriveDist = 8) {
  const dx = tx - u.x, dz = tz - u.z, d = Math.hypot(dx, dz);
  const sp = u.def.speed * terrainSpeed(u.x, u.z);
  if (d < arriveDist) { u.vx *= 0.8; u.vz *= 0.8; return true; }
  const slow = Math.min(1, d / 120);
  const desiredAng = avoidAngle(u, tx, tz, Math.atan2(dz, dx));
  if (u.avoidT !== undefined && u.avoidT < (CUR ? CUR.time : 0) - 1) u.avoidSide = 0;
  // turn toward
  let da = desiredAng - u.rot;
  while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
  const turn = (u.def.r > 25 ? 1.6 : 2.8) * dt;
  u.rot += clamp(da, -turn, turn);
  const align = Math.max(0.25, Math.cos(da));
  const v = sp * slow * align;
  u.vx = Math.cos(u.rot) * v; u.vz = Math.sin(u.rot) * v;
  return false;
}

function faceToward(u, tx, tz, dt) {
  const desiredAng = Math.atan2(tz - u.z, tx - u.x);
  let da = desiredAng - u.rot;
  while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
  u.rot += clamp(da, -2 * dt, 2 * dt);
}

function stepShip(sim, u, dt) {
  // how far the ship really moved last step (after being jostled), used to spot crowding
  if (u.sx !== undefined) u.lastSpeed = Math.hypot(u.x - u.sx, u.z - u.sz) / dt;
  u.sx = u.x; u.sz = u.z;
  const o = u.order;
  const def = u.def;
  let moving = false;
  let engageTarget = null;

  if (def.role === 'mine') { stepMiner(sim, u, dt); integrate(u, dt); return; }
  if (def.role === 'build') { stepBuilder(sim, u, dt); integrate(u, dt); return; }
  if (def.role === 'wing') { stepFighter(sim, u, dt); integrate(u, dt); return; }
  if (def.hangar) {
    // a carrier grows a new fighter every few seconds until its wing is full
    if (wingOf(sim, u).length < wingSize(sim, u)) { u.hangarT = (u.hangarT || 0) + dt; if (u.hangarT >= def.hangar) { u.hangarT = 0; launchFighter(sim, u); } }
    else u.hangarT = 0;
  }

  if (o && o.type === 'move') {
    if (moveToward(u, o.x, o.z, dt, 12) || crowded(u, o, dt)) { u.order = null; u.guard = { x: u.x, z: u.z }; } else moving = true;
  } else if (o && o.type === 'attack') {
    const t = sim.byId.get(o.target);
    if (!t || t.dead || !visibleTo(sim, t, u.side)) { u.order = null; u.guard = { x: u.x, z: u.z }; }
    else {
      engageTarget = t;
      const range = maxRange(def) * 0.8 + t.def.r;
      if (dist(u, t) > range) { moveToward(u, t.x, t.z, dt, 0); moving = true; }
      else { u.vx *= 0.9; u.vz *= 0.9; faceToward(u, t.x, t.z, dt); }
    }
  } else if (o && o.type === 'amove') {
    const t = nearestEnemy(sim, u, def.sight, true);
    if (t) {
      engageTarget = t;
      const range = maxRange(def) * 0.8 + t.def.r;
      if (dist(u, t) > range) { moveToward(u, t.x, t.z, dt, 0); moving = true; }
      else { u.vx *= 0.9; u.vz *= 0.9; faceToward(u, t.x, t.z, dt); }
    } else if (moveToward(u, o.x, o.z, dt, 12) || crowded(u, o, dt)) { u.order = null; u.guard = { x: u.x, z: u.z }; } else moving = true;
  } else {
    // idle: stance behaviour
    if (u.stance === 'aggressive') {
      const t = nearestEnemy(sim, u, def.sight * 0.9, true);
      const leash = 700;
      if (t && dist2(t.x, t.z, u.guard.x, u.guard.z) < leash * leash) {
        engageTarget = t;
        const range = maxRange(def) * 0.8 + t.def.r;
        if (dist(u, t) > range) { moveToward(u, t.x, t.z, dt, 0); moving = true; }
        else { u.vx *= 0.9; u.vz *= 0.9; faceToward(u, t.x, t.z, dt); }
      } else if (dist2(u.x, u.z, u.guard.x, u.guard.z) > 40 * 40) { moveToward(u, u.guard.x, u.guard.z, dt, 30); moving = true; }
      else { u.vx *= 0.9; u.vz *= 0.9; }
    } else {
      u.vx *= 0.85; u.vz *= 0.85;
      const t = nearestEnemy(sim, u, maxRange(def), true);
      if (t) { engageTarget = t; faceToward(u, t.x, t.z, dt); }
    }
  }
  u.target = engageTarget ? engageTarget.id : null;
  if (def.weapons.length) fireWeapons(sim, u, engageTarget);
  u.moving = moving;
  integrate(u, dt);
}

// fighters stay near their carrier and attack what it fights, or anything close to it
function stepFighter(sim, u, dt) {
  const c = sim.byId.get(u.parent);
  if (!c || c.dead) { kill(sim, u); return; }
  let t = c.target ? sim.byId.get(c.target) : null;
  if (t && (t.dead || dist2(t.x, t.z, c.x, c.z) > 750 * 750)) t = null;
  if (!t) { const n = nearestEnemy(sim, u, 380, true); if (n && dist2(n.x, n.z, c.x, c.z) < 650 * 650) t = n; }
  u.target = t ? t.id : null;
  if (t) {
    // strafing runs: circle the target just inside gun range
    u.orbit += dt * 1.6;
    const R = t.def.r + 120;
    moveToward(u, t.x + Math.cos(u.orbit) * R, t.z + Math.sin(u.orbit) * R, dt, 0);
    fireWeapons(sim, u, t);
  } else {
    u.orbit += dt * 0.9;
    const R = c.def.r + 55;
    moveToward(u, c.x + Math.cos(u.orbit) * R, c.z + Math.sin(u.orbit) * R, dt, 0);
  }
  u.moving = true;
}

// a ship that is close to its destination but boxed in by other ships counts as arrived
function crowded(u, o, dt) {
  const nr = 110 + u.def.r * 3; // big hulls give up sooner on a crowded spot
  const near = dist2(u.x, u.z, o.x, o.z) < nr * nr;
  const actual = u.lastSpeed === undefined ? 1e9 : u.lastSpeed;
  if (near && actual < u.def.speed * 0.25) u.crowdT = (u.crowdT || 0) + dt; else u.crowdT = 0;
  return u.crowdT > 1.5;
}

function integrate(u, dt) {
  u.x = clamp(u.x + u.vx * dt, -HW + 20, HW - 20);
  u.z = clamp(u.z + u.vz * dt, -HH + 20, HH - 20);
}

function stepMiner(sim, u, dt) {
  const o = u.order;
  if (!o) { u.vx *= 0.9; u.vz *= 0.9; return; }
  if (o.type === 'move') { if (moveToward(u, o.x, o.z, dt, 12) || crowded(u, o, dt)) u.order = null; return; }
  if (o.type !== 'mine') { u.order = null; return; }
  let m = sim.byId.get(o.moon);
  if (!m || m.aether <= 0) {
    if (u.cargo > 0 && u.mineState !== 'return') { u.mineState = 'return'; }
    else if (u.mineState !== 'return') {
      const nm = nearestMoon(sim, u.x, u.z, u.side);
      if (!nm) { u.order = null; return; }
      o.moon = nm.id; m = nm; u.mineState = 'go';
    }
  }
  if (u.mineState === 'go') {
    const ang = Math.atan2(u.z - m.z, u.x - m.x);
    const tx = m.x + Math.cos(ang) * (m.r + 22), tz = m.z + Math.sin(ang) * (m.r + 22);
    moveToward(u, tx, tz, dt, 4);
    if (dist2(u.x, u.z, m.x, m.z) < (m.r + u.def.r + 30) ** 2) u.mineState = 'mining';
  } else if (u.mineState === 'mining') {
    u.vx *= 0.8; u.vz *= 0.8;
    faceToward(u, m.x, m.z, dt);
    const amt = Math.min(u.def.rate * sim.sides[u.side].upg.mining * dt, m.aether, u.def.cap - u.cargo);
    m.aether -= amt; u.cargo += amt;
    u.mining = true;
    if (u.cargo >= u.def.cap - 0.01 || m.aether <= 0) { u.mineState = 'return'; u.mining = false; }
  } else if (u.mineState === 'return') {
    u.mining = false;
    const d = nearestDropoff(sim, u);
    if (!d) { u.vx *= 0.9; u.vz *= 0.9; return; }
    const ang = Math.atan2(u.z - d.z, u.x - d.x);
    moveToward(u, d.x + Math.cos(ang) * (d.def.r + 20), d.z + Math.sin(ang) * (d.def.r + 20), dt, 4);
    if (dist2(u.x, u.z, d.x, d.z) < (d.def.r + u.def.r + 34) ** 2) {
      const sd = sim.sides[u.side];
      const gain = u.cargo * (sd.isAI && sd.ai ? sim.diff.income : 1);
      sd.aether += gain; sd.stats.mined += gain; u.cargo = 0;
      sim.events.push({ e: 'deliver', id: u.id, side: u.side, amt: Math.round(gain) });
      if (!m || m.aether <= 0) { const nm = nearestMoon(sim, u.x, u.z, u.side); if (nm) o.moon = nm.id; else { u.order = null; return; } }
      u.mineState = 'go';
    }
  }
}

function stepBuilder(sim, u, dt) {
  const o = u.order;
  u.building = false;
  if (!o) { u.vx *= 0.9; u.vz *= 0.9; return; }
  if (o.type === 'move') { if (moveToward(u, o.x, o.z, dt, 12) || crowded(u, o, dt)) u.order = null; return; }
  if (o.type !== 'build') { u.order = null; return; }
  const def = TYPES[o.btype];
  let site = o.site ? sim.byId.get(o.site) : null;
  if (o.site && (!site || site.dead || site.built)) { u.order = null; return; }
  const ang = Math.atan2(u.z - o.z, u.x - o.x);
  const tx = o.x + Math.cos(ang) * (def.r + 30), tz = o.z + Math.sin(ang) * (def.r + 30);
  if (!moveToward(u, tx, tz, dt, 14)) return;
  if (!site) {
    // something may have moved onto the site; re-check stations/moons only
    if (!placementOK(sim, o.btype, o.x, o.z)) { refund(sim, u.side, def.cost); o.paid = false; u.order = null; sim.events.push({ e: 'msg', side: u.side, text: 'Build site blocked' }); return; }
    site = spawn(sim, o.btype, u.side, o.x, o.z, { built: false, progress: 0 });
    site.rot = 0;
    o.site = site.id; o.paid = false;
  }
  faceToward(u, site.x, site.z, dt);
  u.building = true;
  const inc = (dt * (sim.buildRate || 1)) / def.time;
  site.progress = Math.min(1, site.progress + inc);
  site.hp = Math.min(site.maxHp, site.hp + site.maxHp * 0.9 * inc);
  if (site.progress >= 1) {
    site.built = true; site.sh = site.maxSh;
    sim.sides[u.side].stats.built++;
    sim.events.push({ e: 'built', id: site.id, side: u.side });
    if (def.bonus) { const h = spawn(sim, def.bonus, u.side, site.x + def.r + 25, site.z); autoMine(sim, h); }
    u.order = null;
  }
}

function separate(sim, dt) {
  const ships = sim.entities.filter(e => e.kind === 'ship' && !e.dead);
  for (let i = 0; i < ships.length; i++) {
    const a = ships[i];
    for (let j = i + 1; j < ships.length; j++) {
      const b = ships[j];
      if (a.def.role || b.def.role) continue; // mining and construction ships pass through other ships
      const min = a.def.r + b.def.r + 6;
      const dx = b.x - a.x, dz = b.z - a.z, d2 = dx * dx + dz * dz;
      if (d2 < min * min && d2 > 0.0001) {
        const d = Math.sqrt(d2), push = (min - d) * 0.5 * Math.min(1, dt * 8);
        const nx = dx / d, nz = dz / d;
        if (!a.mining) { a.x -= nx * push; a.z -= nz * push; }
        if (!b.mining) { b.x += nx * push; b.z += nz * push; }
      }
    }
    // obstacles
    for (const m of sim.moons) pushOut(a, m.x, m.z, m.r + a.def.r);
    for (const p of sim.planets) pushOut(a, p.x, p.z, p.cr + a.def.r);
    // own stations let friendly ships slip past (bases get crowded); enemy stations are solid
    for (const s of sim.entities) if (s.kind === 'station' && !s.dead && s.side !== a.side) pushOut(a, s.x, s.z, s.def.r + a.def.r - 4);
  }
}
function pushOut(a, x, z, min) {
  const dx = a.x - x, dz = a.z - z, d2 = dx * dx + dz * dz;
  if (d2 < min * min) {
    const d = Math.sqrt(d2) || 1;
    a.x = x + (dx / d) * min; a.z = z + (dz / d) * min;
  }
}

// ---------- fog of war ----------
export function updateFog(sim) {
  for (const sd of sim.sides) {
    sd.vis.fill(0);
    for (const e of sim.entities) {
      if (e.dead || e.side !== sd.i) continue;
      const r = (e.built ? e.def.sight : e.def.r + 120) * (inDust(e.x, e.z) ? 0.55 : 1);
      const c0 = Math.floor((e.x - r + HW) / FOG_CELL), c1 = Math.floor((e.x + r + HW) / FOG_CELL);
      const r0 = Math.floor((e.z - r + HH) / FOG_CELL), r1 = Math.floor((e.z + r + HH) / FOG_CELL);
      const rr = r * r;
      for (let cz = Math.max(0, r0); cz <= Math.min(FOG_ROWS - 1, r1); cz++) {
        const wz = -HH + (cz + 0.5) * FOG_CELL;
        for (let cx = Math.max(0, c0); cx <= Math.min(FOG_COLS - 1, c1); cx++) {
          const wx = -HW + (cx + 0.5) * FOG_CELL;
          if ((wx - e.x) ** 2 + (wz - e.z) ** 2 <= rr) { const k = cz * FOG_COLS + cx; sd.vis[k] = 1; sd.explored[k] = 1; }
        }
      }
    }
    for (const rv of sim.reveals || []) { // places a side can see without ships there (training run)
      if (rv.side !== sd.i) continue;
      for (let cz = 0; cz < FOG_ROWS; cz++) for (let cx = 0; cx < FOG_COLS; cx++) {
        const wx = -HW + (cx + 0.5) * FOG_CELL, wz = -HH + (cz + 0.5) * FOG_CELL;
        if ((wx - rv.x) ** 2 + (wz - rv.z) ** 2 <= rv.r * rv.r) { const k = cz * FOG_COLS + cx; sd.vis[k] = 1; sd.explored[k] = 1; }
      }
    }
    for (const e of sim.entities) if (e.side !== sd.i && sd.vis[cellOf(e.x, e.z)]) e.everSeen[sd.i] = true;
  }
}

// ---------- AI ----------
function newAI(sim, side) {
  return { side, t: 0, plan: 0, waveN: 0, attacking: [], lastWave: 0, gather: null, buildCount: {}, expoTarget: null };
}

const AI_PLAN = ['refinery', 'shipyard', 'turret', 'lab', 'habitat', 'refinery', 'turret', 'shipyard', 'habitat', 'refinery', 'turret', 'turret'];

function aiThink(sim, ai, dt) {
  ai.t -= dt;
  if (ai.t > 0) return;
  ai.t = sim.diff.think;
  const s = ai.side, sd = sim.sides[s];
  const mine = sim.entities.filter(e => e.side === s && !e.dead);
  const base = mine.find(e => e.type === 'starbase' && e.built) || mine.find(e => e.kind === 'station' && e.built);
  const harvesters = mine.filter(e => e.type === 'harvester');
  const builders = mine.filter(e => e.type === 'constructor');
  const yards = mine.filter(e => e.type === 'shipyard' && e.built);
  const army = mine.filter(e => e.kind === 'ship' && e.def.weapons.length && e.def.role !== 'wing');
  const refineries = mine.filter(e => e.type === 'refinery');
  const starbase = mine.find(e => e.type === 'starbase' && e.built);

  // idle harvesters back to work
  for (const h of harvesters) if (!h.order) autoMine(sim, h);

  // economy: constructors and harvesters from starbase
  if (starbase && starbase.queue.length === 0) {
    const wantB = sim.time > 360 ? 2 : 1;
    const wantH = Math.min(12, 3 + refineries.length * 3);
    if (builders.length < wantB) enqueue(sim, starbase, 'constructor');
    else if (harvesters.length < wantH && sd.aether > 400) enqueue(sim, starbase, 'harvester');
  }

  // construction plan
  const idleB = builders.filter(b => !b.order);
  if (idleB.length && base) {
    // finish abandoned sites first
    const site = mine.find(e => e.kind === 'station' && !e.built && !builders.some(b => b.order && b.order.site === e.id));
    if (site) orderHelp(sim, [idleB[0]], site);
    else if (ai.plan < AI_PLAN.length || (sim.time > 600 && sim.time - (ai.lastExtra || 0) > 90)) {
      let btype = ai.plan < AI_PLAN.length ? AI_PLAN[ai.plan] : null;
      if (!btype) {
        ai.lastExtra = sim.time;
        const turrets = mine.filter(e => e.type === 'turret').length;
        btype = !starbase ? 'starbase' : Math.random() < 0.6 ? 'refinery' : turrets < 6 ? 'turret' : 'refinery';
      }
      const def = TYPES[btype];
      const reserve = btype === 'shipyard' && yards.length === 0 ? 0 : 200;
      if (sd.aether >= def.cost.aether + reserve) {
        const pos = aiSite(sim, s, btype, base);
        if (pos && !orderBuild(sim, idleB[0], btype, pos.x, pos.z)) ai.plan++;
        else if (!pos) ai.plan++;
      }
    }
  }

  // research
  const lab = mine.find(e => e.type === 'lab' && e.built);
  if (lab && lab.queue.length === 0) {
    for (const r of ['mining', 'shields', 'hull']) {
      if (!sd.researched[r] && !sd.researching[r] && sd.aether > RESEARCH[r].cost + 600) { enqueue(sim, lab, r); break; }
    }
  }

  // military production
  const hasLab = hasBuilt(sim, s, 'lab');
  const have = {};
  for (const u of army) have[u.type] = (have[u.type] || 0) + 1;
  for (const y of yards) for (const q of y.queue) have[q.item] = (have[q.item] || 0) + 1;
  for (const y of yards) {
    if (y.queue.length >= 2) continue;
    // each shipyard sticks with what it chose until it can pay for it (or gives up after a while),
    // so dear ships get built as often as cheap ones are chosen
    if (!y.aiPick || sim.time - y.aiPickT > 45) {
      const roll = Math.random();
      let pick = roll < 0.24 ? 'lancer' : roll < 0.46 ? 'warden' : roll < 0.6 ? 'support' : roll < 0.74 ? 'artillery' : roll < 0.88 ? 'basilisk' : 'carrier';
      if (!have.scout && sim.time > 40 && sim.time - (ai.scoutT || -999) > 120) { pick = 'scout'; ai.scoutT = sim.time; } // a scout to look ahead of the fleet, now and then
      if (pick === 'support' && (have.support || 0) >= 1 + army.length / 6) pick = 'warden';
      if (pick === 'artillery' && (have.artillery || 0) >= 3) pick = 'lancer';
      if (pick === 'carrier' && (have.carrier || 0) >= 2) pick = 'basilisk';
      if (TYPES[pick].requires && !hasLab) pick = 'warden';
      y.aiPick = pick; y.aiPickT = sim.time;
    }
    const pick = y.aiPick;
    const reserve = ai.plan < AI_PLAN.length ? 300 : 0;
    if (sd.aether >= TYPES[pick].cost.aether + reserve && sd.crew >= TYPES[pick].cost.crew && !enqueue(sim, y, pick)) { have[pick] = (have[pick] || 0) + 1; y.aiPick = null; }
    if (!y.rally && base) {
      const toward = sim.starts[1 - s];
      const a = Math.atan2(toward.z - base.z, toward.x - base.x);
      y.rally = { x: base.x + Math.cos(a) * 350, z: base.z + Math.sin(a) * 350 };
      ai.gather = y.rally;
    }
  }

  // abilities
  for (const u of army) aiAbility(sim, u);

  // defense: enemies near my stations
  ai.attacking = ai.attacking.filter(id => sim.byId.has(id));
  const stations = mine.filter(e => e.kind === 'station');
  let threat = null;
  for (const e of sim.entities) {
    if (e.dead || e.side === s || !e.def.weapons.length) continue;
    if (!visibleTo(sim, e, s)) continue;
    if (stations.some(st => dist2(st.x, st.z, e.x, e.z) < 800 * 800)) { threat = e; break; }
  }
  const home = army.filter(u => !ai.attacking.includes(u.id));
  if (threat) {
    for (const u of home) if (!u.order || u.order.type !== 'amove') { u.order = { type: 'amove', x: threat.x, z: threat.z }; }
  }

  // attack waves
  const value = home.reduce((a, u) => a + u.def.cost.aether, 0);
  const need = Math.min(7000, sim.diff.wave0 + sim.diff.waveStep * ai.waveN);
  const broke = sd.aether < 400 && !harvesters.some(h => h.cargo > 0 || h.mineState === 'mining');
  const ready = sim.time > sim.diff.firstAttack && (value >= need || (value >= need * 0.6 && sim.time - ai.lastWave > 240) || (broke && sim.time - ai.lastWave > 120));
  if (ready && !threat && home.length >= 3) {
    const tgt = aiTarget(sim, s);
    if (tgt) {
      orderMove(sim, home, tgt.x, tgt.z, true);
      ai.attacking.push(...home.map(u => u.id));
      ai.waveN++; ai.lastWave = sim.time;
      sim.events.push({ e: 'wave', side: s, n: ai.waveN });
    }
  }
  // keep attackers pushing: when idle, pick a new target
  for (const id of ai.attacking) {
    const u = sim.byId.get(id);
    if (u && !u.order) { const tgt = aiTarget(sim, s, u); if (tgt) u.order = { type: 'amove', x: tgt.x, z: tgt.z }; }
  }
}

export function aiAbility(sim, u) {
  if (u.acd > 0) return;
  const ab = abilityOf(sim, u);
  if (ab === 'overcharge' && u.sh < u.maxSh * 0.2 && sim.time - u.lastHit < 2) useAbility(sim, u);
  else if (ab === 'barrage' && u.target) useAbility(sim, u);
  else if (ab === 'ion') {
    let n = 0;
    for (const t of sim.entities) if (!t.dead && t.side !== u.side && t.sh > 100 && dist2(t.x, t.z, u.x, u.z) < 220 * 220) n++;
    if (n >= 3) useAbility(sim, u);
  } else if (ab === 'mend') {
    let need = 0;
    for (const t of sim.entities) if (!t.dead && t.side === u.side && t.built && !((t.mendT || -99) > sim.time - 10) && dist2(t.x, t.z, u.x, u.z) < 240 * 240) need += Math.min(100, t.maxHp - t.hp);
    if (need >= 220) useAbility(sim, u);
  } else if (ab === 'flare') {
    // light up where the fleet is heading, if nobody can see it yet
    const o = u.order;
    if (o && (o.type === 'amove' || o.type === 'move') && dist2(o.x, o.z, u.x, u.z) > 500 * 500 && !sim.sides[u.side].vis[cellOf(o.x, o.z)]) useAbility(sim, u, { x: o.x, z: o.z });
  } else if (ab === 'bombard') {
    const A = ABILITIES.bombard;
    let best = null, bn = 0;
    for (const t of sim.entities) {
      if (t.dead || t.side === u.side || t.def.role === 'wing' || !visibleTo(sim, t, u.side)) continue;
      if (dist2(t.x, t.z, u.x, u.z) > A.range * A.range) continue;
      let n = t.kind === 'station' ? 2 : 0;
      for (const o of sim.entities) if (!o.dead && o.side !== u.side && dist2(o.x, o.z, t.x, t.z) < A.radius * A.radius) n++;
      if (n > bn) { bn = n; best = t; }
    }
    if (best && bn >= 3) useAbility(sim, u, { x: best.x, z: best.z });
  } else if (ab === 'bulwark' || ab === 'prism') {
    let n = 0, miss = 0;
    for (const t of sim.entities) {
      if (t.dead || t.side !== u.side || t.kind !== 'ship' || dist2(t.x, t.z, u.x, u.z) > 280 * 280) continue;
      if (sim.time - t.lastHit < 1.5) n++;
      miss += t.maxSh - t.sh;
    }
    if (ab === 'bulwark' ? n >= 3 : miss >= 600) useAbility(sim, u);
  } else if (ab === 'jam') {
    let n = 0;
    for (const t of sim.entities) if (!t.dead && t.side !== u.side && t.sh > 60 && dist2(t.x, t.z, u.x, u.z) < 300 * 300) n++;
    if (n >= 3) useAbility(sim, u);
  } else if (ab === 'scramble' || ab === 'bloom') {
    const short = wingOf(sim, u).length <= wingSize(sim, u) / 2;
    if (u.target && (short || (ab === 'bloom' && u.hp < u.maxHp * 0.5))) useAbility(sim, u);
  } else if (ab === 'swarm') {
    if (u.target && wingOf(sim, u).length >= 3) useAbility(sim, u);
  } else if (ab === 'jump' && u.target) {
    const t = sim.byId.get(u.target);
    if (t && u.sh < u.maxSh * 0.25 && sim.time - u.lastHit < 1.5) {
      // phase out of the fight to recover shields
      const a = Math.atan2(u.z - t.z, u.x - t.x);
      useAbility(sim, u, { x: u.x + Math.cos(a) * 400, z: u.z + Math.sin(a) * 400 });
    } else if (t && dist(u, t) > 520) {
      const a = Math.atan2(u.z - t.z, u.x - t.x);
      useAbility(sim, u, { x: t.x + Math.cos(a) * 260, z: t.z + Math.sin(a) * 260 });
    }
  }
}

function aiTarget(sim, s, from) {
  // known enemy stations first (seen at least once), else the enemy start
  const ref = from || sim.entities.find(e => e.side === s && e.type === 'starbase') || sim.starts[s];
  let best = null, bd = Infinity;
  for (const e of sim.entities) {
    if (e.dead || e.side === s) continue;
    if (e.kind !== 'station' && !visibleTo(sim, e, s)) continue;
    if (e.kind === 'station' && !e.everSeen[s] && !visibleTo(sim, e, s)) continue;
    const d = dist2(ref.x, ref.z, e.x, e.z) + (e.kind === 'ship' ? 0 : 1e5);
    if (d < bd) { bd = d; best = e; }
  }
  if (best) return best;
  const st = sim.starts[1 - s];
  const sd = sim.sides[s];
  if (!sd.explored[cellOf(st.x, st.z)]) return st;
  // scout: random explored-unknown corner
  return { x: (Math.random() - 0.5) * MAP_W * 0.8, z: (Math.random() - 0.5) * MAP_H * 0.8 };
}

function aiSite(sim, s, btype, base) {
  const r = TYPES[btype].r;
  if (btype === 'refinery') {
    // nearest moon with no friendly dropoff nearby
    const cands = sim.moons.filter(m => m.aether > 1500 && !sim.entities.some(e => !e.dead && e.kind === 'station' && e.def.dropoff && dist2(e.x, e.z, m.x, m.z) < 420 * 420))
      .sort((a, b) => dist2(a.x, a.z, base.x, base.z) - dist2(b.x, b.z, base.x, base.z));
    for (const m of cands.slice(0, 2)) {
      for (let k = 0; k < 16; k++) {
        const a = Math.atan2(base.z - m.z, base.x - m.x) + (k % 2 ? 1 : -1) * Math.floor((k + 1) / 2) * 0.35;
        const d = m.r + r + 60;
        const x = m.x + Math.cos(a) * d, z = m.z + Math.sin(a) * d;
        if (placementOK(sim, btype, x, z)) return { x, z };
      }
    }
    return null;
  }
  const toward = sim.starts[1 - s];
  const fa = Math.atan2(toward.z - base.z, toward.x - base.x);
  for (let ring = 0; ring < 6; ring++) {
    const d = base.def.r + r + 70 + ring * 90 + (btype === 'turret' ? 140 : 0);
    for (let k = 0; k < 12; k++) {
      const spread = btype === 'turret' ? 0.9 : Math.PI;
      const a = fa + (Math.random() - 0.5) * 2 * spread;
      const x = base.x + Math.cos(a) * d, z = base.z + Math.sin(a) * d;
      if (placementOK(sim, btype, x, z)) return { x, z };
    }
  }
  return null;
}
