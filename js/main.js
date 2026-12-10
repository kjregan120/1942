// Wires the pieces together: game logic, renderer, input, sound and the HTML screens.
// To try a 3D renderer later, swap Renderer2D for one with the same resize/render/onEvent methods.
import { W, H, DT } from './core/config.js';
import { Game } from './core/game.js';
import { Renderer2D } from './render2d/renderer.js';
import { Input } from './input/input.js';
import { Sound } from './audio/sound.js';
import stage1 from './levels/stage1.js';

const $ = id => document.getElementById(id);
const screen = $('screen'), wrap = $('wrap'), canvas = $('cv');
const HI_KEY = 'coral-squadron-hi', MUTE_KEY = 'coral-squadron-muted';
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } },
};
const fmt = n => Math.round(n).toLocaleString('en-US');
const ACTIVE = ['takeoff', 'play', 'landing'];

const game = new Game(stage1, (Math.random() * 2 ** 31) | 0);
game.hi = store.get(HI_KEY, 20000);
window.coral = { game }; // handy for debugging in the browser console
const renderer = new Renderer2D(canvas);
const input = new Input(screen);
const sound = new Sound();
sound.muted = store.get(MUTE_KEY, false);
$('btnMute').setAttribute('aria-pressed', String(sound.muted));
if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');

// ---------- layout ----------
// The game always fills the window. The W x H play area stays centred at full height
// (or full width on tall phones), and the renderer fills the margins with sea.
function fit() {
  const r = wrap.getBoundingClientRect();
  const w = Math.max(100, Math.floor(r.width)), h = Math.max(160, Math.floor(r.height));
  // Keep the canvas under about 4.5 million pixels so big monitors stay smooth.
  const dpr = Math.min(2, window.devicePixelRatio || 1, Math.sqrt(4.5e6 / (w * h)));
  input.unitsPerPx = renderer.resize(w, h, dpr);
  screen.style.setProperty('--pfw', Math.round(W / input.unitsPerPx) + 'px'); // play area width, for the HUD
}
new ResizeObserver(fit).observe(wrap);
fit();

// Full screen: the browser's own full screen, which also hides its toolbars.
// Some pages (such as an embedded frame) are not allowed to use it; the game already fills the window there.
const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
async function toggleFull() {
  try {
    if (fsEl()) await (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    else {
      const el = document.documentElement, req = el.requestFullscreen || el.webkitRequestFullscreen;
      if (!req) throw new Error('unsupported');
      await req.call(el, { navigationUI: 'hide' });
    }
  } catch {
    banner('Full screen', 'Not available here: the game already fills this window');
  }
}
const onFsChange = () => $('btnFull').setAttribute('aria-pressed', String(!!fsEl()));
document.addEventListener('fullscreenchange', onFsChange);
document.addEventListener('webkitfullscreenchange', onFsChange);

// ---------- screens ----------
const ov = { title: $('ovTitle'), pause: $('ovPause'), tally: $('ovTally'), over: $('ovOver') };
let paused = false;
function show(name) {
  for (const [k, el] of Object.entries(ov)) el.classList.toggle('show', k === name);
  const btn = name && ov[name].querySelector('.btn');
  if (btn && !document.body.classList.contains('touch')) btn.focus({ preventScroll: true });
}
function start() {
  sound.init();
  game.newRun();
  paused = false;
  sound.suspend(false);
  show(null);
}
function setPaused(p) {
  if (!ACTIVE.includes(game.state) || p === paused) return;
  paused = p;
  show(p ? 'pause' : null);
  sound.suspend(p);
}
function toTitle() {
  paused = false;
  sound.suspend(false);
  sound.musicOn = false;
  game.toTitle();
  $('titleHi').textContent = fmt(game.hi);
  show('title');
}
function nextStage() { if (game.state === 'tally') { game.nextStage(); show(null); } }
function rows(el, list) {
  el.innerHTML = '';
  for (const [label, value, cls] of list) {
    const dt = document.createElement('dt'), dd = document.createElement('dd');
    dt.textContent = label; dd.textContent = value;
    if (cls) { dt.className = cls; dd.className = cls; }
    el.append(dt, dd);
  }
}
let runHiStart = game.hi;

$('btnStart').onclick = () => { runHiStart = game.hi; start(); };
$('btnRetry').onclick = () => { runHiStart = game.hi; start(); };
$('btnResume').onclick = () => setPaused(false);
$('btnQuit').onclick = toTitle;
$('btnMenu').onclick = toTitle;
$('btnNext').onclick = nextStage;
$('btnPause').onclick = () => setPaused(!paused);
$('btnMute').onclick = () => toggleMute();
$('btnFull').onclick = () => toggleFull();
$('btnStartFull').onclick = () => { if (!fsEl()) toggleFull(); runHiStart = game.hi; start(); };
for (const [id, action] of [['btnBomb', 'bomb'], ['btnRoll', 'roll']]) {
  $(id).addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); input.press(action); });
}
function toggleMute() {
  sound.setMuted(!sound.muted);
  store.set(MUTE_KEY, sound.muted);
  $('btnMute').setAttribute('aria-pressed', String(sound.muted));
}

