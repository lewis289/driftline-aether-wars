// Drives the HUD and input code (js/ui.js) in Node with a tiny stand-in page and camera, to check that
// touch gestures and the mouse both select ships and give orders, and that nothing throws.
// No WebGL here: the camera is a flat stand-in that maps 2 map units to each screen pixel.
import { createSim, step } from '../js/sim.js';

// ---------- a very small fake DOM ----------
const anyFn = () => {};
function any() {
  return new Proxy(anyFn, {
    get(_, k) {
      if (k === Symbol.toPrimitive) return () => 0;
      if (k === 'width' || k === 'height') return 100;
      if (k === 'data') return new Uint8ClampedArray(400 * 400 * 4);
      return any();
    },
    set() { return true; },
    apply() { return any(); }
  });
}
const VOID = new Set(['img', 'br', 'input', 'canvas']);
class El {
  constructor(tag = 'div', id = '') {
    this.tagName = tag.toUpperCase(); this.id = id; this.children = []; this.style = {}; this.dataset = {}; this.attrs = {};
    this.listeners = {}; this.hidden = false; this._text = ''; this.parentNode = null; this.width = 480; this.height = 350;
    const set = new Set();
    this.classList = { add: c => set.add(c), remove: c => set.delete(c), contains: c => set.has(c), toggle: (c, v) => { const on = v === undefined ? !set.has(c) : v; if (on) set.add(c); else set.delete(c); return on; } };
  }
  set className(v) { this._cls = v; } get className() { return this._cls || ''; }
  get textContent() { return this._text; } set textContent(v) { this._text = String(v); this.children = []; }
  get firstChild() { return this.children[0] || null; } get lastChild() { return this.children[this.children.length - 1] || null; }
  get firstElementChild() { return this.children[0] || null; }
  set innerHTML(html) {
    this.children = []; this._html = html;
    // make an element for each top-level tag so code that reads .children works
    let depth = 0;
    for (const m of String(html).matchAll(/<(\/?)([a-zA-Z0-9]+)[^>]*?(\/?)>/g)) {
      const [, close, tag] = m;
      if (close) { depth--; continue; }
      if (depth === 0) this.appendChild(new El(tag));
      if (!VOID.has(tag.toLowerCase())) depth++;
    }
  }
  get innerHTML() { return this._html || ''; }
  appendChild(c) { c.parentNode = this; this.children.push(c); return c; }
  remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(x => x !== this); }
  replaceWith() {}
  cloneNode() { return new El(this.tagName, this.id); }
  setAttribute(k, v) { this.attrs[k] = String(v); } getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  set src(v) { this.attrs.src = v; } get src() { return this.attrs.src; }
  addEventListener(t, fn, opt) {
    (this.listeners[t] ||= []).push(fn);
    if (opt && opt.signal) opt.signal.addEventListener('abort', () => { this.listeners[t] = this.listeners[t].filter(f => f !== fn); });
  }
  removeEventListener() {}
  fire(t, ev = {}) { const e = { preventDefault() {}, stopPropagation() {}, target: this, ...ev }; for (const fn of this.listeners[t] || []) fn(e); if (this['on' + t]) this['on' + t](e); return e; }
  querySelector() { return new El(); } querySelectorAll() { return []; } closest() { return null; }
  getBoundingClientRect() { return { left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600 }; }
  get clientWidth() { return 800; } get clientHeight() { return 600; } get offsetHeight() { return 40; }
  getContext() { return any(); } toDataURL() { return 'data:image/png;base64,'; }
  focus() {}
}
const els = new Map();
const byId = id => { if (!els.has(id)) els.set(id, new El('div', id)); return els.get(id); };
const html = new El('html');
let now = 1000;
globalThis.performance = { now: () => now };
globalThis.document = { getElementById: byId, createElement: t => new El(t), documentElement: html, querySelector: () => null, hasFocus: () => true, addEventListener: (t, f) => byId('__doc').addEventListener(t, f) };
globalThis.window = { addEventListener: (t, f, o) => byId('__win').addEventListener(t, f, o), removeEventListener() {} };
globalThis.innerWidth = 800; globalThis.innerHeight = 600; globalThis.devicePixelRatio = 1;
const win = byId('__win');

const { createUI } = await import('../js/ui.js');

// ---------- a flat camera stand-in ----------
const K = 2;
function makeView(sim) {
  const cam = { x: sim.starts[0].x, z: sim.starts[0].z, h: 1150, yaw: 0 };
  return {
    cam, selection: new Set(),
    screenToGround: (sx, sy) => ({ x: cam.x + (sx - 400) * K, z: cam.z + (sy - 300) * K }),
    worldToScreen: (x, y, z) => ({ x: (x - cam.x) / K + 400, y: (z - cam.z) / K + 300, behind: false }),
    groundCorners: () => [{ x: cam.x, z: cam.z }, { x: cam.x, z: cam.z }, { x: cam.x, z: cam.z }, { x: cam.x, z: cam.z }],
    marker() {}, setGhost() {}
  };
}

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } };

