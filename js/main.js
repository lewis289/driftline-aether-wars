import { createSim, step, FACTIONS } from './sim.js';
import { createView } from './render.js';
import { createUI, KEY_HELP } from './ui.js';
import { createAudio } from './audio.js';
import { createTutorial } from './tutorial.js';
import { iconFor, PALETTE } from './assets.js';

const $ = id => document.getElementById(id);
const audio = createAudio();
let choice = { faction: 'solari', opponent: 'random', difficulty: 'normal' };
let quality = 'high';
try { if (localStorage.getItem('driftline-quality') === 'low') quality = 'low'; } catch (e) { /* storage unavailable */ }
const fxLabel = () => { $('fxq').textContent = quality === 'high' ? 'FX high' : 'FX low'; };
try { const saved = JSON.parse(localStorage.getItem('driftline-setup') || 'null'); if (saved && FACTIONS[saved.faction]) choice = { ...choice, ...saved };
  if (choice.opponent !== 'random' && !FACTIONS[choice.opponent]) choice.opponent = 'random'; } catch (e) { /* storage unavailable */ }

// ---------- menu ----------
function renderMenu() {
  $('facs').innerHTML = Object.values(FACTIONS).map(f => `
    <button class="fac${choice.faction === f.id ? ' on' : ''}" data-f="${f.id}" style="color:${f.color}">
      <img alt="" src="${iconFor('warden', f.id, PALETTE[f.id].trim)}">
      <span><h3>${f.name}</h3><p>${f.blurb}</p></span></button>`).join('');
  $('facs').querySelectorAll('.fac').forEach(b => b.onclick = () => { choice.faction = b.dataset.f; renderMenu(); });
  $('opp').innerHTML = [['random', 'Random', '']].concat(Object.values(FACTIONS).map(f => [f.id, f.name.split(' ')[0], f.color]))
    .map(([id, nm, c]) => `<button data-o="${id}"${c ? ` style="color:${c}"` : ''}>${nm}</button>`).join('');
  if (choice.opponent === choice.faction) choice.opponent = 'random';
  $('opp').querySelectorAll('button').forEach(b => { b.disabled = b.dataset.o === choice.faction; b.classList.toggle('on', b.dataset.o === choice.opponent); b.onclick = () => { choice.opponent = b.dataset.o; renderMenu(); }; });
  $('diff').querySelectorAll('button').forEach(b => { b.classList.toggle('on', b.dataset.d === choice.difficulty); b.onclick = () => { choice.difficulty = b.dataset.d; renderMenu(); }; });
}
$('keys').innerHTML = KEY_HELP.map(([k, v]) => `<div><b>${k}</b>${v}</div>`).join('');
renderMenu();
$('load').style.display = 'none';
$('menu').style.display = 'flex';

let game = null;
$('start').onclick = () => {
  audio.init(); audio.play('ui');
  try { localStorage.setItem('driftline-setup', JSON.stringify(choice)); } catch (e) { /* ignore */ }
  $('menu').style.display = 'none';
  launch();
};
$('tutBtn').onclick = () => {
  audio.init(); audio.play('ui');
  try { localStorage.setItem('driftline-setup', JSON.stringify(choice)); } catch (e) { /* ignore */ }
  $('menu').style.display = 'none'; resetStart();
  launch({ tutorial: true });
};
function launch(opts = {}) {
  $('load').textContent = opts.tutorial ? 'Preparing the training run…' : 'Charting the system…'; $('load').style.display = 'flex';
  setTimeout(() => { try { startGame(opts); } finally { $('load').style.display = 'none'; } }, 40);
}
function toMenu() {
  if (game) { game.destroy(); game = null; }
  $('end').style.display = 'none'; $('tutEnd').style.display = 'none'; $('tut').style.display = 'none';
  resetStart(); renderMenu(); $('menu').style.display = 'flex';
}
$('again').onclick = toMenu;
$('tutMenu').onclick = toMenu;
$('tutPlay').onclick = () => { $('tutEnd').style.display = 'none'; audio.init(); launch(); };
fxLabel();
$('fxq').onclick = () => {
  quality = quality === 'high' ? 'low' : 'high'; fxLabel();
  try { localStorage.setItem('driftline-quality', quality); } catch (e) { /* ignore */ }
  if (game) game.view.setQuality(quality);
};
$('help').onclick = () => {
  if (!game) return;
  game.paused = true; $('pause').textContent = 'Resume';
  $('menu').style.display = 'flex';
  $('start').textContent = 'Back to battle';
  $('start').onclick = () => { $('menu').style.display = 'none'; game.paused = false; $('pause').textContent = 'Pause'; resetStart(); };
};
function resetStart() {
  $('start').textContent = 'Launch skirmish';
  $('start').onclick = () => { audio.init(); $('menu').style.display = 'none'; launch(); };
}
$('snd').onclick = () => { const m = audio.toggle(); $('snd').textContent = m ? 'Sound off' : 'Sound on'; };
$('pause').onclick = () => game && game.togglePause();
$('speed').onclick = () => { if (!game) return; game.speed = game.speed === 1 ? 2 : game.speed === 2 ? 3 : 1; $('speed').textContent = game.speed + 'x'; };

