// Game rules and simulation. This module never draws or plays sound: it updates plain data
// objects and announces what happened through this.events. Any renderer (2D now, 3D later)
// and the audio module read the state and react to the events.
import { W, H, SCROLL } from './config.js';
import { makeRng } from './rng.js';
import { getPath, pathAt } from './paths.js';

export const KINDS = {
  player: { r: 1.8 },
  fighter: { r: 3.4, hp: 1, score: 100, speed: 44, air: true },
  diver: { r: 3.6, hp: 3, score: 150, speed: 30, air: true },
  bomber: { r: 7, rx: 10, ry: 5, hp: 18, score: 600, air: true },
  gunboat: { r: 4.8, hp: 7, score: 300, air: false },
  boss: { r: 15, rx: 23, ry: 10, hp: 240, score: 10000, air: true },
};

const DROPS = ['P', 'W', 'P', 'S', 'B', 'P'];
// [x offset, angle in degrees] for each bullet, by power level
const SHOTS = [
  [[-1.6, 0], [1.6, 0]],
  [[-1.6, 0], [1.6, 0], [-3, -6], [3, 6]],
  [[-1.6, 0], [1.6, 0], [-3, -6], [3, 6], [-4, -14], [4, 14]],
  [[-1.6, 0], [1.6, 0], [-3, -6], [3, 6], [-4, -14], [4, 14]],
];
const PLAYER_SPEED = 72, BULLET_SPEED = 170, ROLL_TIME = 0.95;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ease = t => t * t * (3 - 2 * t);
const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));

export class Game {
  constructor(level, seed = 1) {
    this.level = level;
    this.rng = makeRng(seed);
    this.nextId = 1;
    this.events = [];
    this.hi = 0;
    this.state = 'title';
    this.stateT = 0;
    this.t = 0;
    this.dist = 0;
    this.prevDist = 0;
    this.scroll = SCROLL;
    this.diff = 1; this.mirror = false; this.stageT = 0;
    this.clearWorld();
    this.resetRun();
  }

  emit(type, data = {}) { this.events.push({ type, ...data }); }

  clearWorld() {
    this.enemies = []; this.pbullets = []; this.ebullets = []; this.pickups = []; this.props = [];
    this.timers = []; this.wing = []; this.forms = new Map();
    this.player = null; this.boss = null; this.carrier = null; this.bossActive = false;
  }

  resetRun() {
    this.score = 0; this.lives = 3; this.stage = 1; this.power = 0; this.bombs = 2; this.rolls = 3;
    this.shield = 0; this.chain = 0; this.chainT = 0; this.mult = 1; this.redCount = 0; this.wingmen = false;
  }

  newRun() { this.clearWorld(); this.resetRun(); this.startStage(); }
  toTitle() { this.clearWorld(); this.state = 'title'; this.stateT = 0; this.scroll = SCROLL; this.attractT = 0.6; }
  nextStage() { this.stage++; this.startStage(); }

  ent(kind, x, y, extra) {
    const k = KINDS[kind] || {};
    return Object.assign({
      id: this.nextId++, kind, x, y, z: 1, px: x, py: y, heading: 0, bank: 0,
      r: k.r || 2, rx: k.rx, ry: k.ry, hp: k.hp || 1, maxHp: k.hp || 1,
      flash: 0, t: 0, alive: true, active: true, wait: 0,
    }, extra);
  }

  startStage() {
    this.clearWorld();
    this.diff = 1 + 0.3 * (this.stage - 1);
    this.mirror = this.stage % 2 === 0;
    this.state = 'takeoff'; this.stateT = 0; this.stageT = 0; this.tlIdx = 0;
    this.rolls = 3; this.scroll = 0;
    this.stats = { kills: 0, shots: 0, hits: 0, squads: 0, deaths: 0 };
    this.carrier = this.ent('carrier', 50, 74, { z: 0 });
    this.props.push(this.carrier);
    this.player = this.ent('player', 50, 44, { z: 0, rollT: 0, invuln: 0, cool: 0, dead: false, respawnT: 0, localY: -30 });
    if (this.wingmen) this.makeWing();
    this.emit('banner', { text: `Stage ${this.stage}`, sub: this.level.name });
    this.emit('takeoff');
  }