const sim = createSim({ playerFaction: 'solari', aiFaction: 'vashkar', tutorial: true });
const view = makeView(sim);
const ctx = { sim, view, me: 0, audio: { play() {} }, togglePause() {} };
const ui = createUI(ctx);
const canvas = byId('gl');
const scr = e => view.worldToScreen(e.x, 0, e.z);
const mine = t => sim.entities.filter(e => e.side === 0 && e.type === t);
const selIds = () => [...view.selection];
const tick = (n = 1) => { for (let i = 0; i < n; i++) { now += 33; step(sim, 1 / 30); sim.events.length = 0; ui.frame(1 / 30); } };
// touch helpers
const touch = (type, list) => canvas.fire(type, { changedTouches: list.map(([id, x, y]) => ({ identifier: id, clientX: x, clientY: y })) });
const tap = (x, y) => { touch('touchstart', [[1, x, y]]); now += 60; touch('touchend', [[1, x, y]]); now += 400; };

tick(2);
ok(selIds().length === 1 && sim.byId.get(selIds()[0]).type === 'constructor', 'starts with the construction ship selected');

// --- touch: tap a frigate selects it; tap open space moves it
const [l1, l2] = mine('lancer');
let p = scr(l1);
tap(p.x, p.y);
ok(selIds().length === 1 && selIds()[0] === l1.id, 'tap selects a frigate');
ok(html.classList.contains('touch'), 'a touch switches on touch mode');
// a spot clear of ships, stations and moons
const clear = (from) => { for (let k = 0; k < 60; k++) { const a = k * 0.9, d = 180 + k * 12, w = { x: from.x + Math.cos(a) * d, z: from.z + Math.sin(a) * d };
  if (sim.entities.every(e => Math.hypot(e.x - w.x, e.z - w.z) > e.def.r * 2 + 80) && sim.moons.every(m => Math.hypot(m.x - w.x, m.z - w.z) > m.r + 80)) return w; } };
const spot = scr(clear(l1));
tap(spot.x, spot.y);
ok(l1.order && l1.order.type === 'move', 'tap on open space moves the selected frigate');

// --- double tap selects every frigate on screen
p = scr(l2); tap(p.x, p.y); now -= 300; touch('touchstart', [[1, p.x, p.y]]); now += 50; touch('touchend', [[1, p.x, p.y]]); now += 500;
ok(selIds().filter(id => sim.byId.get(id).type === 'lancer').length === 2, 'double tap selects both frigates');

// --- press and hold on open space clears the selection without ordering anyone
const ord = JSON.stringify(l2.order);
touch('touchstart', [[1, 40, 40]]); now += 600; ui.frame(0.016); touch('touchend', [[1, 40, 40]]);
ok(selIds().length === 0, 'press and hold on open space clears the selection');
ok(JSON.stringify(l2.order) === ord, 'press and hold gives no order');

// --- box mode via the toolbar button, then a drag selects both frigates
byId('tbBox').fire('click');
ok(byId('tbBox').classList.contains('on'), 'box button turns on');
const a = scr(l1), b = scr(l2);
const x0 = Math.min(a.x, b.x) - 30, y0 = Math.min(a.y, b.y) - 30, x1 = Math.max(a.x, b.x) + 30, y1 = Math.max(a.y, b.y) + 30;
touch('touchstart', [[1, x0, y0]]); touch('touchmove', [[1, (x0 + x1) / 2, (y0 + y1) / 2]]); touch('touchmove', [[1, x1, y1]]); touch('touchend', [[1, x1, y1]]);
ok(selIds().filter(id => sim.byId.get(id).type === 'lancer').length === 2, 'box drag selects both frigates');
ok(!byId('tbBox').classList.contains('on'), 'box mode switches itself off after one box');

// --- one-finger drag pans the camera with the finger
const cx = view.cam.x, cz = view.cam.z;
touch('touchstart', [[1, 300, 300]]); touch('touchmove', [[1, 320, 300]]); touch('touchmove', [[1, 400, 350]]); touch('touchend', [[1, 400, 350]]);
ok(Math.abs(view.cam.x - (cx - 100 * K)) < 1e-6 && Math.abs(view.cam.z - (cz - 50 * K)) < 1e-6, `drag pans: ${view.cam.x - cx}, ${view.cam.z - cz}`);
ok(selIds().length === 2, 'a pan does not change the selection');

// --- pinch zooms, twist turns the view
const h0 = view.cam.h;
touch('touchstart', [[1, 300, 300]]); touch('touchstart', [[2, 400, 300]]);
touch('touchmove', [[2, 500, 300]]);
ok(view.cam.h < h0 * 0.6, 'pinching apart zooms in');
touch('touchmove', [[1, 400 - Math.cos(0.6) * 100, 300 - Math.sin(0.6) * 100], [2, 400 + Math.cos(0.6) * 100, 300 + Math.sin(0.6) * 100]]);
ok(view.cam.yaw > 0.3, 'twisting turns the view: yaw ' + view.cam.yaw.toFixed(2));
touch('touchend', [[1, 0, 0], [2, 0, 0]]);
ui.frame(0.15); tick(5);
ok(!byId('tbNorth').hidden, 'north button shows once the view is turned');
byId('tbNorth').fire('click'); tick(60);
ok(view.cam.yaw === 0 && byId('tbNorth').hidden, 'north button turns the view back');
view.cam.h = 1150;

