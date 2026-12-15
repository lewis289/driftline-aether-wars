// Touch gestures for the 3D view, kept free of the DOM so they can be tested in Node.
// One finger: tap, double tap, press and hold, drag to pan (or drag a box in box mode).
// Two fingers: pinch to zoom, twist to rotate, drag to pan.
// Coordinates are client pixels and times are milliseconds.
export const TAP_SLOP = 10;      // a finger that moves less than this is still a tap
export const LONG_MS = 480;      // press and hold
export const DOUBLE_MS = 360;    // two taps within this are a double tap
export const TWIST_START = 0.14; // radians of twist before rotation kicks in, so pinches don't wobble the view

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const ang = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

// h: { tap(x, y, double), longPress(x, y), pan(x0, y0, x1, y1), pinch({ scale, rotate, x0, y0, x1, y1 }),
//      boxStart(x, y), boxMove(x, y, moved), boxEnd(x0, y0, x1, y1, moved), boxCancel() }
// opts.boxMode(): true when a one-finger drag should draw a selection box instead of panning
export function createGestures(h, opts = {}) {
  const pts = new Map();
  let g = null;
  let lastTap = { t: -1e9, x: 0, y: 0 };
  const call = (name, ...a) => { if (h[name]) h[name](...a); };
  const one = (id, x, y, now, extra = {}) => ({ kind: 'one', id, x0: x, y0: y, x, y, t0: now, moved: false, box: false, long: false, ...extra });

  function start(id, x, y, now) {
    pts.set(id, { x, y });
    if (pts.size === 1) {
      g = one(id, x, y, now, { box: !!(opts.boxMode && opts.boxMode()) });
      if (g.box) call('boxStart', x, y);
    } else if (pts.size === 2) {
      if (g && g.kind === 'one' && g.box) call('boxCancel');
      const [a, b] = [...pts.values()];
      g = { kind: 'two', d: dist(a, b), a: ang(a, b), m: mid(a, b), twist: 0, rot: false };
    }
    // a third finger is ignored
  }

  function move(id, x, y) {
    const p = pts.get(id); if (!p) return;
    const px = p.x, py = p.y;
    p.x = x; p.y = y;
    if (!g) return;
    if (g.kind === 'one') {
      if (g.id !== id) return;
      g.x = x; g.y = y;
      let fromX = px, fromY = py;
      if (!g.moved && Math.hypot(x - g.x0, y - g.y0) > TAP_SLOP) { g.moved = true; fromX = g.x0; fromY = g.y0; }
      if (g.long) return;
      if (g.box) { call('boxMove', x, y, g.moved); return; }
      if (g.moved) call('pan', fromX, fromY, x, y);
      return;
    }
    if (pts.size < 2) return;
    const [a, b] = [...pts.values()];
    const d = dist(a, b), an = ang(a, b), m = mid(a, b);
    const dA = wrap(an - g.a);
    g.twist += dA;
    let rotate = 0;
    if (g.rot) rotate = dA;
    else if (Math.abs(g.twist) > TWIST_START) { g.rot = true; rotate = g.twist - Math.sign(g.twist) * TWIST_START; }
    call('pinch', { scale: d > 1 ? g.d / d : 1, rotate, x0: g.m.x, y0: g.m.y, x1: m.x, y1: m.y });
    g.d = d; g.a = an; g.m = m;
  }

  function end(id, now) {
    if (!pts.has(id)) return;
    pts.delete(id);
    if (!g) return;
    if (g.kind === 'one') {
      if (g.id !== id) return;
      const s = g; g = null;
      if (s.long) return;
      if (s.box) { call('boxEnd', s.x0, s.y0, s.x, s.y, s.moved); return; }
      if (s.moved) return;
      const dbl = now - lastTap.t < DOUBLE_MS && Math.hypot(s.x0 - lastTap.x, s.y0 - lastTap.y) < 40;
      lastTap = dbl ? { t: -1e9, x: 0, y: 0 } : { t: now, x: s.x0, y: s.y0 };
      call('tap', s.x0, s.y0, dbl);
      return;
    }
    // lifting one of two fingers: keep panning with the other, and never count it as a tap
    if (pts.size === 1) { const [[rid, r]] = [...pts]; g = one(rid, r.x, r.y, now, { moved: true }); }
    else if (!pts.size) g = null;
  }

  function cancel(id) {
    if (!pts.has(id)) return;
    pts.delete(id);
    if (!g) return;
    if (g.kind === 'one') {
      if (g.id !== id) return;
      if (g.box) call('boxCancel');
      g = null;
    } else if (pts.size === 1) { const [[rid, r]] = [...pts]; g = one(rid, r.x, r.y, 0, { moved: true }); }
    else if (!pts.size) g = null;
  }

  // call every frame: fires press-and-hold once the finger has stayed still long enough
  function poll(now) {
    if (g && g.kind === 'one' && !g.moved && !g.box && !g.long && now - g.t0 >= LONG_MS) {
      g.long = true; call('longPress', g.x0, g.y0);
    }
  }

  return { start, move, end, cancel, poll, get fingers() { return pts.size; }, get busy() { return !!g; } };
}

// Screen directions on the ground for a camera turned by yaw (radians): used to scroll with keys and edges.
export function groundAxes(yaw) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return { right: { x: c, z: -s }, up: { x: -s, z: -c } };
}

export const TOUCH_HELP = [
  ['Tap', 'Select a ship or station'],
  ['Tap with ships selected', 'Move, attack an enemy, or mine a moon'],
  ['Double-tap a ship', 'Select all of that type on screen'],
  ['Press and hold', 'Inspect without giving an order, or clear the selection'],
  ['Box button, then drag', 'Select a group'],
  ['Army button', 'Select all your warships'],
  ['Drag one finger', 'Scroll the map'],
  ['Pinch / twist', 'Zoom / rotate the view'],
  ['Minimap', 'Tap or drag to jump the camera'],
  ['Command buttons', 'Build, train and use abilities; hold a button for details']
];