  makeWing() {
    const p = this.player;
    this.wing = [-1, 1].map(s => this.ent('wing', p.x + s * 9, p.y - 3, { side: s, z: p.z }));
  }

  // ---------- main step ----------
  update(dt, input) {
    this.prevDist = this.dist;
    for (const list of [this.enemies, this.pbullets, this.ebullets, this.pickups, this.props, this.wing]) {
      for (const e of list) { e.px = e.x; e.py = e.y; }
    }
    if (this.player) { this.player.px = this.player.x; this.player.py = this.player.y; }
    this.t += dt; this.stateT += dt;

    switch (this.state) {
      case 'title': this.scroll = SCROLL; this.updateAttract(dt); break;
      case 'takeoff': this.updateTakeoff(dt); break;
      case 'play': this.updatePlayer(dt, input); this.updateTimeline(dt); break;
      case 'landing': this.updateLanding(dt); break;
      case 'tally': this.scroll = 0; break;
      case 'gameover': this.scroll += (SCROLL * 0.6 - this.scroll) * Math.min(1, dt); break;
    }

    this.dist += this.scroll * dt;
    this.updateTimers(dt);
    this.updateEnemies(dt);
    this.updateBullets(dt);
    this.updatePickups(dt);
    this.updateProps(dt);
    this.updateWing(dt);
    if (this.state === 'play') this.collide();
    if (this.chainT > 0 && (this.chainT -= dt) <= 0) { this.chain = 0; this.mult = 1; }
    if (this.score > this.hi) this.hi = this.score;
  }

  // Attract mode: on the title screen, squadrons fly past behind the logo. With no player,
  // they never shoot (shootAt needs a target) and nothing collides.
  updateAttract(dt) {
    if ((this.attractT = (this.attractT ?? 0.6) - dt) > 0) return;
    const r = this.rng();
    if (r < 0.15) {
      this.attractT = 5;
      this.spawn({ k: 'bomber', x: 20 + this.rng() * 60 });
    } else {
      this.attractT = 2.6 + this.rng() * 1.6;
      const paths = ['swoop', 'zig', 'loop', 'cross', 'hook', 'dive', 'sweep'];
      this.spawn({ k: 'fighter', path: paths[Math.floor(this.rng() * paths.length)], n: 4 + Math.floor(this.rng() * 3), red: this.rng() < 0.25, m: this.rng() < 0.5 });
    }
  }

  // ---------- carrier takeoff and landing ----------
  updateTakeoff(dt) {
    const p = this.player, c = this.carrier, T = this.stateT;
    if (T < 1.2) {
      this.scroll = 0; p.localY = -30;
    } else if (T < 3.2) {
      if (!p.launched) { p.launched = true; this.emit('launch', { x: p.x, y: p.y }); }
      const u = (T - 1.2) / 2;
      this.scroll = SCROLL * ease(u);
      p.localY = -30 + 76 * u * u;
      p.z = u > 0.7 ? ((u - 0.7) / 0.3) * 0.7 : 0;
      if (u > 0.7 && !p.lifted) { p.lifted = true; this.emit('liftoff', { x: p.x, y: p.y }); }
    }
    if (T < 3.2) {
      p.y = c.y + p.localY; p.x = c.x;
    } else {
      this.scroll = SCROLL;
      const k = Math.min(1, dt * 3);
      p.y += (50 - p.y) * k;
      p.z += (1 - p.z) * k;
      if (T >= 4.4) { this.state = 'play'; this.stateT = 0; p.z = 1; this.emit('go'); }
    }
  }

  startLanding() {
    if (this.state !== 'play') return;
    const p = this.player;
    if (p.dead) {
      if (this.lives <= 0) return;
      p.dead = false; p.x = p.px = 50; p.y = p.py = 24;
    }
    p.rollT = 0; p.bank = 0; p.invuln = 99;
    this.state = 'landing'; this.stateT = 0; this.landPhase = 0;
    this.ebullets.length = 0;
    this.carrier = this.ent('carrier', 50, H + 56, { z: 0 });
    this.props.push(this.carrier);
    this.emit('banner', { text: 'Stage clear', sub: 'Returning to the carrier' });
  }

