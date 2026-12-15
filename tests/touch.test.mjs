// Checks the touch gestures, the camera turn maths, the touch wording of the training run,
// and that every element the scripts look up exists in index.html.
import { readFileSync } from 'node:fs';
import { createGestures, groundAxes, LONG_MS, TOUCH_HELP } from '../js/touch.js';
import { createSim } from '../js/sim.js';
import { tutorialSteps } from '../js/tutorial.js';
import * as THREE from '../vendor/three.module.min.js';

let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } };
const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

function rig(opts) {
  const log = [];
  const rec = name => (...a) => log.push([name, ...a]);
  const g = createGestures({ tap: rec('tap'), longPress: rec('long'), pan: rec('pan'), pinch: rec('pinch'), boxStart: rec('boxStart'), boxMove: rec('boxMove'), boxEnd: rec('boxEnd'), boxCancel: rec('boxCancel') }, opts);
  return { g, log, names: () => log.map(l => l[0]) };
}

// a quick tap is a tap, two quick taps are a double tap
{
  const { g, log } = rig();
  g.start(1, 100, 100, 0); g.move(1, 103, 101, 50); g.end(1, 90);
  ok(log.length === 1 && log[0][0] === 'tap' && log[0][3] === false, 'single tap');
  g.start(2, 104, 102, 250); g.end(2, 300);
  ok(log.length === 2 && log[1][0] === 'tap' && log[1][3] === true, 'double tap');
  g.start(3, 104, 102, 1500); g.end(3, 1550);
  ok(log[2][3] === false, 'a slow second tap is not a double tap');
}
// press and hold fires once, and is not also a tap
{
  const { g, names } = rig();
  g.start(1, 50, 50, 0); g.poll(LONG_MS - 10); g.poll(LONG_MS + 5); g.poll(LONG_MS + 100); g.end(1, LONG_MS + 200);
  ok(names().join() === 'long', 'long press only: ' + names().join());
}
// dragging pans, follows the finger and is not a tap; the first pan starts from where the finger went down
{
  const { g, log, names } = rig();
  g.start(1, 100, 100, 0); g.move(1, 105, 100, 10); g.move(1, 130, 110, 20); g.move(1, 160, 120, 30); g.end(1, 40);
  ok(!names().includes('tap'), 'drag is not a tap');
  const pans = log.filter(l => l[0] === 'pan');
  ok(pans.length === 2 && pans[0][1] === 100 && pans[0][2] === 100 && pans[1][3] === 160, 'pan deltas ' + JSON.stringify(pans));
  g.start(1, 0, 0, 100); g.poll(100 + LONG_MS * 3); ok(names().includes('long'), 'still finger becomes a hold');
}
// pinch: fingers apart zoom in (scale < 1), a small twist does not rotate, a bigger one does, clockwise positive
{
  const { g, log } = rig();
  g.start(1, 100, 200, 0); g.start(2, 200, 200, 0);
  g.move(2, 300, 200, 10); // twice as far apart
  const p1 = log.find(l => l[0] === 'pinch')[1];
  ok(near(p1.scale, 100 / 200) && p1.rotate === 0, 'pinch apart zooms in ' + JSON.stringify(p1));
  // twist by 5 degrees: below the threshold
  const cx = 200, cy = 200;
  g.move(1, cx - Math.cos(0.09) * 100, cy - Math.sin(0.09) * 100, 20); g.move(2, cx + Math.cos(0.09) * 100, cy + Math.sin(0.09) * 100, 20);
  const small = log.filter(l => l[0] === 'pinch').slice(1).reduce((a, l) => a + l[1].rotate, 0);
  ok(small === 0, 'small twist ignored');
  g.move(1, cx - Math.cos(0.5) * 100, cy - Math.sin(0.5) * 100, 30); g.move(2, cx + Math.cos(0.5) * 100, cy + Math.sin(0.5) * 100, 30);
  const total = log.filter(l => l[0] === 'pinch').reduce((a, l) => a + l[1].rotate, 0);
  ok(total > 0.3 && total < 0.5, 'clockwise twist rotates positive, minus the dead zone: ' + total.toFixed(3));
  // lifting one finger keeps panning with the other and never taps
  g.end(1, 40); g.move(2, cx + 200, cy + 100, 50); g.end(2, 60);
  ok(!log.some(l => l[0] === 'tap'), 'pinch never taps');
  ok(log[log.length - 1][0] === 'pan', 'the remaining finger pans');
}
// box mode: a one-finger drag draws a box; a second finger cancels it
{
  let box = true;
  const { g, log, names } = rig({ boxMode: () => box });
  g.start(1, 10, 10, 0); g.move(1, 60, 80, 10); g.end(1, 20);
  const end = log.find(l => l[0] === 'boxEnd');
  ok(end && end[1] === 10 && end[4] === 80 && end[5] === true && !names().includes('pan'), 'box drag ' + names().join());
  g.start(1, 10, 10, 100); g.start(2, 90, 90, 100);
  ok(names().includes('boxCancel'), 'second finger cancels the box');
  box = false;
}