// --- tap an enemy with warships selected attacks it (reveal the training outpost first)
const turret = sim.entities.find(e => e.side === 1 && e.type === 'turret');
(sim.reveals || (sim.reveals = [])).push({ side: 0, x: turret.x, z: turret.z, r: 400 }); tick(30);
view.cam.x = turret.x; view.cam.z = turret.z + 200;
p = scr(turret); tap(p.x, p.y);
ok(l1.order && l1.order.type === 'attack' && l1.order.target === turret.id || l1.target === turret.id || (l1.order && l1.order.id === turret.id), 'tap on an enemy attacks it: ' + JSON.stringify(l1.order));
view.cam.x = sim.starts[0].x; view.cam.z = sim.starts[0].z;

// --- a miner: tap it, then tap a different moon to send it there; a moon tapped with only frigates selected is just inspected
const h = mine('harvester')[0];
p = scr(h); tap(p.x, p.y);
const otherMoon = sim.moons.filter(m => m.id !== (h.order && h.order.moon)).sort((a, b) => Math.hypot(a.x - h.x, a.z - h.z) - Math.hypot(b.x - h.x, b.z - h.z))[0];
p = scr(otherMoon); tap(p.x, p.y);
ok(h.order && h.order.type === 'mine' && h.order.moon === otherMoon.id, 'tap a moon with a miner selected mines it');
byId('tbArmy').fire('click'); p = scr(otherMoon); tap(p.x, p.y);
ok(selIds().length === 1 && selIds()[0] === otherMoon.id, 'tap a moon with warships selected shows the moon');

// --- command buttons: select the construction ship, press the shipyard button, tap to place
const con = mine('constructor')[0];
p = scr(con); tap(p.x, p.y); tick(6);
const cmd = byId('cmd');
const yardBtn = cmd.children.find(c => c.dataset.id === 'b_shipyard');
ok(!!yardBtn, 'shipyard button exists');
ok(yardBtn && yardBtn.children[2].textContent.length > 0, 'button label filled in place');
yardBtn.fire('click'); tick(6);
ok(!byId('tbCancel').hidden, 'cancel button shows while placing');
// find a free spot near base and tap it
let placed = false;
for (let k = 0; k < 40 && !placed; k++) {
  const ang = k * 0.7, d = 260 + k * 10;
  const w = { x: sim.starts[0].x + Math.cos(ang) * d, z: sim.starts[0].z + Math.sin(ang) * d };
  const s = scr(w); tap(s.x, s.y); tick(1);
  placed = con.order && con.order.type === 'build';
}
ok(placed, 'tap places the shipyard');
tick(6);
ok(byId('tbCancel').hidden, 'placing ends the build mode');
// buttons kept when only their state changes, rebuilt when the set changes
const before = cmd.children[0]; tick(10);
ok(cmd.children[0] === before, 'command buttons are updated in place, not rebuilt every redraw');

// --- the mouse still works: click selects, right-click moves
html.classList.remove('touch');
p = scr(l2);
canvas.fire('mousedown', { button: 0, clientX: p.x, clientY: p.y }); win.fire('mouseup', { button: 0, clientX: p.x, clientY: p.y });
ok(selIds().length === 1 && selIds()[0] === l2.id, 'left click selects');
canvas.fire('mousedown', { button: 2, clientX: p.x - 150, clientY: p.y + 40 });
ok(l2.order && l2.order.type === 'move', 'right click moves');
// mouse box select
const m0 = scr(l1), m1 = scr(l2);
canvas.fire('mousedown', { button: 0, clientX: Math.min(m0.x, m1.x) - 40, clientY: Math.min(m0.y, m1.y) - 40 });
win.fire('mousemove', { clientX: Math.max(m0.x, m1.x) + 40, clientY: Math.max(m0.y, m1.y) + 40 });
win.fire('mouseup', { button: 0, clientX: Math.max(m0.x, m1.x) + 40, clientY: Math.max(m0.y, m1.y) + 40 });
ok(selIds().filter(id => sim.byId.get(id).type === 'lancer').length === 2, 'mouse box select');
// keyboard arrows scroll, and the toolbar Army button selects all warships
const kx = view.cam.x; win.fire('keydown', { key: 'ArrowRight' }); ui.frame(0.5); win.fire('keyup', { key: 'ArrowRight' });
ok(view.cam.x > kx, 'arrow key scrolls');
byId('tbArmy').fire('click');
ok(selIds().length >= 2 && selIds().every(id => sim.byId.get(id).def.weapons.length), 'Army selects warships');

tick(30);
ui.destroy();
console.log(fails ? fails + ' UI checks failed' : 'UI smoke OK');
process.exit(fails ? 1 : 0);
