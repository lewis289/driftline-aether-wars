// HUD, input, minimap, overlays
import { TYPES, FACTIONS, ABILITIES, RESEARCH, BUILDABLE, MAP, MAP_W, MAP_H, HW, HH, FOG_COLS, FOG_ROWS, VEIL,
  enqueue, cancelQueue, orderMove, orderAttack, orderMine, orderHelp, orderStop, orderBuild, placementOK, useAbility,
  abilityOf, visibleTo, displayName, hasBuilt, canAfford, autoMine, selectable, wingOf, wingSize } from './sim.js';
import { iconFor, PALETTE } from './assets.js';
import { createGestures, groundAxes } from './touch.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const BUILD_KEYS = { refinery: 'R', shipyard: 'Y', lab: 'L', turret: 'T', habitat: 'B', starbase: 'X' };
const PROD_KEYS = { constructor: 'C', harvester: 'G', scout: 'E', lancer: 'F', warden: 'D', support: 'R', artillery: 'B', basilisk: 'V', carrier: 'N', shields: 'S', hull: 'H', mining: 'M' };
// what to ask for when an ability needs a spot on the map
const AIM_TEXT = { jump: 'where to jump', flare: 'where to light up', bombard: 'where to shell' };

export const KEY_HELP = [
  ['Left click / drag', 'Select ships, or box-select'],
  ['Double-click', 'Select all of that type on screen'],
  ['Right click', 'Move, attack, mine, or set a rally point'],
  ['A then click', 'Attack-move'],
  ['Q', 'Use special ability'],
  ['S / H', 'Stop / toggle hold position'],
  ['Ctrl + 1-9, 1-9', 'Save and recall groups'],
  ['Arrows, screen edge', 'Scroll the map'],
  ['Mouse wheel', 'Zoom'],
  ['Middle drag', 'Pan the camera'],
  ['Period', 'Next idle worker'],
  ['Space', 'Jump to last alert'],
  ['P', 'Pause']
];