// ---------- game ----------
function startGame(opts = {}) {
  if (game) {
    game.destroy();
    const old = $('gl'), fresh = old.cloneNode(false); old.replaceWith(fresh);
  }
  // opponent: the faction picked, or a random one other than yours
  const others = Object.keys(FACTIONS).filter(f => f !== choice.faction);
  const ai = FACTIONS[choice.opponent] && choice.opponent !== choice.faction ? choice.opponent : others[Math.floor(Math.random() * others.length)];
  const tutorialRun = !!opts.tutorial;
  const sim = tutorialRun
    ? createSim({ playerFaction: choice.faction, aiFaction: choice.faction === 'vashkar' ? 'solari' : 'vashkar', difficulty: 'easy', tutorial: true })
    : createSim({ playerFaction: choice.faction, aiFaction: ai, difficulty: choice.difficulty });
  const me = 0;
  const canvas = $('gl');
  const view = createView(canvas, sim, me, { quality });
  const g = { sim, view, me, audio, paused: false, speed: 1, alive: true };
  view.onSlow = () => {
    if (quality !== 'high') return;
    quality = 'low'; fxLabel(); view.setQuality('low');
    try { localStorage.setItem('driftline-quality', 'low'); } catch (e) { /* ignore */ }
    ui.toast('Switched to lighter effects for smoother play. The FX button switches back.');
  };
  // training run: the step panel, camera hints and the finish screen
  let camGoal = null;
  if (tutorialRun) {
    const tut = createTutorial({ sim, view, me });
    g.tutorial = tut;
    const showStep = t => {
      const s = t.step();
      if (t.finished || !s) { $('tut').style.display = 'none'; return; }
      $('tut').style.display = '';
      $('tutN').textContent = `Training · step ${t.index + 1} of ${t.steps.length}`;
      $('tutT').textContent = s.title; $('tutX').textContent = s.text;
      $('tutNext').style.display = s.info ? '' : 'none';
      $('tutSkip').style.display = s.info ? 'none' : '';
      if (s.look) { const p = s.look(); camGoal = { x: p.x, z: p.z }; }
      if (t.index > 0) audio.play('built');
    };
    tut.onChange(showStep);
    $('tutNext').onclick = () => { audio.play('ui'); tut.next(); };
    $('tutSkip').onclick = () => { audio.play('ui'); tut.next(); };
    $('tutExit').onclick = () => { audio.play('ui'); toMenu(); };
    showStep(tut);
  } else $('tut').style.display = 'none';
  g.togglePause = () => { g.paused = !g.paused; $('pause').textContent = g.paused ? 'Resume' : 'Pause'; if (g.paused) ui.toast('Paused'); };
  const ui = createUI(g);
  document.documentElement.style.setProperty('--acc', FACTIONS[choice.faction].color);
  $('goal').style.display = tutorialRun ? 'none' : '';
  $('pause').textContent = 'Pause'; $('speed').textContent = '1x';

  const sound = (kind, x, z) => {
    const d = Math.hypot(x - view.cam.x, z - view.cam.z);
    const vol = Math.max(0, 1 - d / (view.cam.h * 1.6));
    audio.play(kind, vol);
  };
  const onResize = () => view.resize();
  window.addEventListener('resize', onResize); onResize();

  const STEP = 1 / 30;
  let acc = 0, last = performance.now(), endShown = false;
  function loop(now) {
    if (!g.alive) return;
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (!g.paused && !sim.over) {
      acc += dt * g.speed;
      let n = 0;
      while (acc >= STEP && n < 12) {
        for (const e of sim.entities) { e.px = e.x; e.pz = e.z; e.prot = e.rot; }
        step(sim, STEP); acc -= STEP; n++;
        if (sim.events.length) { view.consume(sim.events, sound); ui.onEvents(sim.events); sim.events.length = 0; }
      }
      if (n >= 12) acc = 0;
    }
    view.alpha = g.paused ? 1 : acc / STEP;
    if (g.tutorial && !g.paused) {
      g.tutorial.update(dt);
      const pr = g.tutorial.progress();
      $('tutP').style.width = ((pr ?? 0) * 100).toFixed(0) + '%';
      $('tutBar').style.display = pr === null ? 'none' : '';
    }
    if (camGoal) {
      const k = Math.min(1, dt * 2.5);
      view.cam.x += (camGoal.x - view.cam.x) * k; view.cam.z += (camGoal.z - view.cam.z) * k;
      if (Math.hypot(camGoal.x - view.cam.x, camGoal.z - view.cam.z) < 30) camGoal = null;
    }
    ui.frame(dt);
    view.frame(dt);
    if (sim.over && !endShown) {
      endShown = true;
      setTimeout(() => { if (!g.alive) return; if (g.tutorial && sim.winner === me) { $('tut').style.display = 'none'; $('tutEnd').style.display = 'flex'; audio.play('built'); } else showEnd(sim, me); }, 2500);
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
  g.destroy = () => { g.alive = false; ui.destroy(); window.removeEventListener('resize', onResize); view.dispose(); try { view.renderer.forceContextLoss && view.renderer.forceContextLoss(); } catch (e) { /* ignore */ } };
  game = g;
  window.__game = g;
}

function showEnd(sim, me) {
  const win = sim.winner === me;
  $('endT').textContent = win ? 'Victory' : 'Defeat';
  $('endT').style.color = win ? 'var(--acc)' : 'var(--bad)';
  const m = Math.floor(sim.time / 60), s = Math.floor(sim.time % 60);
  $('endS').textContent = (win ? 'The enemy fleet is broken. ' : 'Your last station has fallen. ') + `Battle time ${m}:${String(s).padStart(2, '0')}.`;
  const rows = [['Aether mined', 'mined'], ['Ships and stations built', 'built'], ['Enemies destroyed', 'killed'], ['Losses', 'lost']];
  $('endTab').innerHTML = `<tr><td></td><td>You</td><td>Enemy</td></tr>` + rows.map(([l, k]) => `<tr><td>${l}</td><td>${Math.round(sim.sides[me].stats[k]).toLocaleString()}</td><td>${Math.round(sim.sides[1 - me].stats[k]).toLocaleString()}</td></tr>`).join('');
  $('end').style.display = 'flex';
}