  updateLanding(dt) {
    const p = this.player, c = this.carrier, STOP = 68;
    const rem = c.y - STOP;
    const want = rem > 0 ? clamp(rem * 1.3, 1.5, 30) : 0;
    this.scroll += (want - this.scroll) * Math.min(1, dt * 3);
    if (this.scroll * dt > rem) this.scroll = Math.max(0, rem / dt);
    p.bank += (0 - p.bank) * Math.min(1, dt * 6);

    if (this.landPhase === 0) {
      const k = Math.min(1, dt * 1.8);
      p.x += (50 - p.x) * k; p.y += (60 - p.y) * k; p.z += (1 - p.z) * k;
      const ready = Math.abs(p.x - 50) < 2 && Math.abs(p.y - 60) < 3;
      if (ready && c.y - 44 <= p.y + 1) {
        this.landPhase = 1;
        p.localY = p.y - c.y;
        p.vRel = Math.max(this.scroll, 6);
        const stopAt = clamp(Math.max(-4, p.localY + 14), p.localY + 4, 40);
        p.decel = (p.vRel * p.vRel) / (2 * (stopAt - p.localY));
        p.parkT = 0;
      }
    } else {
      p.vRel = Math.max(0, p.vRel - p.decel * dt);
      p.localY += p.vRel * dt;
      p.z = Math.max(0, p.z - dt / 0.9);
      if (p.z === 0 && !p.touched) { p.touched = true; this.emit('touchdown', { x: p.x, y: p.y }); }
      p.y = c.y + p.localY;
      p.x += (c.x - p.x) * Math.min(1, dt * 4);
      if (p.vRel === 0 && this.scroll < 0.01 && p.z === 0 && (p.parkT += dt) > 1.2) this.finishStage();
    }
  }

  finishStage() {
    const s = this.stats, acc = s.shots ? s.hits / s.shots : 0;
    const clear = 3000 + 2000 * this.stage;
    const noMiss = s.deaths === 0 ? 10000 : 0;
    const accB = Math.round(acc * 100) * 100;
    const total = clear + noMiss + accB;
    this.score += total;
    this.tally = { stage: this.stage, kills: s.kills, acc: Math.round(acc * 100), squads: s.squads, clear, noMiss, accB, total };
    this.state = 'tally'; this.stateT = 0;
    this.emit('stage-clear', { tally: this.tally });
  }

  // ---------- player ----------
  updatePlayer(dt, inp) {
    const p = this.player;
    if (p.dead) {
      if ((p.respawnT -= dt) <= 0) {
        if (this.lives <= 0) {
          this.state = 'gameover'; this.stateT = 0;
          this.emit('gameover', { score: this.score });
        } else {
          p.dead = false; p.x = p.px = 50; p.y = p.py = 24; p.invuln = 2.6; p.rollT = 0; p.z = 1; p.bank = 0;
          this.rolls = Math.max(this.rolls, 2); this.bombs = Math.max(this.bombs, 2);
          this.emit('respawn', { x: p.x, y: p.y });
        }
      }
      return;
    }
    const mx = inp.mx || 0, my = inp.my || 0;
    p.x = clamp(p.x + mx * PLAYER_SPEED * dt + (inp.dx || 0), 5, W - 5);
    p.y = clamp(p.y + my * PLAYER_SPEED * dt + (inp.dy || 0), 8, H - 22);
    const lat = clamp((p.x - p.px) / dt / PLAYER_SPEED, -1, 1);
    p.invuln -= dt; p.cool -= dt;
    if (this.shield > 0) this.shield = Math.max(0, this.shield - dt);

    if (inp.roll && this.rolls > 0 && p.rollT <= 0) {
      p.rollT = ROLL_TIME; p.rollDir = lat < -0.1 ? -1 : 1; this.rolls--;
      this.emit('roll', { x: p.x, y: p.y });
    }
    if (p.rollT > 0) {
      p.rollT -= dt;
      const u = 1 - Math.max(0, p.rollT) / ROLL_TIME;
      p.z = 1 + 0.7 * Math.sin(Math.PI * u);
      p.bank = Math.PI * 2 * ease(u) * p.rollDir;
      if (p.rollT <= 0) { p.bank = 0; p.z = 1; }
    } else {
      p.z = 1;
      p.bank += (lat * 0.6 - p.bank) * Math.min(1, dt * 10);
    }
    if (inp.bomb && this.bombs > 0) this.dropBomb();
    if (inp.fire && p.rollT <= 0 && p.cool <= 0) this.fire();
  }