// camera turn: the axes used for keys and edge scrolling match what the three.js camera shows on screen
{
  const camera = new THREE.PerspectiveCamera(42, 16 / 9, 10, 40000);
  const ray = new THREE.Raycaster(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();
  const W = 1600, H = 900;
  const place = (yaw, h = 1150) => {
    // same placement as render.js updateCamera
    const back = 0.82 - 0.24 * ((h - 420) / (2800 - 420));
    camera.position.set(Math.sin(yaw) * h * back, h, Math.cos(yaw) * h * back);
    camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
  };
  const toGround = (sx, sy) => { ray.setFromCamera(new THREE.Vector2((sx / W) * 2 - 1, -(sy / H) * 2 + 1), camera); return ray.ray.intersectPlane(ground, hit) ? { x: hit.x, z: hit.z } : null; };
  const toScreen = (x, z) => { const v = new THREE.Vector3(x, 0, z).project(camera); return { x: (v.x * 0.5 + 0.5) * W, y: (-v.y * 0.5 + 0.5) * H }; };
  for (const yaw of [0, 0.7, 2.1, -1.3]) {
    place(yaw);
    const c = toGround(W / 2, H / 2), r = toGround(W / 2 + 50, H / 2), u = toGround(W / 2, H / 2 - 50);
    const norm = (a, b) => { const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz); return { x: dx / l, z: dz / l }; };
    const R = norm(c, r), U = norm(c, u), ax = groundAxes(yaw);
    ok(near(R.x, ax.right.x, 1e-3) && near(R.z, ax.right.z, 1e-3), `right axis at yaw ${yaw}`);
    ok(near(U.x, ax.up.x, 1e-3) && near(U.z, ax.up.z, 1e-3), `up axis at yaw ${yaw}`);
  }
  // a clockwise finger twist adds to yaw, so the map must turn clockwise on screen as yaw grows
  place(0); const a0 = toScreen(300, 0); place(0.3); const a1 = toScreen(300, 0);
  const ang = p => Math.atan2(p.y - H / 2, p.x - W / 2);
  ok(ang(a1) > ang(a0), 'growing yaw turns the map clockwise on screen');
}

// training run wording on touch screens: same steps, no mouse or keyboard words
{
  const sim = createSim({ playerFaction: 'solari', aiFaction: 'vashkar', tutorial: true });
  const desk = tutorialSteps(sim, 0), touch = tutorialSteps(sim, 0, { touch: true });
  ok(desk.map(s => s.id).join() === touch.map(s => s.id).join(), 'same steps on touch');
  const banned = /click|mouse|arrow keys|press [A-Z]\b|press Q|right-click|wheel/i;
  for (const s of touch) ok(!banned.test(s.text), `touch step "${s.id}" mentions mouse or keys: ${s.text}`);
  for (const id of ['camera', 'select', 'box', 'move', 'moon', 'mine', 'build', 'produce', 'ability', 'attack']) ok(/tap|drag|pinch/i.test(touch.find(s => s.id === id).text), `touch step "${id}" says what to tap or drag`);
  for (const [k, v] of TOUCH_HELP) ok(k && v && !/click/i.test(k + v), 'touch help line ' + k);
}

// every element the scripts look up by id exists in the page
{
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]));
  for (const f of ['main.js', 'ui.js']) {
    const src = readFileSync(new URL('../js/' + f, import.meta.url), 'utf8');
    for (const m of src.matchAll(/\$\('([A-Za-z][\w-]*)'\)/g)) ok(ids.has(m[1]), `${f} looks up #${m[1]}, which is missing from index.html`);
  }
  ok(/viewport-fit=cover/.test(html) && /user-scalable=no/.test(html), 'viewport meta set for phones');
  ok(/#game\{[^}]*touch-action:none/.test(html), 'the game area blocks browser pan and zoom');
  ok(/safe-area-inset-bottom/.test(html), 'safe-area insets used');
}

console.log(fails ? fails + ' touch checks failed' : 'touch OK');
process.exit(fails ? 1 : 0);
