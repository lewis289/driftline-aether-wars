// Training run: an interactive, step-by-step tutorial.
// The step logic only reads the simulation, the camera and the selection, so it also runs in Node for tests.
import { FACTIONS, ABILITIES, hasBuilt, cellOf, TUTORIAL_OUTPOST } from './sim.js';

// opts.touch switches the wording to taps, drags and pinches for phones and tablets
export function tutorialSteps(sim, me = 0, opts = {}) {
  const touch = !!opts.touch;
  const F = FACTIONS[sim.sides[me].faction], N = F.names;
  const EF = FACTIONS[sim.sides[1 - me].faction], EN = EF.names;
  const ab = ABILITIES[F.lancerAbility];
  const mine = () => sim.entities.filter(e => e.side === me && !e.dead);
  const ofType = (t) => mine().filter(e => e.type === t);
  const enemy = (t) => sim.entities.find(e => e.side !== me && !e.dead && e.type === t);
  const selected = (t) => [...t.view.selection].map(id => sim.byId.get(id)).filter(Boolean);
  const at = (list, r) => list.map(e => ({ x: e.x, z: e.z, r: r || e.def.r * 1.8 }));
  const abilityHow = touch
    ? (ab.target === 'point' ? `tap the ${ab.name} button, then tap where to jump` : `tap the ${ab.name} button`)
    : (ab.target === 'point' ? `press Q, then click where to jump` : `press Q`);

  return [
    {
      id: 'welcome', info: true, title: 'Welcome, Commander',
      text: `This short training run teaches you to move the camera, command ships, mine aether, build a ${N.shipyard} and win a fight. It takes about five minutes, and you can skip any step.`,
      point: () => at(ofType('starbase'), 140)
    },
    {
      id: 'camera', title: 'Look around',
      text: touch
        ? 'Drag one finger across the map to scroll, and pinch with two fingers to zoom. Twist two fingers to turn the view. You can also tap or drag on the minimap.'
        : 'Scroll the map with the arrow keys, or push the mouse against the edge of the screen. Zoom with the mouse wheel. You can also click or drag on the minimap in the corner.',
      enter: (t) => { t.cam0 = { x: t.view.cam.x, z: t.view.cam.z, h: t.view.cam.h }; },
      done: (t) => {
        const c = t.view.cam, moved = Math.hypot(c.x - t.cam0.x, c.z - t.cam0.z) > 350, zoomed = Math.abs(c.h - t.cam0.h) > 140;
        if (moved) t.moved = true; if (zoomed) t.zoomed = true;
        return t.moved && t.zoomed;
      },
      progress: (t) => (t.moved ? 1 : 0) + (t.zoomed ? 1 : 0), progressMax: 2,
      dom: '#mini'
    },
    {
      id: 'select', title: 'Select a ship',
      text: `${touch ? 'Tap' : 'Left-click'} one of your ${N.lancer} frigates to select it. A green ring shows what you have selected, and its details appear at the bottom of the screen.`,
      done: (t) => selected(t).some(e => e.side === me && e.type === 'lancer'),
      point: () => at(ofType('lancer'))
    },
    {
      id: 'box', title: 'Select a group',
      text: touch
        ? 'Now select both frigates together: tap the Box button on the right, then drag a box around them. Double-tapping a frigate also selects every frigate on screen.'
        : 'Now hold the left mouse button and drag a box around both frigates to select them together.',
      done: (t) => selected(t).filter(e => e.side === me && e.type === 'lancer').length >= 2,
      point: () => at(ofType('lancer')),
      dom: touch ? '#tbBox' : undefined
    },
    {
      id: 'move', title: 'Give an order',
      text: touch
        ? 'With the frigates selected, tap open space to fly there. Tapping is how you give every order: tap an enemy to attack, a moon to send miners, or open space to move. Press and hold to look at something without giving an order.'
        : 'With the frigates selected, right-click open space to fly there. Right-click is how you give every order: move, attack, mine or set a rally point.',
      enter: (t) => { t.pos0 = new Map(ofType('lancer').map(e => [e.id, { x: e.x, z: e.z }])); },
      done: (t) => ofType('lancer').some(e => { const p = t.pos0.get(e.id); return (e.order && e.order.type !== 'attack') || (p && Math.hypot(e.x - p.x, e.z - p.z) > 120); })
    },
    {
      id: 'moon', title: 'Aether moons',
      text: `Everything is paid for with aether, mined from the glowing crystal moons. ${touch ? 'Tap' : 'Left-click'} a moon to see how much aether it holds.`,
      done: (t) => [...t.view.selection].some(id => { const m = sim.byId.get(id); return m && m.kind === 'moon'; }),
      point: () => sim.moons.filter(m => sim.sides[me].explored[cellOf(m.x, m.z)]).sort((a, b) => dist(a, home()) - dist(b, home())).slice(0, 3).map(m => ({ x: m.x, z: m.z, r: m.r * 1.6 }))
    },
    {
      id: 'mine', title: 'Put miners to work',
      text: `Your ${N.harvester} mining ships work on their own. Select one, then ${touch ? 'tap' : 'right-click'} a different moon to send it there.`,
      enter: (t) => { t.moon0 = new Map(ofType('harvester').map(e => [e.id, e.order && e.order.moon])); },
      done: (t) => ofType('harvester').some(e => e.order && e.order.type === 'mine' && t.moon0.has(e.id) && e.order.moon !== t.moon0.get(e.id)),
      point: () => at(ofType('harvester'))
    },
    {
      id: 'deliver', title: 'Bring it home',
      text: `Full mining ships fly back to your ${N.starbase} and unload. Watch the aether counter at the top left rise with each delivery.`,
      enter: (t) => { t.mined0 = sim.sides[me].stats.mined; },
      done: (t) => sim.sides[me].stats.mined > t.mined0,
      dom: '#ae'
    },
    {
      id: 'build', title: `Build a ${N.shipyard}`,
      text: touch
        ? `Tap your ${N.constructor} construction ship, tap the ${N.shipyard} button at the bottom, then tap open space near your base to place it.`
        : `Select your ${N.constructor} construction ship, press Y (or click the ${N.shipyard} button), then left-click open space near your base to place it.`,
      done: () => sim.entities.some(e => e.side === me && e.type === 'shipyard') || ofType('constructor').some(c => c.order && c.order.type === 'build' && c.order.btype === 'shipyard'),
      point: (t) => selected(t).some(e => e.type === 'constructor') ? [] : at(ofType('constructor')),
      dom: '#cmd [data-id="b_shipyard"]'
    },
    {
      id: 'wait', title: 'Construction under way',
      text: `Your ${N.constructor} builds on site. Construction is faster in training, so this only takes a few seconds. Bigger stations, like a second ${N.starbase}, take longer.`,
      done: () => hasBuilt(sim, me, 'shipyard'),
      point: () => at(ofType('shipyard'), 120)
    },
    {
      id: 'produce', title: 'Build warships',
      text: touch
        ? `Tap the ${N.shipyard} and build two ${N.warden} destroyers: tap the ${N.warden} button twice. Warships cost aether and crew. Press and hold any button to see what it does and costs.`
        : `Select the ${N.shipyard} and build two ${N.warden} destroyers: click the ${N.warden} button twice, or press D twice. Warships cost aether and crew.`,
      done: () => ofType('warden').length >= 2,
      progress: () => ofType('warden').length, progressMax: 2,
      point: (t) => selected(t).some(e => e.type === 'shipyard') ? [] : at(ofType('shipyard'), 120),
      dom: '#cmd [data-id="p_warden"]'
    },
    {
      id: 'ability', title: ab.name,
      text: `Every frigate has a special ability. Your ${N.lancer}s have ${ab.name}: ${ab.desc} Select a ${N.lancer} and ${abilityHow}.`,
      done: () => ofType('lancer').some(e => e.acd > 0),
      point: (t) => selected(t).some(e => e.type === 'lancer') ? [] : at(ofType('lancer')),
      dom: '#cmd [data-id^="ab_"]'
    },
    {
      id: 'fleet', info: true, title: 'The rest of your fleet',
      text: `Your ${N.shipyard} builds more than frigates and destroyers. ${N.scout} scouts are fast and see far, and their ${ABILITIES.flare.name} lights up a distant spot. ${N.support} support ships boost the ships around them. ${F.support} Once you have a ${N.lab}, you can add ${N.artillery} siege ships that shell targets from long range, ${N.basilisk} battlecruisers, and ${N.carrier} carriers that launch their own fighters. ${touch ? 'Press and hold' : 'Point at'} any ${N.shipyard} button to read what it does.`,
      point: (t) => at(ofType('shipyard'), 120)
    },
    {
      id: 'shields', info: true, title: 'Shields and the Ion Veil',
      text: 'Ships and stations have shields (the blue bar) that soak up damage first and recharge after five seconds out of combat. Inside the purple Ion Veil at the centre of the map, shields stop working. Asteroid fields slow ships down, and dust clouds cut how far ships can see.',
      point: () => [{ x: 0, z: 0, r: 420 }]
    },
    {
      id: 'attack', title: 'Attack the outpost',
      text: touch
        ? `Scouts found an enemy outpost to the north. Tap the Army button on the right to select all your warships, then tap the enemy ${EN.turret} to attack. The Attack move button followed by a tap on the map makes ships fight anything they meet on the way.`
        : `Scouts found an enemy outpost to the north. Select your warships (drag a box, or double-click a ship to select every ship of that type on screen), then right-click the enemy ${EN.turret} to attack. Pressing A and clicking a spot attack-moves: ships fight anything they meet on the way.`,
      enter: () => { (sim.reveals || (sim.reveals = [])).push({ side: me, x: (TUTORIAL_OUTPOST.turret.x + TUTORIAL_OUTPOST.refinery.x) / 2, z: (TUTORIAL_OUTPOST.turret.z + TUTORIAL_OUTPOST.refinery.z) / 2, r: 380 }); },
      done: () => !enemy('turret'),
      point: () => { const e = enemy('turret'); return e ? at([e], 90) : []; },
      look: () => TUTORIAL_OUTPOST.turret,
      dom: touch ? '#tbArmy' : undefined
    },
    {
      id: 'win', title: 'Finish the job',
      text: `To win a skirmish, destroy every enemy station and construction ship. Destroy the ${EN.refinery} to win this one.`,
      done: () => sim.over && sim.winner === me,
      point: () => { const e = enemy('refinery'); return e ? at([e], 110) : []; }
    }
  ];

  function home() { return ofType('starbase')[0] || sim.starts[me]; }
  function dist(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }
}