  fire() {
    const p = this.player, pat = SHOTS[this.power];
    p.cool = this.power >= 3 ? 0.075 : 0.1;
    for (const [ox, deg] of pat) this.addPB(p.x + ox, p.y + 4, deg, false);
    for (const w of this.wing) this.addPB(w.x, w.y + 3, 0, true);
    this.stats.shots += pat.length + this.wing.length;
    this.emit('shoot');
  }

  addPB(x, y, deg, small) {
    const a = (deg * Math.PI) / 180;
    this.pbullets.push({ x, y, px: x, py: y, vx: Math.sin(a) * BULLET_SPEED, vy: Math.cos(a) * BULLET_SPEED, heading: a, dmg: 1, small });
  }

  dropBomb() {
    const p = this.player;
    this.bombs--;
    p.invuln = Math.max(p.invuln, 1.2);
    this.emit('bomb', { x: p.x, y: p.y });
    for (const b of this.ebullets) this.emit('cancel', { x: b.x, y: b.y });
    this.ebullets.length = 0;
    for (const e of this.enemies) {
      if (e.alive && e.active && !e.armored && e.y < H + 4 && e.y > -4) this.damage(e, 24);
    }
  }

  // ---------- enemies ----------
  updateTimeline(dt) {
    if (this.bossActive) return;
    this.stageT += dt;
    const tl = this.level.timeline;
    while (this.tlIdx < tl.length && tl[this.tlIdx].t <= this.stageT) this.spawn(tl[this.tlIdx++]);
  }

  spawn(ev) {
    const mir = !!ev.m !== this.mirror;
    const mx = x => (mir ? W - x : x);
    switch (ev.k) {
      case 'fighter': {
        const form = this.nextId++, n = ev.n || 5;
        this.forms.set(form, { total: n, killed: 0, red: !!ev.red });
        const path = getPath(ev.path, mir);
        for (let i = 0; i < n; i++) {
          this.enemies.push(this.ent('fighter', -99, -99, {
            path, d: -i * (ev.gap || 8), form, red: !!ev.red, active: false, heading: Math.PI, fireT: 1 + this.rng() * 3,
          }));
        }
        break;
      }
      case 'diver':
        (ev.xs || [50]).forEach((x, i) => this.enemies.push(this.ent('diver', mx(x), H + 8, {
          heading: Math.PI, speed: KINDS.diver.speed, wait: i * 0.35, active: false, phase: 0,
        })));
        break;
      case 'bomber': {
        const hp = Math.round(KINDS.bomber.hp * this.diff);
        this.enemies.push(this.ent('bomber', mx(ev.x), H + 12, { heading: Math.PI, fireT: 1.5, hp, maxHp: hp }));
        break;
      }
      case 'gunboat':
        this.enemies.push(this.ent('gunboat', mx(ev.x), H + 10, {
          z: 0, heading: ((mir ? -1 : 1) * (ev.h || 180) * Math.PI) / 180, aim: Math.PI, fireT: 1.5,
        }));
        break;
      case 'boss':
        this.bossActive = true;
        this.emit('banner', { text: 'Warning', sub: 'Heavy bomber inbound', warn: true });
        this.after(2.6, () => {
          if (this.state !== 'play') return;
          const hp = Math.round(KINDS.boss.hp * this.diff);
          this.boss = this.ent('boss', 50, H + 30, { heading: Math.PI, hp, maxHp: hp, armored: true, bt: 0, a: 0, fA: 1, fB: 0, fC: 3, phase: 1, escort: 0 });
          this.enemies.push(this.boss);
          this.emit('boss');
        });
        break;
    }
  }

  turn(e, target, dt, rate) {
    const d = wrapAngle(target - e.heading);
    e.heading = wrapAngle(e.heading + clamp(d, -rate * dt, rate * dt));
  }

