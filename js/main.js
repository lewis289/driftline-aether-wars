import { createSim, step, FACTIONS } from './sim.js';
import { createView } from './render.js';
import { createUI, KEY_HELP } from './ui.js';
import { createAudio } from './audio.js';
import { iconFor, PALETTE } from './assets.js';

const $ = id => document.getElementById(id);
const audio = createAudio();
let choice = { faction: 'solari', opponent: 'random', difficulty: 'normal' };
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
function launch() {
  $('load').textContent = 'Charting the system…'; $('load').style.display = 'flex';
  setTimeout(() => { try { startGame(); } finally { $('load').style.display = 'none'; } }, 40);
}
$('again').onclick = () => { $('end').style.display = 'none'; $('menu').style.display = 'flex'; renderMenu(); };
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
function startGame() {
  if (game) {
    game.destroy();
    const old = $('gl'), fresh = old.cloneNode(false); old.replaceWith(fresh);
  }
  // opponent: the faction picked, or a random one other than yours
  const others = Object.keys(FACTIONS).filter(f => f !== choice.faction);
  const ai = FACTIONS[choice.opponent] && choice.opponent !== choice.faction ? choice.opponent : others[Math.floor(Math.random() * others.length)];
  const sim = createSim({ playerFaction: choice.faction, aiFaction: ai, difficulty: choice.difficulty });
  const me = 0;
  const canvas = $('gl');
  const view = createView(canvas, sim, me);
  const g = { sim, view, me, audio, paused: false, speed: 1, alive: true };
  g.togglePause = () => { g.paused = !g.paused; $('pause').textContent = g.paused ? 'Resume' : 'Pause'; if (g.paused) ui.toast('Paused'); };
  const ui = createUI(g);
  document.documentElement.style.setProperty('--acc', FACTIONS[choice.faction].color);
  $('goal').style.display = '';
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
    ui.frame(dt);
    view.frame(dt);
    if (sim.over && !endShown) { endShown = true; setTimeout(() => showEnd(sim, me), 2500); }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
  g.destroy = () => { g.alive = false; ui.destroy(); window.removeEventListener('resize', onResize); view.renderer.dispose(); try { view.renderer.forceContextLoss && view.renderer.forceContextLoss(); } catch (e) { /* ignore */ } };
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