// Runs the steps: call update() every frame; it advances when a step is done.
export function createTutorial(ctx) {
  const { sim, me = 0 } = ctx;
  const steps = tutorialSteps(sim, me, { touch: ctx.touch });
  const t = { sim, view: ctx.view, me, index: -1, steps, finished: false, listeners: [] };
  function enter(i) {
    t.index = i;
    t.moved = t.zoomed = false;
    const s = steps[i];
    if (!s) { t.finished = true; emit(); return; }
    if (s.enter) s.enter(t);
    t.stepTime = 0;
    emit();
  }
  function emit() { for (const fn of t.listeners) fn(t); }
  t.step = () => steps[t.index];
  t.next = () => { if (!t.finished) enter(t.index + 1); };
  t.onChange = (fn) => t.listeners.push(fn);
  t.update = (dt) => {
    if (t.finished) return;
    const s = steps[t.index];
    t.stepTime += dt;
    if (!s.info && s.done && s.done(t) && t.stepTime > 0.4) enter(t.index + 1);
  };
  t.progress = () => { const s = steps[t.index]; return s && s.progress ? Math.min(s.progressMax, s.progress(t)) / s.progressMax : null; };
  t.targets = () => { const s = steps[t.index]; return s && s.point ? s.point(t) : []; };
  enter(0);
  return t;
}