  updateEnemies(dt) {
    // Enemy fire eases in over the first minute of each stage.
    const p = this.player, d = (this.diff || 1) * Math.min(1, 0.55 + (this.stageT || 0) / 60);
    for (const e of this.enemies) {
      if (!e.alive) continue;
      e.flash -= dt;
      if (e.wait > 0) { e.wait -= dt; continue; }
      e.t += dt;
      switch (e.kind) {
        case 'fighter': {
          e.d += KINDS.fighter.speed * (0.9 + 0.1 * d) * dt;
          if (e.d < 0) continue;
          const q = pathAt(e.path, e.d);
          if (!q) { e.alive = false; continue; }
          if (!e.active) { e.active = true; e.px = q.x; e.py = q.y; e.heading = Math.atan2(q.dx, q.dy); }
          e.x = q.x; e.y = q.y;
          this.turn(e, Math.atan2(q.dx, q.dy), dt, 10);
          if ((e.fireT -= dt) <= 0) {
            e.fireT = (2.6 + this.rng() * 2.5) / d;
            if (e.y > 50 && e.y < H - 6) this.shootAt(e, 1, 0);
          }
          break;
        }
        case 'diver': {
          e.active = true;
          if (e.phase === 0 && (e.t > 0.9 || (p && e.y < p.y + 55))) {
            e.phase = 1; e.ph = 0;
            if (e.y < H - 8) this.shootAt(e, 1, 0);
          }
          if (e.phase === 1) {
            e.ph += dt;
            if (p && !p.dead) this.turn(e, Math.atan2(p.x - e.x, p.y - e.y), dt, 2.4);
            e.speed = Math.min(62, e.speed + 30 * dt);
            if (e.ph > 1.3) e.phase = 2;
          }
          e.x += Math.sin(e.heading) * e.speed * dt;
          e.y += Math.cos(e.heading) * e.speed * dt;
          if (e.t > 1 && (e.y < -12 || e.y > H + 14 || e.x < -12 || e.x > W + 12)) e.alive = false;
          break;
        }
        case 'bomber':
          e.y -= 8.5 * dt;
          e.x += Math.sin(e.t * 0.7) * 3 * dt;
          if ((e.fireT -= dt) <= 0) {
            e.fireT = 1.9 / d;
            if (e.y < H - 8 && e.y > 30) this.shootAt(e, 3, 16, 0.9);
          }
          if (e.y < -20) e.alive = false;
          break;
        case 'gunboat':
          e.x += Math.sin(e.heading) * 3 * dt;
          e.y += Math.cos(e.heading) * 3 * dt - this.scroll * dt;
          if (p && !p.dead) e.aim = Math.atan2(p.x - e.x, p.y - e.y);
          if ((e.fireT -= dt) <= 0) {
            e.fireT = (2 + this.rng()) / d;
            if (e.y < H - 10 && e.y > 30 && this.state === 'play') this.shootAt(e, 1, 0, 0.85);
          }
          if (e.y < -20) e.alive = false;
          break;
        case 'boss':
          this.updateBoss(e, dt);
          break;
      }
    }
    this.enemies = this.enemies.filter(e => e.alive);
  }

  updateBoss(e, dt) {
    e.bt += dt;
    if (e.armored) {
      e.y -= 14 * dt;
      if (e.y <= 118) { e.y = 118; e.armored = false; e.bt = 0; this.emit('boss-fight'); }
      return;
    }
    const d = this.diff, frac = e.hp / e.maxHp;
    e.x = 50 + 26 * Math.sin(e.bt * 0.42);
    e.y = 118 + 5 * Math.sin(e.bt * 0.9);
    const phase = frac > 0.66 ? 1 : frac > 0.33 ? 2 : 3;
    if (phase !== e.phase) { e.phase = phase; this.emit('boss-phase', { phase }); }
    e.fA -= dt; e.fB -= dt; e.fC -= dt;
    if (e.fA <= 0) {
      e.fA = (phase === 3 ? 0.9 : 1.3) / d;
      this.shootAt(e, phase === 1 ? 5 : 3, 12, 1);
    }
    if (phase === 2 && e.fB <= 0) {
      e.fB = 0.12;
      if (Math.sin(e.bt * 0.9) > -0.2) {
        e.a += 0.42;
        for (const s of [0, Math.PI]) this.addEB(e.x, e.y - 4, e.a + s, 28 * (1 + 0.1 * (d - 1)), 'star');
      }
    }
    if (phase === 2 && e.fC <= 0) {
      e.fC = 6.5;
      this.spawn({ k: 'fighter', path: 'cross', n: 4, m: e.escort++ % 2 });
    }
    if (phase === 3 && e.fC <= 0) {
      e.fC = 1.5 / d;
      for (let i = 0; i < 16; i++) this.addEB(e.x, e.y, (i * Math.PI) / 8 + e.bt, 26, 'ring');
    }
  }