export function createUI(ctx) {
  const { sim, view, me, audio } = ctx;
  const fac = sim.sides[me].faction, F = FACTIONS[fac], pal = PALETTE[fac];
  const sel = view.selection; // Set of ids
  const ac = new AbortController();
  const on = (t, type, fn, opt = {}) => t.addEventListener(type, fn, { ...opt, signal: ac.signal });
  const canvas = $('gl'), fx = $('fx'), g2 = fx.getContext('2d');
  const mini = $('mini'), mg = mini.getContext('2d');
  const icons = {};
  const icon = (type, side) => {
    const f = sim.sides[side].faction, k = type + f;
    if (!icons[k]) icons[k] = iconFor(type, f, PALETTE[f].trim);
    return icons[k];
  };
  const resIcon = (id) => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    g.translate(32, 32); g.strokeStyle = '#ffcf5a'; g.lineWidth = 3;
    g.beginPath();
    if (id === 'shields') { g.arc(0, 0, 20, Math.PI * 1.1, Math.PI * 1.9); g.moveTo(-14, 6); g.arc(0, 6, 14, Math.PI, 0); }
    if (id === 'hull') { g.rect(-16, -16, 32, 32); g.moveTo(-16, 0); g.lineTo(16, 0); g.moveTo(0, -16); g.lineTo(0, 16); }
    if (id === 'mining') { g.moveTo(0, -20); g.lineTo(14, 0); g.lineTo(0, 20); g.lineTo(-14, 0); g.closePath(); }
    g.stroke(); return c.toDataURL();
  };
  const abIcon = (ab) => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    g.translate(32, 32); g.strokeStyle = pal.engine; g.lineWidth = 3; g.beginPath();
    if (ab === 'jump') { g.arc(-8, 0, 8, 0, Math.PI * 2); g.moveTo(4, 0); g.lineTo(22, 0); g.lineTo(15, -7); g.moveTo(22, 0); g.lineTo(15, 7); }
    if (ab === 'ion') { for (const r of [6, 13, 20]) { g.moveTo(r, 0); g.arc(0, 0, r, 0, Math.PI * 2); } }
    if (ab === 'overcharge') { g.arc(0, 0, 18, 0, Math.PI * 2); g.moveTo(-3, -12); g.lineTo(-8, 2); g.lineTo(4, 0); g.lineTo(-1, 13); }
    if (ab === 'barrage') { for (let i = -2; i <= 2; i++) { g.moveTo(-16, i * 7); g.lineTo(16, i * 7); g.lineTo(11, i * 7 - 3); } }
    if (ab === 'mend') { g.moveTo(-6, -18); g.lineTo(6, -18); g.lineTo(6, -6); g.lineTo(18, -6); g.lineTo(18, 6); g.lineTo(6, 6); g.lineTo(6, 18); g.lineTo(-6, 18); g.lineTo(-6, 6); g.lineTo(-18, 6); g.lineTo(-18, -6); g.lineTo(-6, -6); g.closePath(); }
    if (ab === 'flare') { g.arc(0, 0, 6, 0, Math.PI * 2); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; g.moveTo(Math.cos(a) * 11, Math.sin(a) * 11); g.lineTo(Math.cos(a) * 20, Math.sin(a) * 20); } }
    if (ab === 'bombard') { g.arc(0, 0, 16, 0, Math.PI * 2); g.moveTo(-22, 0); g.lineTo(-8, 0); g.moveTo(22, 0); g.lineTo(8, 0); g.moveTo(0, -22); g.lineTo(0, -8); g.moveTo(0, 22); g.lineTo(0, 8); }
    if (ab === 'bulwark') { g.moveTo(0, -20); g.lineTo(16, -12); g.lineTo(14, 6); g.lineTo(0, 20); g.lineTo(-14, 6); g.lineTo(-16, -12); g.closePath(); g.moveTo(0, -10); g.lineTo(0, 10); }
    if (ab === 'jam') { g.arc(0, 0, 18, 0, Math.PI * 2); g.moveTo(-13, -13); g.lineTo(13, 13); g.moveTo(-14, 4); g.lineTo(-6, -4); g.lineTo(2, 4); g.lineTo(10, -4); }
    if (ab === 'prism') { g.moveTo(0, -20); g.lineTo(17, 12); g.lineTo(-17, 12); g.closePath(); g.moveTo(-22, -2); g.lineTo(-4, -2); g.moveTo(6, 0); g.lineTo(22, -8); g.moveTo(6, 2); g.lineTo(22, 6); }
    if (ab === 'scramble' || ab === 'swarm' || ab === 'bloom') { for (const [x, y] of [[0, -12], [-12, 8], [12, 8]]) { g.moveTo(x, y - 7); g.lineTo(x + 6, y + 5); g.lineTo(x, y + 2); g.lineTo(x - 6, y + 5); g.closePath(); } if (ab === 'swarm') { g.moveTo(-20, -20); g.lineTo(-14, -14); g.moveTo(20, -20); g.lineTo(14, -14); } if (ab === 'bloom') { g.moveTo(10, 0); g.arc(0, 0, 21, 0, Math.PI * 2); } }
    g.stroke(); return c.toDataURL();
  };
  const cmdIcon = (k) => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    g.translate(32, 32); g.strokeStyle = '#dfe8ff'; g.lineWidth = 3; g.beginPath();
    if (k === 'amove') { g.moveTo(-16, 16); g.lineTo(14, -14); g.moveTo(4, -14); g.lineTo(14, -14); g.lineTo(14, -4); g.moveTo(-6, -16); g.lineTo(16, 6); }
    if (k === 'stop') g.rect(-13, -13, 26, 26);
    if (k === 'hold') { g.moveTo(-14, -16); g.lineTo(-14, 16); g.moveTo(14, -16); g.lineTo(14, 16); g.moveTo(-14, 0); g.lineTo(14, 0); }
    if (k === 'aggr') { g.moveTo(-16, 10); g.lineTo(0, -12); g.lineTo(16, 10); g.moveTo(-8, 14); g.lineTo(0, 2); g.lineTo(8, 14); }
    if (k === 'mine') { g.moveTo(0, -18); g.lineTo(13, 0); g.lineTo(0, 18); g.lineTo(-13, 0); g.closePath(); }
    g.stroke(); return c.toDataURL();
  };

  // ---------- state ----------
  let mode = null; // {kind:'build', type} | {kind:'ability'} | {kind:'amove'}
  let drag = null, mouse = { x: 0, y: 0, inside: false }, midDrag = null;
  const groups = {};
  let lastAlert = null, lastClick = { t: 0, id: 0 }, lastGroupKey = { k: null, t: 0 };
  const keys = new Set();
  const pings = [];
  let tipEl = $('tip');
  // touch wording and controls: on for phones and tablets, and switched on by the first touch on any device
  const isTouch = () => document.documentElement.classList.contains('touch');
  let lastInput = isTouch() ? 'touch' : 'mouse';
  let touchGhost = null, yawReset = false, boxMode = false;

  function toast(text, cls = '', onTap = null) {
    const d = document.createElement('div'); d.className = 'msg ' + cls; d.textContent = text;
    if (onTap) { d.classList.add('tap'); d.onclick = () => { onTap(); d.remove(); }; }
    $('msgs').appendChild(d); setTimeout(() => d.remove(), 4000);
    while ($('msgs').children.length > 4) $('msgs').firstChild.remove();
  }
  function deny(t) { toast(t, 'bad'); audio.play('deny'); }

  const selected = () => [...sel].map(id => sim.byId.get(id)).filter(e => e && !e.dead && e.kind !== 'moon');
  const mineSel = () => selected().filter(e => e.side === me);
  function setSel(list) {
    sel.clear(); for (const e of list) sel.add(e.id);
    buildCmd(); renderSel(true);
  }

  // ---------- picking ----------
  // slopPx widens the target for fingers: that many screen pixels, turned into map distance at that spot
  function pick(sx, sy, slopPx = 0) {
    const p = view.screenToGround(sx, sy); if (!p) return null;
    const q = slopPx ? view.screenToGround(sx + slopPx, sy) : null;
    const slop = q ? Math.hypot(q.x - p.x, q.z - p.z) : 0;
    let best = null, bs = Infinity;
    for (const e of sim.entities) {
      const vis = e.side === me || visibleTo(sim, e, me) || (e.kind === 'station' && e.everSeen[me]);
      if (!vis || (e.side === me && !selectable(e))) continue;
      const d = Math.hypot(e.x - p.x, e.z - p.z), lim = e.def.r * (e.kind === 'ship' ? 1.6 : 1.1) + 10 + slop;
      if (d < lim && d / lim < bs) { bs = d / lim; best = e; }
    }
    if (best) return best;
    for (const m of sim.moons) if (Math.hypot(m.x - p.x, m.z - p.z) < m.r + 10 + slop * 0.5 && sim.sides[me].explored[cellIdx(m.x, m.z)]) return m;
    return null;
  }
  const cellIdx = (x, z) => Math.min(FOG_ROWS - 1, Math.max(0, Math.floor((z + HH) / 50))) * FOG_COLS + Math.min(FOG_COLS - 1, Math.max(0, Math.floor((x + HW) / 50)));

  // ---------- commands ----------
  function rightClick(sx, sy, picked) {
    const units = mineSel();
    if (!units.length) return;
    const t = picked !== undefined ? picked : pick(sx, sy), p = view.screenToGround(sx, sy);
    if (!p) return;
    const ships = units.filter(u => u.kind === 'ship');
    if (t && t.kind === 'moon') {
      const miners = ships.filter(u => u.def.role === 'mine');
      if (miners.length) { orderMine(sim, miners, t); view.marker(t.x, t.z, '#5fe8ff'); audio.play('ui'); }
      const rest = ships.filter(u => u.def.role !== 'mine');
      if (rest.length) orderMove(sim, rest, p.x, p.z);
      setRally(units, p); return;
    }
    if (t && t.side !== undefined && t.side !== me) {
      orderAttack(sim, ships, t); view.marker(t.x, t.z, '#ff5a6e'); audio.play('ui');
      setRally(units, p); return;
    }
    if (t && t.side === me && t.kind === 'station' && !t.built) {
      const cons = ships.filter(u => u.def.role === 'build');
      if (cons.length) { orderHelp(sim, cons, t); view.marker(t.x, t.z, pal.engine); audio.play('ui'); }
      const rest = ships.filter(u => u.def.role !== 'build');
      if (rest.length) orderMove(sim, rest, p.x, p.z);
      return;
    }
    if (ships.length) { orderMove(sim, ships, p.x, p.z); view.marker(p.x, p.z, '#6dff9e'); audio.play('ui'); }
    setRally(units, p);
  }
  function setRally(units, p) {
    const st = units.filter(u => u.kind === 'station' && u.def.produces);
    for (const s of st) s.rally = { x: p.x, z: p.z };
    if (st.length && !units.some(u => u.kind === 'ship')) { view.marker(p.x, p.z, pal.trim); toast('Rally point set'); }
  }

  function doAbility(pt, only) {
    const us = mineSel().filter(u => abilityOf(sim, u) && (!only || abilityOf(sim, u) === only));
    let used = 0;
    for (const u of us) {
      const ab = abilityOf(sim, u);
      if (u.acd > 0) continue;
      if (ABILITIES[ab].target === 'point' && !pt) continue;
      if (useAbility(sim, u, pt)) used++;
    }
    if (!used) deny(us.length ? 'Ability is recharging' : 'No ability selected');
  }
  // Q uses every ready ability in the selection; an ability button uses only its own
  function abilityKey(only) {
    const us = mineSel().filter(u => abilityOf(sim, u) && u.acd <= 0 && (!only || abilityOf(sim, u) === only));
    if (!us.length) { deny('Ability is recharging'); return; }
    const aimed = us.map(u => abilityOf(sim, u)).find(ab => ABILITIES[ab].target === 'point');
    if (aimed) {
      // abilities that need no aim go off now; the aimed ones wait for a spot
      if (!only) doAbilityNow(us);
      mode = { kind: 'ability', only: only || null };
      toast((lastInput === 'touch' ? 'Tap ' : 'Choose ') + AIM_TEXT[aimed]);
    } else doAbility(null, only);
    buildCmd();
  }
  function doAbilityNow(us) { for (const u of us) if (ABILITIES[abilityOf(sim, u)].target !== 'point') useAbility(sim, u, null); }
  function stanceToggle() {
    const us = mineSel().filter(u => u.kind === 'ship' && u.def.weapons.length);
    if (!us.length) return;
    const to = us.every(u => u.stance === 'hold') ? 'aggressive' : 'hold';
    for (const u of us) { u.stance = to; u.guard = { x: u.x, z: u.z }; }
    toast(to === 'hold' ? 'Holding position' : 'Engaging at will'); buildCmd();
  }

  // ---------- command card ----------
  let cmdSig = '';
  function cmdButtons() {
    const units = mineSel(), out = [];
    if (!units.length) return out;
    const ships = units.filter(u => u.kind === 'ship');
    const cons = ships.filter(u => u.def.role === 'build');
    const miners = ships.filter(u => u.def.role === 'mine');
    const fighters = ships.filter(u => u.def.weapons.length);
    if (cons.length && cons.length === ships.length) {
      for (const b of BUILDABLE) {
        const def = TYPES[b];
        out.push({ id: 'b_' + b, key: BUILD_KEYS[b], img: icon(b, me), label: F.names[b], cost: def.cost, desc: buildDesc(b), off: !canAfford(sim, me, def.cost), act: () => startBuild(b) });
      }
      out.push({ id: 'stop', key: 'S', img: cmdIcon('stop'), label: 'Stop', desc: 'Cancel the current order.', act: () => orderStop(sim, cons) });
      return out;
    }
    if (ships.length) {
      if (fighters.length) {
        out.push({ id: 'amove', key: 'A', img: cmdIcon('amove'), label: 'Attack move', desc: 'Move, fighting anything met on the way.', on: mode && mode.kind === 'amove', act: () => { mode = { kind: 'amove' }; buildCmd(); } });
        const hold = fighters.every(u => u.stance === 'hold');
        out.push({ id: 'stance', key: 'H', img: cmdIcon(hold ? 'hold' : 'aggr'), label: hold ? 'Holding' : 'Aggressive', desc: hold ? 'Ships stay put and fire at what comes in range. Press to switch to aggressive.' : 'Ships chase enemies they spot near their post. Press to hold position.', act: stanceToggle });
      }
      out.push({ id: 'stop', key: 'S', img: cmdIcon('stop'), label: 'Stop', desc: 'Stop and guard this spot.', act: () => orderStop(sim, ships) });
      if (miners.length) out.push({ id: 'mine', key: 'M', img: cmdIcon('mine'), label: 'Mine', desc: 'Send mining ships to the nearest moon.', act: () => { for (const h of miners) { h.order = null; autoMine(sim, h); } } });
      const abs = [...new Set(ships.map(u => abilityOf(sim, u)).filter(Boolean))];
      for (const ab of abs) {
        const holders = ships.filter(u => abilityOf(sim, u) === ab);
        const ready = holders.some(u => u.acd <= 0);
        const cdFrac = ready ? 0 : Math.min(...holders.map(u => u.acd)) / ABILITIES[ab].cd;
        out.push({ id: 'ab_' + ab, key: abs.length > 1 ? '' : 'Q', img: abIcon(ab), label: ABILITIES[ab].name, desc: ABILITIES[ab].desc + ' Recharge ' + ABILITIES[ab].cd + 's.' + (abs.length > 1 ? ' Q uses every ready ability.' : ''), cd: cdFrac, act: () => abilityKey(ab) });
      }
      return out;
    }
    // stations: only act on a single station type
    const st = units[0];
    if (!st.built) return out;
    if (st.def.produces) for (const t of st.def.produces) {
      const def = TYPES[t];
      const locked = def.requires && !hasBuilt(sim, me, def.requires);
      out.push({ id: 'p_' + t, key: PROD_KEYS[t], img: icon(t, me), label: F.names[t], cost: def.cost, desc: shipDesc(t) + (locked ? ' Needs a ' + F.names.lab + '.' : ''), off: locked || !canAfford(sim, me, def.cost), act: () => produce(t) });
    }
    if (st.def.research) for (const r of st.def.research) {
      const R = RESEARCH[r], sd = sim.sides[me];
      if (sd.researched[r]) continue;
      out.push({ id: 'r_' + r, key: PROD_KEYS[r], img: resIcon(r), label: R.name, cost: { aether: R.cost }, desc: R.desc, off: !!sd.researching[r] || sd.aether < R.cost, act: () => produce(r) });
    }
    return out;
  }
  function shipDesc(t) {
    const d = TYPES[t];
    const ab = d.ability === 'lancer' || d.ability === 'faction' ? ABILITIES[F.abilities[t]] : d.ability ? ABILITIES[d.ability] : null;
    const role = {
      scout: 'Fast and far-sighted, lightly armed.',
      support: F.support,
      artillery: 'Long-range torpedoes. Needs other ships to spot targets for it.',
      carrier: `Launches up to ${F.wing} ${F.names.fighter} fighters, and grows new ones over time.`
    }[t];
    const base = { constructor: 'Builds stations.', harvester: 'Mines aether from moons and carries it home.' }[t] || `${d.cls}. Hull ${d.hp}, shields ${d.shield}.` + (role ? ' ' + role : '');
    return base + (ab ? ' Ability: ' + ab.name + '.' : '');
  }
  function buildDesc(b) {
    return { refinery: 'Drop-off point for mining ships. Comes with a free mining ship. Build it near a moon.', shipyard: 'Builds warships.', lab: 'Unlocks the battlecruiser, siege ship and carrier, and researches upgrades.', turret: 'Armed defence platform.', habitat: 'Adds crew over time.', starbase: 'Another headquarters: builds workers, adds crew, accepts aether.' }[b];
  }
  function produce(item) {
    for (const st of mineSel().filter(s => s.kind === 'station')) {
      const err = enqueue(sim, st, item);
      if (!err) { audio.play('ui'); renderSel(true); buildCmd(); return; }
      if (err) { deny(err); return; }
    }
  }
  function startBuild(type) {
    if (!canAfford(sim, me, TYPES[type].cost)) { deny('Not enough aether'); return; }
    mode = { kind: 'build', type }; buildCmd();
  }

  function buildCmd() {
    const btns = cmdButtons();
    const el = $('cmd');
    el._btns = btns; // always the latest actions, for clicks and hotkeys
    const sig = btns.map(b => b.id + (b.off ? 0 : 1) + (b.on ? 1 : 0) + b.label + (b.cd ? Math.round(b.cd * 20) : '')).join('|');
    if (sig === cmdSig) return;
    cmdSig = sig;
    // rebuild only when the set of buttons changes, so a finger or click on a button is never cut short by a redraw
    const ids = btns.map(b => b.id).join('|');
    if (ids !== el._ids) {
      el._ids = ids; el.innerHTML = ''; hideTip();
      btns.forEach((_, i) => {
        const d = document.createElement('button'); d.type = 'button';
        d.innerHTML = '<span class="k"></span><img alt=""><span class="lb"></span><span class="cd"></span>';
        const cur = () => el._btns[i];
        d.onclick = (ev) => {
          ev.stopPropagation();
          if (d._held) { d._held = false; return; } // a press-and-hold only shows the details
          const b = cur(); if (!b) return;
          b.act(); audio.play('ui');
        };
        d.addEventListener('pointerenter', ev => { if (ev.pointerType === 'mouse' && cur()) showTip(d, cur()); });
        d.addEventListener('pointerleave', ev => { if (ev.pointerType === 'mouse') hideTip(); });
        d.addEventListener('pointerdown', ev => {
          if (ev.pointerType === 'mouse') return;
          d._held = false; clearTimeout(d._ht);
          d._ht = setTimeout(() => { if (cur()) { d._held = true; showTip(d, cur()); } }, 450);
        });
        const up = () => { clearTimeout(d._ht); if (d._held) setTimeout(hideTip, 1600); };
        d.addEventListener('pointerup', up); d.addEventListener('pointercancel', () => { clearTimeout(d._ht); d._held = false; hideTip(); });
        d.addEventListener('contextmenu', ev => ev.preventDefault());
        el.appendChild(d);
      });
    }
    btns.forEach((b, i) => {
      const d = el.children[i]; if (!d) return;
      d.className = 'cb' + (b.off ? ' off' : '') + (b.on ? ' on' : '');
      d.dataset.id = b.id; d.setAttribute('aria-label', b.label + (b.off ? ' (not available)' : ''));
      d.children[0].textContent = b.key || '';
      if (d.children[1].getAttribute('src') !== b.img) d.children[1].src = b.img;
      d.children[2].textContent = b.label;
      const cd = d.children[3];
      cd.style.display = b.cd ? '' : 'none'; if (b.cd) cd.style.transform = `scaleY(${b.cd.toFixed(2)})`;
    });
  }
  function showTip(el, b) {
    const r = el.getBoundingClientRect();
    const cost = b.cost ? `<div class="c">${b.cost.aether} aether${b.cost.crew ? ' · ' + b.cost.crew + ' crew' : ''}</div>` : '';
    const key = b.key && lastInput !== 'touch' ? ' <span class="c">[' + esc(b.key) + ']</span>' : '';
    tipEl.innerHTML = `<b>${esc(b.label)}</b>${key}${cost}<div>${esc(b.desc || '')}</div>`;
    tipEl.style.display = 'block';
    tipEl.style.left = Math.max(8, Math.min(innerWidth - Math.min(270, innerWidth - 16) - 8, r.left - 100)) + 'px';
    tipEl.style.top = Math.max(8, r.top - tipEl.offsetHeight - 8) + 'px';
  }
  function hideTip() { tipEl.style.display = 'none'; }

  // ---------- selection panel ----------
  let selSig = '', selT = 0;
  function statusOf(e) {
    if (e.kind === 'station') {
      if (!e.built) return `Under construction · <em>${Math.floor(e.progress * 100)}%</em>`;
      const q = e.queue[0];
      if (q) return `${q.research ? 'Researching' : 'Building'} <em>${esc(q.research ? RESEARCH[q.item].name : displayName(sim, { side: e.side, type: q.item }))}</em> · ${Math.floor((q.t / q.time) * 100)}%`;
      return e.def.weapons.length ? 'Guarding' : 'Ready';
    }
    if (e.def.role === 'mine') {
      const st = e.mineState === 'mining' ? 'Mining' : e.mineState === 'return' ? 'Returning cargo' : e.order ? 'Heading to moon' : 'Idle';
      return `${st} · cargo <em>${Math.round(e.cargo)}/${e.def.cap}</em>`;
    }
    if (e.def.role === 'build') return e.building ? 'Constructing' : e.order && e.order.type === 'build' ? 'Flying to build site' : e.order ? 'Moving' : 'Idle';
    const ab = abilityOf(sim, e);
    const abTxt = (ab ? ` · ${ABILITIES[ab].name} <em>${e.acd > 0 ? Math.ceil(e.acd) + 's' : 'ready'}</em>` : '') + (e.def.hangar ? ` · wing <em>${wingOf(sim, e).length}/${wingSize(sim, e)}</em>` : '');
    const st = e.target ? 'Engaging' : e.order ? (e.order.type === 'amove' ? 'Attack-moving' : 'Moving') : e.stance === 'hold' ? 'Holding' : 'Idle';
    return st + abTxt;
  }
  function renderSel(force) {
    const list = selected();
    const moon = [...sel].map(id => sim.byId.get(id)).find(e => e && e.kind === 'moon');
    const el = $('sel');
    const sig = list.map(e => e.id).join(',') + (moon ? 'm' + moon.id : '');
    if (sig !== selSig || force) { selSig = sig; el.innerHTML = ''; el._built = false; }
    if (!list.length && moon) {
      el.innerHTML = `<div class="info"><h3>Aether moon</h3><div class="cls">${Math.round(moon.aether).toLocaleString()} of ${moon.max.toLocaleString()} aether left</div><div class="bar s" style="max-width:320px"><b style="width:${(moon.aether / moon.max) * 100}%"></b></div><div class="stat">${lastInput === 'touch' ? 'Select mining ships, then tap the moon to mine it.' : 'Select mining ships and right-click the moon to mine it.'}</div></div>`;
      return;
    }
    if (!list.length) {
      el.innerHTML = `<div class="info"><h3 style="color:${F.color}">${esc(F.name)}</h3><div class="stat">${lastInput === 'touch' ? 'Tap a ship or station. With ships selected, tap to give orders.' : 'Drag to select ships. Click a station to build. Right-click to give orders.'}</div><div class="stat">${sim.entities.filter(e => e.side === me && e.kind === 'ship' && selectable(e)).length} ships · ${sim.entities.filter(e => e.side === me && e.kind === 'station').length} stations</div></div>`;
      return;
    }
    if (list.length === 1) {
      const e = list[0], nm = displayName(sim, e), color = PALETTE[sim.sides[e.side].faction].trim;
      const qHtml = e.queue && e.queue.length ? `<div class="q">${e.queue.map((q, i) => `<div data-i="${i}" title="Tap or click to cancel"><img alt="" src="${q.research ? resIcon(q.item) : icon(q.item, e.side)}"><i style="width:${i === 0 ? (q.t / q.time) * 100 : 0}%"></i></div>`).join('')}</div>` : '';
      el.innerHTML = `<div class="port" style="color:${color}"><img alt="" src="${icon(e.type, e.side)}"></div>
        <div class="info"><h3 style="color:${color}">${esc(nm)}</h3><div class="cls">${esc(e.def.cls)}${e.side !== me ? ' · enemy' : ''}</div>
        <div class="bar h"><b style="width:${(e.hp / e.maxHp) * 100}%"></b></div><div class="stat hs">Hull <em>${Math.ceil(e.hp)}/${Math.round(e.maxHp)}</em></div>
        <div class="bar s"><b style="width:${(e.sh / e.maxSh) * 100}%"></b></div><div class="stat ss">Shields <em>${Math.ceil(e.sh)}/${Math.round(e.maxSh)}</em>${inVeil(e) ? ' · offline in the Ion Veil' : ''}</div>
        <div class="stat">${e.side === me ? statusOf(e) : ''}</div>${e.side === me ? qHtml : ''}</div>`;
      el._ent = e;
      return;
    }
    // multi
    if (!el._built) {
      el._built = true;
      el.innerHTML = `<div class="grid">${list.slice(0, 40).map(e => `<div data-id="${e.id}" title="${esc(displayName(sim, e))}"><img alt="" src="${icon(e.type, e.side)}"><i></i></div>`).join('')}</div>`;
      el.querySelectorAll('.grid div').forEach(d => d.onclick = (ev) => {
        const id = +d.dataset.id;
        if (ev.shiftKey) { sel.delete(id); setSel(selected()); } else setSel([sim.byId.get(id)]);
      });
    }
    el.querySelectorAll('.grid div').forEach(d => {
      const e = sim.byId.get(+d.dataset.id); if (!e) return;
      const f = e.hp / e.maxHp;
      const i = d.querySelector('i'); i.style.width = f * 100 + '%'; i.style.background = f > 0.6 ? '#5bea7c' : f > 0.3 ? '#ffcf5a' : '#ff5a6e';
    });
  }
  // queue items are redrawn often, so cancel on press rather than on a full click
  on($('sel'), 'pointerdown', ev => {
    const d = ev.target.closest && ev.target.closest('.q div[data-i]'); const e = $('sel')._ent;
    if (!d || !e || e.dead) return;
    ev.preventDefault(); cancelQueue(sim, e, +d.dataset.i); renderSel(true); audio.play('ui');
  });
  const inVeil = e => Math.hypot(e.x - VEIL.x, e.z - VEIL.z) < VEIL.r;

  // ---------- goals ----------
  const goals = [
    { t: () => `Your ${F.names.harvester}s are mining aether. ${lastInput === 'touch' ? 'Select one and tap a moon' : 'Right-click a moon with them'} to choose another.`, done: () => sim.sides[me].stats.mined > 400 },
    { t: () => `Select your ${F.names.constructor} and build a ${F.names.shipyard}${lastInput === 'touch' ? '' : ' (Y)'}.`, done: () => hasBuilt(sim, me, 'shipyard') },
    { t: () => `Build a ${F.names.refinery}${lastInput === 'touch' ? '' : ' (R)'} beside a moon to mine faster.`, done: () => hasBuilt(sim, me, 'refinery') },
    { t: () => `Build warships at the ${F.names.shipyard}. A ${F.names.lab}${lastInput === 'touch' ? '' : ' (L)'} unlocks the ${F.names.artillery}, ${F.names.basilisk} and ${F.names.carrier}.`, done: () => sim.entities.filter(e => e.side === me && e.kind === 'ship' && e.def.weapons.length && selectable(e)).length >= 6 },
    { t: 'Find and destroy every enemy station and construction ship.', done: () => false }
  ];
  function renderGoals() {
    $('goals').innerHTML = goals.map(g => `<li style="${g.done() ? 'text-decoration:line-through;color:#6f7f9f' : ''}">${esc(typeof g.t === 'function' ? g.t() : g.t)}</li>`).join('');
  }
  $('goalx').onclick = () => { $('goal').style.display = 'none'; };

  // ---------- top bar ----------
  let crewRate = 0;
  function renderTop() {
    const sd = sim.sides[me];
    $('ae').querySelector('span').textContent = Math.floor(sd.aether).toLocaleString();
    crewRate = sim.entities.reduce((a, e) => a + (e.side === me && e.built && e.def.crewRate ? e.def.crewRate : 0), 0);
    $('cr').querySelector('span').textContent = Math.floor(sd.crew);
    $('cr').querySelector('small').textContent = `/${400} +${(crewRate * 60).toFixed(0)}/min`;
    const m = Math.floor(sim.time / 60), s = Math.floor(sim.time % 60);
    $('clock').textContent = String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
    const idle = sim.entities.filter(e => e.side === me && (e.def.role === 'build' || e.def.role === 'mine') && !e.order);
    const ib = $('idle');
    ib.style.display = idle.length ? 'block' : 'none'; ib.textContent = `${idle.length} idle worker${idle.length > 1 ? 's' : ''}`;
  }
  let idleIdx = 0;
  function nextIdle() {
    const idle = sim.entities.filter(e => e.side === me && (e.def.role === 'build' || e.def.role === 'mine') && !e.order);
    if (!idle.length) return;
    const e = idle[idleIdx++ % idle.length]; setSel([e]); view.cam.x = e.x; view.cam.z = e.z;
  }
  $('idle').onclick = nextIdle;

  // ---------- minimap ----------
  const fogC = document.createElement('canvas'); fogC.width = FOG_COLS; fogC.height = FOG_ROWS;
  const fogG = fogC.getContext('2d'), fogImg = fogG.createImageData(FOG_COLS, FOG_ROWS);
  let miniT = 0;
  const mw = mini.width, mh = mini.height;
  const toMini = (x, z) => [((x + HW) / MAP_W) * mw, ((z + HH) / MAP_H) * mh];
  const fromMini = (ev) => { const r = mini.getBoundingClientRect(); return { x: ((ev.clientX - r.left) / r.width) * MAP_W - HW, z: ((ev.clientY - r.top) / r.height) * MAP_H - HH }; };
  // terrain never changes, so draw it once: veil, dust clouds, asteroid fields and planets
  const terrain = document.createElement('canvas'); terrain.width = mw; terrain.height = mh;
  {
    const tg = terrain.getContext('2d'), k = mw / MAP_W;
    const bg = tg.createRadialGradient(mw / 2, mh / 2, 10, mw / 2, mh / 2, mw * 0.7);
    bg.addColorStop(0, '#0d1030'); bg.addColorStop(1, '#050814'); tg.fillStyle = bg; tg.fillRect(0, 0, mw, mh);
    const blob = (x, z, r, c) => { const [px, pz] = toMini(x, z), g = tg.createRadialGradient(px, pz, 0, px, pz, r * k); g.addColorStop(0, c); g.addColorStop(1, 'rgba(0,0,0,0)'); tg.fillStyle = g; tg.beginPath(); tg.arc(px, pz, r * k, 0, 7); tg.fill(); };
    blob(VEIL.x, VEIL.z, VEIL.r * 1.15, 'rgba(160,90,255,.55)');
    for (const d of MAP.dust) blob(d.x, d.z, d.r * 1.1, d.c1 + '88');
    for (const f of MAP.fields) {
      const [px, pz] = toMini(f.x, f.z);
      tg.fillStyle = 'rgba(190,150,110,.14)'; tg.beginPath(); tg.arc(px, pz, f.r * k, 0, 7); tg.fill();
      tg.fillStyle = 'rgba(200,170,140,.55)';
      for (let i = 0; i < 40; i++) { const a = i * 2.39996, rr = Math.sqrt((i + 0.5) / 40) * f.r * k * 0.95; tg.fillRect(px + Math.cos(a) * rr, pz + Math.sin(a) * rr, 1.6, 1.6); }
    }
    for (const p of sim.planets) {
      const [px, pz] = toMini(p.x, p.z), r = p.r * k;
      const c = { ocean: ['#7fc4ff', '#1d4f9a'], ice: ['#e8fbff', '#6aa8c8'], lava: ['#ffb070', '#7a2a1a'] }[p.look] || ['#c9b8ff', '#4a3a8a'];
      const g = tg.createRadialGradient(px - r * 0.35, pz - r * 0.35, r * 0.1, px, pz, r); g.addColorStop(0, c[0]); g.addColorStop(1, c[1]);
      tg.fillStyle = g; tg.beginPath(); tg.arc(px, pz, r, 0, 7); tg.fill();
      if (p.ring) { tg.strokeStyle = 'rgba(220,235,255,.5)'; tg.lineWidth = 1.2; tg.beginPath(); tg.ellipse(px, pz, r * 1.8, r * 0.6, -0.3, 0, 7); tg.stroke(); }
    }
  }
  function drawMini() {
    const sd = sim.sides[me];
    mg.drawImage(terrain, 0, 0);
    for (const m of sim.moons) {
      if (!sd.explored[cellIdx(m.x, m.z)]) continue;
      const [x, z] = toMini(m.x, m.z); mg.fillStyle = m.aether > 0 ? '#5fe8ff' : '#55606f';
      mg.beginPath(); mg.arc(x, z, Math.max(3, (m.r / MAP_W) * mw * 1.4), 0, 7); mg.fill();
    }
    for (const e of sim.entities) {
      const vis = e.side === me || visibleTo(sim, e, me) || (e.kind === 'station' && e.everSeen[me]);
      if (!vis) continue;
      const [x, z] = toMini(e.x, e.z);
      mg.fillStyle = e.side === me ? (sel.has(e.id) ? '#ffffff' : F.color) : '#ff4d5e';
      const s = e.kind === 'station' ? 9 : 4;
      mg.fillRect(x - s / 2, z - s / 2, s, s);
    }
    // fog
    for (let i = 0; i < FOG_COLS * FOG_ROWS; i++) { fogImg.data[i * 4 + 3] = sd.vis[i] ? 0 : sd.explored[i] ? 120 : 230; }
    fogG.putImageData(fogImg, 0, 0);
    mg.imageSmoothingEnabled = true; mg.drawImage(fogC, 0, 0, mw, mh);
    // pings
    for (let i = pings.length - 1; i >= 0; i--) {
      const p = pings[i]; p.t -= 0.1; if (p.t <= 0) { pings.splice(i, 1); continue; }
      const [x, z] = toMini(p.x, p.z); mg.strokeStyle = `rgba(255,90,110,${p.t / 3})`; mg.lineWidth = 3;
      mg.beginPath(); mg.arc(x, z, 8 + (3 - p.t) * 12 % 30, 0, 7); mg.stroke();
    }
    // camera view
    const c = view.groundCorners().map(p => toMini(p.x, p.z));
    mg.strokeStyle = 'rgba(255,255,255,.8)'; mg.lineWidth = 2; mg.beginPath(); mg.moveTo(...c[0]); for (let i = 1; i < 4; i++) mg.lineTo(...c[i]); mg.closePath(); mg.stroke();
  }
  let miniDrag = false;
  on(mini, 'mousedown', ev => {
    ev.preventDefault();
    const p = fromMini(ev);
    if (ev.button === 0) { miniDrag = true; view.cam.x = p.x; view.cam.z = p.z; }
    if (ev.button === 2) { const u = mineSel(); const ships = u.filter(e => e.kind === 'ship'); if (ships.length) { orderMove(sim, ships, p.x, p.z); audio.play('ui'); } setRally(u, p); }
  });
  on(window, 'mousemove', ev => { if (miniDrag) { const p = fromMini(ev); view.cam.x = p.x; view.cam.z = p.z; } });
  on(window, 'mouseup', () => { miniDrag = false; });
  on(mini, 'contextmenu', e => e.preventDefault());
  const miniTouch = ev => { ev.preventDefault(); lastInput = 'touch'; const t = ev.touches[0]; if (!t) return; const p = fromMini(t); view.cam.x = p.x; view.cam.z = p.z; };
  on(mini, 'touchstart', miniTouch, { passive: false });
  on(mini, 'touchmove', miniTouch, { passive: false });

  // ---------- 2D overlay: bars, box, cursor hints ----------
  function drawOverlay() {
    const w = fx.clientWidth, h = fx.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2);
    if (fx.width !== Math.round(w * dpr)) { fx.width = Math.round(w * dpr); fx.height = Math.round(h * dpr); }
    g2.setTransform(dpr, 0, 0, dpr, 0, 0); g2.clearRect(0, 0, w, h);
    for (const e of sim.entities) {
      const isSel = sel.has(e.id);
      const vis = e.side === me || visibleTo(sim, e, me);
      if (!vis) continue;
      const damaged = e.hp < e.maxHp - 1 || e.sh < e.maxSh - 1;
      if (!isSel && !damaged && e.built) continue;
      const p = view.worldToScreen(e.x, e.kind === 'ship' ? 6 : 0, e.z);
      if (p.behind || p.x < -50 || p.y < -50 || p.x > w + 50 || p.y > h + 50) continue;
      const q = view.worldToScreen(e.x + e.def.r, 0, e.z);
      const bw = Math.max(26, Math.min(110, Math.abs(q.x - p.x) * 2.2)), y = p.y - Math.abs(q.x - p.x) * 1.1 - 14;
      g2.fillStyle = 'rgba(0,0,0,.6)'; g2.fillRect(p.x - bw / 2 - 1, y - 1, bw + 2, 9);
      g2.fillStyle = '#3aa0ff'; g2.fillRect(p.x - bw / 2, y, bw * (e.sh / e.maxSh), 3);
      const f = e.hp / e.maxHp; g2.fillStyle = f > 0.6 ? '#5bea7c' : f > 0.3 ? '#ffcf5a' : '#ff5a6e'; g2.fillRect(p.x - bw / 2, y + 4, bw * f, 3);
      if (!e.built) { g2.fillStyle = pal.engine; g2.fillRect(p.x - bw / 2, y + 9, bw * e.progress, 2); }
      if (e.cargo > 0 && e.side === me) { g2.fillStyle = '#5fe8ff'; g2.fillRect(p.x - bw / 2, y + 9, bw * (e.cargo / e.def.cap), 2); }
    }
    // rally points and order lines for selected
    for (const e of selected()) {
      if (e.side !== me) continue;
      const tgt = e.rally || (e.order && (e.order.type === 'move' || e.order.type === 'amove') ? e.order : null);
      if (!tgt) continue;
      const a = view.worldToScreen(e.x, 0, e.z), b = view.worldToScreen(tgt.x, 0, tgt.z);
      g2.strokeStyle = e.order && e.order.type === 'amove' ? 'rgba(255,110,110,.45)' : 'rgba(110,255,160,.35)'; g2.setLineDash([5, 6]); g2.lineWidth = 1.5;
      g2.beginPath(); g2.moveTo(a.x, a.y); g2.lineTo(b.x, b.y); g2.stroke(); g2.setLineDash([]);
    }
    if (drag && drag.moved) {
      g2.strokeStyle = '#6dff9e'; g2.fillStyle = 'rgba(109,255,158,.08)'; g2.lineWidth = 1.5;
      const r = canvas.getBoundingClientRect();
      const x = Math.min(drag.x0, mouse.x) - r.left, y = Math.min(drag.y0, mouse.y) - r.top, ww = Math.abs(mouse.x - drag.x0), hh = Math.abs(mouse.y - drag.y0);
      g2.fillRect(x, y, ww, hh); g2.strokeRect(x, y, ww, hh);
    }
    if (ctx.tutorial && !ctx.tutorial.finished) drawTutorial(w, h);
    if (mode && lastInput === 'touch') {
      // no pointer to follow: show what the next tap does just above the command panel
      const label = mode.kind === 'build' ? `Tap open space to place the ${F.names[mode.type]}` : mode.kind === 'amove' ? 'Attack-move: tap a destination' : 'Tap where to jump';
      const r = canvas.getBoundingClientRect(), by = $('bottom').getBoundingClientRect().top - r.top;
      g2.font = '600 15px "Chakra Petch", sans-serif'; g2.textAlign = 'center';
      const tw = g2.measureText(label).width;
      g2.fillStyle = 'rgba(4,8,18,.78)'; g2.fillRect(w / 2 - tw / 2 - 12, by - 40, tw + 24, 28);
      g2.fillStyle = '#fff'; g2.fillText(label, w / 2, by - 21); g2.textAlign = 'start';
    } else if (mode && mouse.inside) {
      g2.fillStyle = '#fff'; g2.font = '600 13px "Chakra Petch", sans-serif';
      const label = mode.kind === 'build' ? `Place ${F.names[mode.type]} · right-click to cancel` : mode.kind === 'amove' ? 'Attack-move: click a destination' : 'Phase jump: click a destination';
      g2.fillText(label, mouse.x - canvas.getBoundingClientRect().left + 16, mouse.y - canvas.getBoundingClientRect().top + 28);
    }
  }

  // training-run pointers: a pulsing ring on each target, or an arrow at the screen edge when it is off screen
  let tutPulse = 0;
  function drawTutorial(w, h) {
    tutPulse += 0.05;
    const targets = ctx.tutorial.targets() || [];
    const cr = canvas.getBoundingClientRect();
    const bottomY = Math.min(h - 40, $('bottom').getBoundingClientRect().top - cr.top - 20);
    const k = 0.5 + 0.5 * Math.sin(tutPulse * 3);
    g2.save(); g2.lineWidth = 2.5; g2.strokeStyle = '#ffcf5a'; g2.fillStyle = '#ffcf5a'; g2.shadowColor = '#ffcf5a'; g2.shadowBlur = 12;
    for (const t of targets) {
      const p = view.worldToScreen(t.x, 0, t.z);
      const q = view.worldToScreen(t.x + t.r, 0, t.z);
      const rr = Math.max(18, Math.abs(q.x - p.x));
      const m = 40;
      if (!p.behind && p.x > m && p.y > m + 40 && p.x < w - m && p.y < bottomY) {
        g2.globalAlpha = 0.5 + 0.5 * k;
        g2.beginPath(); g2.ellipse(p.x, p.y, rr * (1 + 0.12 * k), rr * 0.62 * (1 + 0.12 * k), 0, 0, 7); g2.stroke();
        const y = p.y - rr * 0.62 - 26 - 8 * k;
        g2.beginPath(); g2.moveTo(p.x, y + 16); g2.lineTo(p.x - 10, y); g2.lineTo(p.x + 10, y); g2.closePath(); g2.fill();
      } else {
        // off screen: arrow on the edge pointing toward it
        const cx = w / 2, cy = Math.max(80, (60 + bottomY) / 2), hy = Math.max(40, (bottomY - 60) / 2);
        let dx = p.x - cx, dy = p.y - cy; if (p.behind) { dx = -dx; dy = -dy; }
        const a = Math.atan2(dy, dx), s = Math.min((w / 2 - 60) / Math.abs(Math.cos(a) || 1e-6), hy / Math.abs(Math.sin(a) || 1e-6));
        const ex = cx + Math.cos(a) * s, ey = cy + Math.sin(a) * s;
        g2.globalAlpha = 0.65 + 0.35 * k;
        g2.save(); g2.translate(ex, ey); g2.rotate(a);
        g2.beginPath(); g2.moveTo(16 + 6 * k, 0); g2.lineTo(-10, -12); g2.lineTo(-4, 0); g2.lineTo(-10, 12); g2.closePath(); g2.fill();
        g2.restore();
      }
    }
    g2.restore();
  }
  let hlEl = null;
  function tutorialHighlight() {
    const s = ctx.tutorial && !ctx.tutorial.finished ? ctx.tutorial.step() : null;
    const el = s && s.dom ? document.querySelector(s.dom) : null;
    if (el === hlEl) return;
    if (hlEl) hlEl.classList.remove('tut-hl');
    hlEl = el; if (el) el.classList.add('tut-hl');
  }

  // ---------- shared actions for mouse and touch ----------
  // act on the active mode (place a station, attack-move, aim an ability) at a screen point
  function modeAt(sx, sy, keep) {
    const p = view.screenToGround(sx, sy); if (!p) return;
    if (mode.kind === 'build') {
      const cons = mineSel().filter(u => u.def.role === 'build');
      if (!cons.length) { mode = null; buildCmd(); return; }
      // choose closest constructor
      cons.sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
      const err = orderBuild(sim, cons[0], mode.type, Math.round(p.x), Math.round(p.z));
      if (err) { deny(err); touchGhost = { x: p.x, z: p.z }; }
      else { audio.play('ui'); view.marker(p.x, p.z, pal.engine); for (const c of cons.slice(1)) { orderHelpLater(c, cons[0]); } touchGhost = null; }
      if (!keep && !(err && lastInput === 'touch')) mode = null; // on touch, a bad spot keeps the mode so the next tap can try again
    } else if (mode.kind === 'amove') {
      const ships = mineSel().filter(u => u.kind === 'ship');
      orderMove(sim, ships, p.x, p.z, true); view.marker(p.x, p.z, '#ff5a6e'); audio.play('ui'); mode = null;
    } else if (mode.kind === 'ability') { doAbility(p, mode.only); mode = null; }
    buildCmd();
  }
  function selectType(t) {
    const r = canvas.getBoundingClientRect();
    setSel(sim.entities.filter(e => e.side === me && e.type === t.type && selectable(e)).filter(e => { const p = view.worldToScreen(e.x, 0, e.z); return p.x > 0 && p.y > 0 && p.x < r.width && p.y < r.height; }));
  }
  function selectMoon(m) { sel.clear(); sel.add(m.id); buildCmd(); renderSel(true); }
  // select what is inside a screen rectangle (client coordinates): ships first, else one station
  function boxSelect(ax, ay, bx, by, add) {
    const r = canvas.getBoundingClientRect();
    const x0 = Math.min(ax, bx) - r.left, x1 = Math.max(ax, bx) - r.left, y0 = Math.min(ay, by) - r.top, y1 = Math.max(ay, by) - r.top;
    const inBox = sim.entities.filter(e => e.side === me && selectable(e)).filter(e => { const p = view.worldToScreen(e.x, e.kind === 'ship' ? 6 : 0, e.z); return p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1; });
    let pickd = inBox.filter(e => e.kind === 'ship');
    if (!pickd.length) pickd = inBox.slice(0, 1);
    if (add) pickd = [...selected().filter(e => e.side === me), ...pickd];
    setSel(pickd);
  }
  function selectArmy() {
    const army = sim.entities.filter(e => e.side === me && e.kind === 'ship' && e.def.weapons.length && selectable(e));
    if (!army.length) { deny('You have no warships yet'); return; }
    setSel(army); audio.play('ui');
  }

  // ---------- mouse on the 3D view ----------
  on(canvas, 'contextmenu', e => e.preventDefault());
  on(canvas, 'mousedown', ev => {
    canvas.focus && canvas.focus();
    lastInput = 'mouse';
    mouse.x = ev.clientX; mouse.y = ev.clientY;
    if (ev.button === 1) { ev.preventDefault(); midDrag = { x: ev.clientX, y: ev.clientY }; return; }
    if (ev.button === 2) {
      if (mode) { mode = null; buildCmd(); return; }
      rightClick(ev.clientX, ev.clientY); return;
    }
    if (ev.button !== 0) return;
    if (mode) { modeAt(ev.clientX, ev.clientY, ev.shiftKey); return; }
    drag = { x0: ev.clientX, y0: ev.clientY, moved: false, shift: ev.shiftKey };
  });
  function orderHelpLater(c, lead) {
    // extra constructors follow the lead to help once the site exists
    c.order = { type: 'move', x: lead.order.x + 60, z: lead.order.z + 60 };
    const iv = setInterval(() => {
      if (c.dead || lead.dead || !lead.order || lead.order.type !== 'build') { clearInterval(iv); return; }
      if (lead.order.site) { orderHelp(sim, [c], sim.byId.get(lead.order.site)); clearInterval(iv); }
    }, 500);
  }
  on(window, 'mousemove', ev => {
    mouse.x = ev.clientX; mouse.y = ev.clientY;
    if (drag && !drag.touch && Math.hypot(ev.clientX - drag.x0, ev.clientY - drag.y0) > 6) drag.moved = true;
    if (midDrag) {
      // pan so the map follows the pointer, whichever way the view is turned
      const k = view.cam.h / 900, ax = groundAxes(view.cam.yaw || 0);
      const dx = (ev.clientX - midDrag.x) * k, dy = (ev.clientY - midDrag.y) * k;
      view.cam.x -= ax.right.x * dx - ax.up.x * dy; view.cam.z -= ax.right.z * dx - ax.up.z * dy;
      midDrag.x = ev.clientX; midDrag.y = ev.clientY;
    }
  });
  on(window, 'pointermove', ev => { if (ev.pointerType === 'mouse') lastInput = 'mouse'; });
  on(canvas, 'mouseenter', () => { mouse.inside = true; });
  on(canvas, 'mouseleave', () => { mouse.inside = false; });
  on(document, 'mouseleave', () => { mouse.inside = false; });
  on(window, 'mouseup', ev => {
    if (ev.button === 1) midDrag = null;
    if (ev.button !== 0 || !drag || drag.touch) return;
    const d = drag; drag = null;
    if (d.moved) { boxSelect(d.x0, d.y0, ev.clientX, ev.clientY, d.shift); return; }
    const t = pick(ev.clientX, ev.clientY);
    const now = performance.now();
    if (t && t.id === lastClick.id && now - lastClick.t < 350 && t.side === me) selectType(t);
    else if (!t) { if (!d.shift) setSel([]); }
    else if (t.kind === 'moon') selectMoon(t);
    else if (d.shift && t.side === me && t.kind === 'ship') { if (sel.has(t.id)) sel.delete(t.id); else sel.add(t.id); setSel(selected()); }
    else setSel([t]);
    lastClick = { t: now, id: t ? t.id : 0 };
  });
  on(canvas, 'wheel', ev => { ev.preventDefault(); view.cam.h *= Math.exp(ev.deltaY * 0.0012); }, { passive: false });

  // ---------- touch on the 3D view ----------
  // Tap selects, or gives the smart order (move, attack, mine, help build, rally) when your units are selected.
  function tapAt(x, y, dbl) {
    if (mode) { modeAt(x, y, false); return; }
    const t = pick(x, y, 18);
    const now = performance.now();
    const units = mineSel();
    const ships = units.filter(u => u.kind === 'ship');
    if (t && t.side === me && dbl && t.id === lastClick.id && now - lastClick.t < 500) { selectType(t); lastClick = { t: 0, id: 0 }; return; }
    lastClick = { t: now, id: t ? t.id : 0 };
    const helpBuild = t && t.side === me && t.kind === 'station' && !t.built && ships.some(u => u.def.role === 'build');
    if (t && t.side === me && !helpBuild) { setSel([t]); audio.play('ui'); return; }
    if (units.length) {
      if (t && t.kind === 'moon' && !ships.some(u => u.def.role === 'mine')) { selectMoon(t); return; }
      if (t && t.side !== undefined && t.side !== me && !ships.some(u => u.def.weapons.length)) { setSel([t]); return; }
      rightClick(x, y, t); return;
    }
    if (!t) { setSel([]); return; }
    if (t.kind === 'moon') selectMoon(t); else setSel([t]);
  }
  // press and hold: look at something without ordering anyone, or clear the selection on open space
  function holdAt(x, y) {
    if (mode) { mode = null; buildCmd(); toast('Cancelled'); return; }
    const t = pick(x, y, 18);
    if (!t) { if (sel.size) { setSel([]); toast('Selection cleared'); } return; }
    if (t.kind === 'moon') selectMoon(t); else setSel([t]);
    view.marker(t.x, t.z, '#ffffff'); audio.play('ui');
  }
  const gest = createGestures({
    tap: (x, y, dbl) => tapAt(x, y, dbl),
    longPress: (x, y) => holdAt(x, y),
    pan: (x0, y0, x1, y1) => {
      const a = view.screenToGround(x0, y0), b = view.screenToGround(x1, y1);
      if (a && b) { view.cam.x += a.x - b.x; view.cam.z += a.z - b.z; }
    },
    pinch: ({ scale, rotate, x0, y0, x1, y1 }) => {
      const a = view.screenToGround(x0, y0), b = view.screenToGround(x1, y1);
      if (a && b) { view.cam.x += a.x - b.x; view.cam.z += a.z - b.z; }
      view.cam.h *= scale;
      if (rotate) { view.cam.yaw = (view.cam.yaw || 0) + rotate; yawReset = false; }
    },
    boxStart: (x, y) => { drag = { x0: x, y0: y, moved: false, shift: false, touch: true }; mouse.x = x; mouse.y = y; },
    boxMove: (x, y, moved) => { if (drag) { drag.moved = moved; mouse.x = x; mouse.y = y; } },
    boxEnd: (x0, y0, x1, y1, moved) => {
      drag = null; setBoxMode(false);
      if (moved) boxSelect(x0, y0, x1, y1, false); else tapAt(x0, y0, false);
    },
    boxCancel: () => { drag = null; }
  }, { boxMode: () => boxMode });
  const touchEv = (fn) => ev => {
    ev.preventDefault();
    lastInput = 'touch'; document.documentElement.classList.add('touch');
    const now = performance.now();
    for (const t of ev.changedTouches) fn(t, now);
  };
  on(canvas, 'touchstart', touchEv((t, now) => gest.start(t.identifier, t.clientX, t.clientY, now)), { passive: false });
  on(canvas, 'touchmove', touchEv((t, now) => gest.move(t.identifier, t.clientX, t.clientY, now)), { passive: false });
  on(canvas, 'touchend', touchEv((t, now) => gest.end(t.identifier, now)), { passive: false });
  on(canvas, 'touchcancel', touchEv(t => gest.cancel(t.identifier)), { passive: false });

  // touch toolbar: box select, select army, clear, cancel the current mode, and turn the view back to north
  function setBoxMode(v) { boxMode = v; $('tbBox').classList.toggle('on', v); }
  on($('tbBox'), 'click', () => { setBoxMode(!boxMode); if (boxMode) toast('Drag a box around the ships to select'); audio.play('ui'); });
  on($('tbArmy'), 'click', selectArmy);
  on($('tbClear'), 'click', () => { setSel([]); audio.play('ui'); });
  on($('tbCancel'), 'click', () => { mode = null; buildCmd(); audio.play('ui'); });
  on($('tbNorth'), 'click', () => { yawReset = true; audio.play('ui'); });
  canvas.tabIndex = 0;

  function jumpAlert() {
    if (lastAlert) { view.cam.x = lastAlert.x; view.cam.z = lastAlert.z; return; }
    const sb = sim.entities.find(e => e.side === me && e.type === 'starbase'); if (sb) { view.cam.x = sb.x; view.cam.z = sb.z; }
  }

  // ---------- keyboard ----------
  on(window, 'keydown', ev => {
    if (ev.target && (ev.target.tagName === 'INPUT')) return;
    const k = ev.key;
    if (k.startsWith('Arrow')) { keys.add(k); ev.preventDefault(); return; }
    if (k === 'Escape') { mode = null; buildCmd(); return; }
    if (/^[1-9]$/.test(k)) {
      if (ev.ctrlKey || ev.metaKey) { ev.preventDefault(); groups[k] = mineSel().map(e => e.id); toast('Group ' + k + ' saved'); return; }
      const g = (groups[k] || []).map(id => sim.byId.get(id)).filter(e => e && !e.dead);
      if (g.length) {
        setSel(g);
        const now = performance.now();
        if (lastGroupKey.k === k && now - lastGroupKey.t < 400) { view.cam.x = g[0].x; view.cam.z = g[0].z; }
        lastGroupKey = { k, t: now };
      }
      return;
    }
    if (k === ' ') { ev.preventDefault(); jumpAlert(); return; }
    if (k === '.') { nextIdle(); return; }
    if (k === 'p' || k === 'P') { ctx.togglePause(); return; }
    const up = k.toUpperCase();
    if (up === 'Q') { abilityKey(); return; }
    if (up === 'H') { stanceToggle(); return; }
    const btns = $('cmd')._btns || [];
    const b = btns.find(b => b.key === up);
    if (b) { ev.preventDefault(); b.act(); audio.play('ui'); }
  });
  on(window, 'keyup', ev => keys.delete(ev.key));
  on(window, 'blur', () => keys.clear());

  // ---------- per-frame ----------
  let slowT = 0;
  function frame(dt) {
    // camera scroll
    const sp = view.cam.h * 1.1 * dt;
    let sx = 0, sy = 0; // screen right / up
    if (keys.has('ArrowLeft')) sx--; if (keys.has('ArrowRight')) sx++;
    if (keys.has('ArrowUp')) sy++; if (keys.has('ArrowDown')) sy--;
    if (mouse.inside && !drag && !midDrag && lastInput === 'mouse' && document.hasFocus()) {
      const r = canvas.getBoundingClientRect(), m = 14;
      if (mouse.x < r.left + m) sx--; if (mouse.x > r.right - m) sx++;
      if (mouse.y < r.top + m) sy++; if (mouse.y > r.bottom - m) sy--;
    }
    if (sx || sy) {
      const ax = groundAxes(view.cam.yaw || 0);
      view.cam.x += (ax.right.x * sx + ax.up.x * sy) * sp; view.cam.z += (ax.right.z * sx + ax.up.z * sy) * sp;
    }
    // turn the view back to north after the compass button
    if (yawReset) {
      const y = Math.atan2(Math.sin(view.cam.yaw || 0), Math.cos(view.cam.yaw || 0));
      view.cam.yaw = Math.abs(y) < 0.01 ? 0 : y * (1 - Math.min(1, dt * 8));
      if (!view.cam.yaw) yawReset = false;
    }
    gest.poll(performance.now());
    // build ghost
    if (mode && mode.kind === 'build') {
      // with a mouse the ghost follows the pointer; on touch it sits mid-screen (or where the last tap missed)
      let p;
      if (lastInput === 'touch') { const r = canvas.getBoundingClientRect(); p = touchGhost || view.screenToGround(r.left + r.width / 2, r.top + r.height * 0.45); }
      else p = view.screenToGround(mouse.x, mouse.y);
      if (p) view.setGhost(mode.type, p.x, p.z, placementOK(sim, mode.type, Math.round(p.x), Math.round(p.z)) && canAfford(sim, me, TYPES[mode.type].cost));
    } else { view.setGhost(null); touchGhost = null; }
    canvas.style.cursor = mode ? 'crosshair' : 'default';
    // drop dead from selection
    for (const id of [...sel]) if (!sim.byId.has(id)) sel.delete(id);
    drawOverlay();
    slowT -= dt;
    if (slowT <= 0) { slowT = 0.15; renderTop(); renderSel(false); buildCmd(); drawMini(); renderGoals(); tutorialHighlight(); renderToolbar(); }
  }

  function renderToolbar() {
    $('tbCancel').hidden = !mode;
    $('tbNorth').hidden = Math.abs(Math.atan2(Math.sin(view.cam.yaw || 0), Math.cos(view.cam.yaw || 0))) < 0.02;
    const needle = $('tbNorth').firstElementChild;
    if (needle) needle.style.transform = `rotate(${((view.cam.yaw || 0) * 180 / Math.PI).toFixed(1)}deg)`;
    $('tbArmy').classList.toggle('off', !sim.entities.some(e => e.side === me && e.kind === 'ship' && e.def.weapons.length && selectable(e)));
  }

  // ---------- sim events relevant to the HUD ----------
  function onEvents(events) {
    for (const ev of events) {
      if (ev.side !== me && ev.e !== 'gameover') continue;
      if (ev.e === 'msg') toast(ev.text, 'good');
      else if (ev.e === 'alert') { toast(ev.text + (lastInput === 'touch' ? ' · tap to view' : ' (Space to view)'), 'bad', jumpAlert); audio.play('alert'); lastAlert = { x: ev.x, z: ev.z }; pings.push({ x: ev.x, z: ev.z, t: 3 }); }
      else if (ev.e === 'built') { const e = sim.byId.get(ev.id); if (e) toast(displayName(sim, e) + ' complete', 'good'); audio.play('built'); }
      else if (ev.e === 'spawned') { const e = sim.byId.get(ev.id); if (e && e.def.weapons.length) audio.play('built'); }
    }
  }

  // initial selection: the constructor
  const con = sim.entities.find(e => e.side === me && e.type === 'constructor');
  if (con) setSel([con]);
  renderGoals();

  renderToolbar();

  return { frame, onEvents, toast, cancelMode: () => { mode = null; }, destroy: () => { ac.abort(); hideTip(); } };
}