addEventListener('keydown', e => {
  if (e.repeat) return;
  if (e.code === 'KeyM') toggleMute();
  else if (e.code === 'KeyF') toggleFull();
  else if (e.code === 'KeyP' || e.code === 'Escape') setPaused(!paused);
  else if (e.code === 'Enter' || e.code === 'NumpadEnter') {
    if (e.target.closest && e.target.closest('button')) return;
    if (game.state === 'title') { runHiStart = game.hi; start(); }
    else if (ov.tally.classList.contains('show')) nextStage();
    else if (ov.over.classList.contains('show')) { runHiStart = game.hi; start(); }
  }
});
document.addEventListener('visibilitychange', () => { if (document.hidden) setPaused(true); });

// ---------- game events that touch the page ----------
let bannerTimer = 0;
function banner(text, sub, warn) {
  const el = $('banner');
  el.querySelector('b').textContent = text;
  el.querySelector('span').textContent = sub || '';
  el.querySelector('span').style.display = sub ? '' : 'none';
  el.classList.remove('show');
  el.classList.toggle('warn', !!warn);
  void el.offsetWidth;
  el.classList.add('show');
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => el.classList.remove('show'), 2500);
}

function onEvent(e) {
  renderer.onEvent(e);
  sound.onEvent(e);
  switch (e.type) {
    case 'banner': banner(e.text, e.sub, e.warn); break;
    case 'stage-clear': {
      store.set(HI_KEY, game.hi);
      const t = e.tally;
      $('tallyTitle').textContent = `Stage ${t.stage} clear`;
      rows($('tallyRows'), [
        ['Planes downed', fmt(t.kills)],
        ['Accuracy', t.acc + '%'],
        ['Gold squadrons', fmt(t.squads)],
        ['Stage bonus', fmt(t.clear)],
        ['Accuracy bonus', fmt(t.accB)],
        ['No-miss bonus', fmt(t.noMiss)],
        ['Total bonus', fmt(t.total), 'total'],
      ]);
      setTimeout(() => { if (game.state === 'tally') show('tally'); }, 500);
      break;
    }
    case 'gameover':
      store.set(HI_KEY, game.hi);
      rows($('overRows'), [['Score', fmt(game.score)], ['Reached stage', String(game.stage)], ['Best', fmt(game.hi), 'total']]);
      $('newHi').classList.toggle('show', game.score > runHiStart);
      setTimeout(() => { if (game.state === 'gameover') show('over'); }, 1600);
      break;
  }
}

// ---------- HUD ----------
const cache = {};
function set(id, v) { v = String(v); if (cache[id] !== v) { cache[id] = v; $(id).textContent = v; } }
const bossFill = $('bossbar').firstElementChild;
const bombNum = $('btnBomb').querySelector('b'), rollNum = $('btnRoll').querySelector('b');
function hud() {
  set('score', fmt(game.score));
  set('hi', fmt(game.hi));
  set('mult', game.mult > 1 ? 'x' + game.mult : '');
  set('bombs', game.bombs);
  set('rolls', game.rolls);
  if (cache.bn !== game.bombs) { cache.bn = game.bombs; bombNum.textContent = game.bombs; }
  if (cache.rn !== game.rolls) { cache.rn = game.rolls; rollNum.textContent = game.rolls; }
  const lives = Math.max(0, game.lives);
  if (cache.lives !== lives) { cache.lives = lives; $('lives').innerHTML = '<i></i>'.repeat(lives); }
  const b = game.boss;
  const bossOn = !!(b && b.alive && !b.armored);
  if (cache.boss !== bossOn) { cache.boss = bossOn; $('bossbar').classList.toggle('show', bossOn); }
  if (bossOn) bossFill.style.width = Math.max(0, (b.hp / b.maxHp) * 100).toFixed(1) + '%';
  const playing = ACTIVE.includes(game.state) || game.state === 'tally' || game.state === 'gameover';
  if (cache.playing !== playing) { cache.playing = playing; screen.classList.toggle('playing', playing); }
}

// ---------- loop: fixed-step simulation, interpolated drawing ----------
$('titleHi').textContent = fmt(game.hi);
const pend = { mx: 0, my: 0, dx: 0, dy: 0, fire: false, roll: false, bomb: false };
let last = performance.now(), acc = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const it = input.read();
  if (it.start) {
    if (ACTIVE.includes(game.state)) setPaused(!paused);
    else if (game.state === 'title') { runHiStart = game.hi; start(); }
  }
  pend.mx = it.mx; pend.my = it.my; pend.fire = it.fire;
  pend.dx += it.dx; pend.dy += it.dy;
  pend.roll = pend.roll || it.roll; pend.bomb = pend.bomb || it.bomb;

  if (!paused) {
    acc += dt;
    let n = 0;
    while (acc >= DT && n < 6) {
      game.update(DT, pend);
      pend.dx = pend.dy = 0; pend.roll = pend.bomb = false;
      for (const e of game.events.splice(0)) onEvent(e);
      acc -= DT; n++;
    }
    if (n === 6) acc = 0;
  } else {
    pend.dx = pend.dy = 0; pend.roll = pend.bomb = false;
  }
  renderer.render(game, paused ? 1 : acc / DT, paused ? 0 : dt);
  hud();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