  shootAt(e, n, spread, sm = 1) {
    const p = this.player;
    if (!p) return;
    const a = Math.atan2(p.x - e.x, p.y - e.y);
    const v = 36 * (1 + 0.12 * ((this.diff || 1) - 1)) * sm;
    for (let i = 0; i < n; i++) this.addEB(e.x, e.y, a + ((i - (n - 1) / 2) * spread * Math.PI) / 180, v);
  }

  addEB(x, y, a, v, kind = 'orb') {
    this.ebullets.push({ x, y, px: x, py: y, vx: Math.sin(a) * v, vy: Math.cos(a) * v, r: 1.3, kind });
  }

  damage(e, n) {
    if (!e.alive) return;
    e.hp -= n;
    if (e.flash < -0.1) e.flash = 0.06; // pulse, so steady fire doesn't keep a plane white
    if (e.hp <= 0) this.kill(e);
    else this.emit('hit', { x: e.x, y: e.y, kind: e.kind });
  }

  kill(e) {
    if (!e.alive) return;
    e.alive = false;
    const k = KINDS[e.kind];
    this.chain++; this.chainT = 2.2;
    this.mult = 1 + Math.min(4, Math.floor(this.chain / 10));
    const value = k.score * this.mult;
    this.score += value;
    this.stats.kills++;
    const size = { fighter: 1, diver: 1.3, gunboat: 1.6, bomber: 2.5, boss: 3 }[e.kind] || 1;
    this.emit('explode', { x: e.x, y: e.y, z: e.z, size, kind: e.kind });
    this.emit('score', { x: e.x, y: e.y, value });
    if (e.form) {
      const f = this.forms.get(e.form);
      if (f && ++f.killed === f.total && f.red) {
        const bonus = 1000 * this.mult;
        this.score += bonus;
        this.stats.squads++;
        this.dropPickup(e.x, e.y, DROPS[this.redCount++ % DROPS.length]);
        this.emit('squad', { x: e.x, y: e.y, value: bonus });
      }
    }
    if (e.kind === 'bomber' && this.rng() < 0.4) this.dropPickup(e.x, e.y, this.rng() < 0.5 ? 'B' : 'P');
    if (e.kind === 'boss') this.bossDown(e);
  }

  bossDown(b) {
    this.bossActive = false; this.boss = null;
    for (const e of this.enemies) {
      if (e.alive && e !== b) { e.alive = false; this.emit('explode', { x: e.x, y: e.y, z: e.z, size: 1 }); }
    }
    for (const bl of this.ebullets) this.emit('cancel', { x: bl.x, y: bl.y });
    this.ebullets.length = 0;
    if (this.player) this.player.invuln = 99;
    for (let i = 0; i < 10; i++) {
      this.after(0.15 * i, () => this.emit('explode', { x: b.x + (this.rng() - 0.5) * 36, y: b.y + (this.rng() - 0.5) * 18, z: 1, size: 2 }));
    }
    this.after(1.7, () => this.emit('explode', { x: b.x, y: b.y, z: 1, size: 6 }));
    this.after(4.2, () => this.startLanding());
    this.emit('boss-down');
  }

  after(t, fn) { this.timers.push({ t, fn, done: false }); }

  updateTimers(dt) {
    const list = this.timers;
    for (let i = 0; i < list.length; i++) {
      const tm = list[i];
      if (!tm.done && (tm.t -= dt) <= 0) { tm.done = true; tm.fn(); }
    }
    this.timers = this.timers.filter(t => !t.done);
  }

  // ---------- bullets, pickups, props ----------
  updateBullets(dt) {
    for (const b of this.pbullets) { b.x += b.vx * dt; b.y += b.vy * dt; }
    this.pbullets = this.pbullets.filter(b => !b.dead && b.y < H + 6 && b.x > -6 && b.x < W + 6);
    for (const b of this.ebullets) { b.x += b.vx * dt; b.y += b.vy * dt; }
    this.ebullets = this.ebullets.filter(b => !b.dead && b.y > -6 && b.y < H + 8 && b.x > -6 && b.x < W + 6);
  }

  dropPickup(x, y, type) {
    this.pickups.push(this.ent('pickup', clamp(x, 8, W - 8), clamp(y, 20, H - 10), { type }));
  }

  updatePickups(dt) {
    for (const k of this.pickups) {
      k.t += dt;
      k.y -= 9 * dt;
      k.x += Math.sin(k.t * 2.2) * 5 * dt;
      if (k.y < -8) k.alive = false;
    }
    this.pickups = this.pickups.filter(k => k.alive);
  }

  updateProps(dt) {
    for (const c of this.props) {
      c.y -= this.scroll * dt;
      if (c.y < -80) c.alive = false;
    }
    this.props = this.props.filter(c => c.alive);
  }

  updateWing(dt) {
    const p = this.player;
    if (!p) return;
    const k = Math.min(1, dt * 9);
    for (const w of this.wing) {
      w.x += (p.x + w.side * 9 - w.x) * k;
      w.y += (p.y - 3 - w.y) * k;
      w.z = p.z; w.bank = p.bank;
    }
  }

  // ---------- collisions ----------
  hits(e, x, y, pad) {
    const dx = x - e.x, dy = y - e.y;
    if (e.rx) {
      const a = dx / (e.rx + pad), b = dy / (e.ry + pad);
      return a * a + b * b < 1;
    }
    const r = e.r + pad;
    return dx * dx + dy * dy < r * r;
  }

  collide() {
    for (const b of this.pbullets) {
      if (b.dead) continue;
      for (const e of this.enemies) {
        if (!e.alive || !e.active) continue;
        if (this.hits(e, b.x, b.y, 1)) {
          b.dead = true;
          if (e.armored) { this.emit('hit', { x: b.x, y: b.y, kind: 'armor' }); break; }
          this.stats.hits++;
          this.damage(e, b.dmg);
          break;
        }
      }
    }

    const p = this.player;
    if (!p || p.dead) return;
    for (const k of this.pickups) {
      if (k.alive && (k.x - p.x) ** 2 + (k.y - p.y) ** 2 < 49) { k.alive = false; this.collect(k); }
    }
    this.pickups = this.pickups.filter(k => k.alive);
    if (p.invuln > 0 || p.rollT > 0) return;

    for (const b of this.ebullets) {
      const dx = b.x - p.x, dy = b.y - p.y, r = b.r + KINDS.player.r;
      if (dx * dx + dy * dy < r * r) { b.dead = true; this.hurt(); return; }
    }
    for (const e of this.enemies) {
      if (e.alive && e.active && !e.armored && KINDS[e.kind].air && this.hits(e, p.x, p.y, 1)) {
        if (e.kind !== 'boss') this.damage(e, 4);
        this.hurt();
        return;
      }
    }
  }

  hurt() {
    const p = this.player;
    if (this.shield > 0) {
      this.shield = 0; p.invuln = 1.6;
      this.emit('shield-break', { x: p.x, y: p.y });
      return;
    }
    p.dead = true; p.respawnT = 2.2;
    this.lives--; this.stats.deaths++;
    this.power = Math.max(0, this.power - 1);
    this.chain = 0; this.mult = 1;
    for (const w of this.wing) this.emit('explode', { x: w.x, y: w.y, z: 1, size: 1 });
    this.wing = []; this.wingmen = false;
    this.emit('explode', { x: p.x, y: p.y, z: 1, size: 3, player: true });
    this.emit('player-down');
  }

  collect(k) {
    let label = '';
    switch (k.type) {
      case 'P':
        if (this.power < 3) { this.power++; label = this.power === 3 ? 'Max power' : 'Power up'; }
        else { this.score += 2000; label = '+2000'; }
        break;
      case 'W':
        if (!this.wingmen) { this.wingmen = true; this.makeWing(); label = 'Wingmen'; }
        else { this.score += 2000; label = '+2000'; }
        break;
      case 'S': this.shield = 15; label = 'Shield'; break;
      case 'B': this.bombs = Math.min(5, this.bombs + 1); label = 'Bomb +1'; break;
    }
    this.emit('pickup', { x: k.x, y: k.y, kind: k.type, label });
  }
}
