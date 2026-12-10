// 2D Canvas renderer. It reads game state and reacts to game events; it never changes the game.
// A future 3D renderer only needs the same three methods: resize, render and onEvent.
import { W, H } from '../core/config.js';
import { SPR, PAL, mono } from './sprites.js';

const SHADOW = mono('rgba(3,52,84,0.26)');
const FLASH = mono('#ffffff');
const FIRE = ['#fff6c2', '#ffd23f', '#ff8a1f', '#ff3d3d'];
const PICK = { P: ['#ff3d6e', 'P'], W: ['#1b6cff', 'W'], S: ['#13c98f', 'S'], B: ['#ff8a1f', 'B'] };
const EB = { orb: ['#ff2e7e', '#ffffff'], star: ['#ffb800', '#fffbe0'], ring: ['#12c99a', '#ffffff'] };
const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

export class Renderer2D {
  constructor(canvas) {
    this.cv = canvas;
    this.c = canvas.getContext('2d');
    this.k = 1; this.parts = []; this.texts = [];
    this.shake = 0; this.flash = 0; this.time = 0; this.ox = 0; this.oy = 0; this.scroll = 14;
    this.X0 = 0; this.Y0 = 0;
  }

  // The canvas may be wider (desktop full screen) or taller (phones) than the W x H play area.
  // The play area stays centred at full height or width, and the sea fills the margins.
  // Returns world units per CSS pixel, for touch and mouse dragging.
  resize(w, h, dpr) {
    this.cv.width = Math.max(1, Math.round(w * dpr));
    this.cv.height = Math.max(1, Math.round(h * dpr));
    this.k = Math.min(this.cv.width / W, this.cv.height / H);
    this.X0 = (this.cv.width / this.k - W) / 2;
    this.Y0 = (this.cv.height / this.k - H) / 2;
    const g = this.c.createLinearGradient(0, 0, 0, this.cv.height);
    g.addColorStop(0, '#36dcef');
    g.addColorStop(1, '#0ea8d6');
    this.sea = g;
    return dpr / this.k;
  }

  // Run fn once per W-wide column of background that is on screen, with a seed offset per column.
  cols(fn) {
    const c0 = Math.floor(-this.X0 / W), c1 = Math.floor((W + this.X0) / W);
    for (let col = c0; col <= c1; col++) fn(col * W, col * 1013);
  }

  // Place the drawing origin at world (x, y); local units are world units with y pointing down.
  at(x, y, rot = 0, sx = 1, sy = 1) {
    const k = this.k, c = this.c;
    c.setTransform(k, 0, 0, k, (x + this.X0 + this.ox) * k, (H - y + this.Y0 + this.oy) * k);
    if (rot) c.rotate(rot);
    if (sx !== 1 || sy !== 1) c.scale(sx, sy);
  }

  render(g, a, dt) {
    const c = this.c;
    this.time += dt;
    this.scroll = g.scroll;
    this.step(dt);
    const L = e => [e.px + (e.x - e.px) * a, e.py + (e.y - e.py) * a];
    const dist = g.prevDist + (g.dist - g.prevDist) * a;
    const s = Math.min(this.shake, 4);
    this.ox = (Math.random() - 0.5) * s;
    this.oy = (Math.random() - 0.5) * s;

    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    c.fillStyle = this.sea;
    c.fillRect(0, 0, this.cv.width, this.cv.height);
    this.cols((xo, s) => { this.drawSea(dist, xo, s); this.drawIslands(dist, xo, s); });

    for (const p of g.props) { const [x, y] = L(p); this.drawCarrier(x, y); }
    for (const e of g.enemies) {
      if (e.alive && e.active && e.kind === 'gunboat') { const [x, y] = L(e); this.drawShip(e, x, y); }
    }
    this.cols((xo, s) => this.drawClouds(dist, 1.3, 64, 0.5, 0.92, 1, 11 + s, true, xo));

    const p = g.player;
    const showP = p && !p.dead && g.state !== 'title';
    const blink = showP && g.state === 'play' && p.invuln > 0 && p.invuln < 5 && Math.floor(this.time * 16) % 2 === 0;
    const air = g.enemies.filter(e => e.alive && e.active && e.kind !== 'gunboat');
    air.sort((u, v) => (u.kind === 'boss' || u.kind === 'bomber' ? 0 : 1) - (v.kind === 'boss' || v.kind === 'bomber' ? 0 : 1));

    // shadows on the sea
    for (const e of air) { const [x, y] = L(e); this.ent(e, x + 3, y - 4.5, SHADOW, 1); }
    for (const k of g.pickups) {
      const [x, y] = L(k);
      this.at(x + 2.5, y - 3.5);
      c.fillStyle = SHADOW.body;
      c.beginPath(); c.arc(0, 0, 3.6, 0, 7); c.fill();
    }
    let pX = 0, pY = 0, pS = 1;
    if (showP && !blink) {
      [pX, pY] = L(p);
      pS = 0.82 + 0.18 * p.z;
      const sx = 1 + 3.5 * p.z, sy = -(1.5 + 5 * p.z);
      for (const w of g.wing) { const [x, y] = L(w); this.ent(w, x + sx, y + sy, SHADOW, pS * 0.7); }
      this.ent(p, pX + sx, pY + sy, SHADOW, pS);
    }

    // pickups
    for (const k of g.pickups) {
      const [x, y] = L(k);
      const [col, ch] = PICK[k.type];
      const pulse = 1 + Math.sin(this.time * 6) * 0.08;
      this.at(x, y, 0, pulse, pulse);
      c.fillStyle = col;
      c.beginPath(); c.arc(0, 0, 3.6, 0, 7); c.fill();
      c.lineWidth = 0.6; c.strokeStyle = '#ffffff'; c.stroke();
      c.fillStyle = '#ffffff';
      c.font = '4px Bungee, Impact, sans-serif';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(ch, 0, 0.35);
    }

    // aircraft
    for (const e of air) {
      const [x, y] = L(e);
      this.ent(e, x, y, this.palFor(e), 1);
      if ((e.kind === 'bomber' || e.kind === 'boss') && e.hp < e.maxHp * 0.5 && Math.random() < dt * 18) {
        const off = e.kind === 'boss' ? (Math.random() < 0.5 ? -16 : 16) : (Math.random() - 0.5) * 12;
        this.parts.push({ t: 'smoke', x: x + off, y: y + 2, vx: 0, vy: 6, r: 1.3, life: 0.9, max: 0.9, rot: 0, col: '#5b6478' });
      }
    }
    if (showP && !blink) {
      for (const w of g.wing) { const [x, y] = L(w); this.ent(w, x, y, PAL.wing, pS * 0.7); }
      this.ent(p, pX, pY, PAL.player, pS);
      if (p.rollT > 0 && dt > 0) {
        for (const sx of [-5.5, 5.5]) this.parts.push({ t: 'smoke', x: pX + sx * Math.cos(p.bank), y: pY, vx: 0, vy: -10, r: 0.8, life: 0.45, max: 0.45, rot: 0 });
      }
      if (g.shield > 0) {
        this.at(pX, pY);
        const al = g.shield < 3 && Math.floor(this.time * 8) % 2 ? 0.15 : 0.55 + 0.25 * Math.sin(this.time * 8);
        c.fillStyle = 'rgba(34,227,163,0.14)';
        c.strokeStyle = `rgba(34,227,163,${al})`;
        c.lineWidth = 0.7;
        c.beginPath(); c.arc(0, 0, 8, 0, 7); c.fill(); c.stroke();
      }
    }

    this.drawBullets(g, L);
    this.drawParts();
    this.drawTexts();
    this.cols((xo, s) => this.drawClouds(dist, 1.9, 150, 0.4, 0.3, 2.1, 37 + s, false, xo));

    // Tint the sea outside the play area, so the edges you can fly to are clear.
    if (this.X0 > 0.5 && g.state !== 'title') {
      const k = this.k, x0 = this.X0 * k, x1 = (this.X0 + W) * k;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.fillStyle = 'rgba(11,42,74,0.17)';
      c.fillRect(0, 0, x0, this.cv.height);
      c.fillRect(x1, 0, this.cv.width - x1, this.cv.height);
      c.fillStyle = 'rgba(255,255,255,0.35)';
      c.fillRect(x0 - k * 0.3, 0, k * 0.3, this.cv.height);
      c.fillRect(x1, 0, k * 0.3, this.cv.height);
    }

    if (this.flash > 0) {
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.fillStyle = `rgba(255,255,255,${Math.min(0.8, this.flash * 0.7)})`;
      c.fillRect(0, 0, this.cv.width, this.cv.height);
    }
  }

  palFor(e) {
    if (e.flash > 0) return FLASH;
    if (e.kind === 'fighter' && e.red) return PAL.red;
    return PAL[e.kind];
  }

  ent(e, x, y, pal, sc) {
    let bx = Math.cos(e.bank || 0);
    if (Math.abs(bx) < 0.1) bx = bx < 0 ? -0.1 : 0.1;
    this.at(x, y, e.heading, bx * sc, sc);
    SPR[e.kind](this.c, pal, e, this.time);
  }

  // ---------- background ----------
  // Background in world rows: lo..hi is the visible span of world y, including any margin.
  rows(dist, T, pad) {
    return [Math.floor((dist - this.Y0 - pad) / T), Math.floor((dist + H + this.Y0 + pad) / T)];
  }

  drawSea(dist, xo = 0, s = 0) {
    const c = this.c;
    c.fillStyle = 'rgba(255,255,255,0.08)';
    const T = 46;
    const [i0, i1] = this.rows(dist, T, 40);
    for (let i = i0; i <= i1; i++) {
      this.at(xo + hash(i + 7 + s) * W, i * T - dist + hash(i + s) * 20);
      c.beginPath();
      c.ellipse(0, 0, 18 + hash(i + 3 + s) * 16, 6 + hash(i + 5 + s) * 6, 0, 0, 7);
      c.fill();
    }
    c.strokeStyle = 'rgba(255,255,255,0.55)';
    c.lineWidth = 0.45;
    c.lineCap = 'round';
    this.at(0, 0);
    c.beginPath();
    const R = 11;
    const [j0, j1] = this.rows(dist, R, 6);
    for (let j = j0; j <= j1; j++) {
      for (let m = 0; m < 3; m++) {
        const h = hash(j * 3 + m + s), x = xo + h * W, y = j * R + hash(j * 3 + m + 50 + s) * R - dist;
        const ph = Math.sin(this.time * 2 + h * 20) * 0.6;
        c.moveTo(x - 2, -y);
        c.quadraticCurveTo(x, -y - 1.2 - ph * 0.4, x + 2 + ph, -y);
      }
    }
    c.stroke();
  }

  drawIslands(dist, xo = 0, s = 0) {
    const c = this.c, T = 95;
    const [i0, i1] = this.rows(dist, T, 60);
    for (let i = i0; i <= i1; i++) {
      if (hash(i * 1.7 + 3 + s) < 0.42) continue;
      const r = 9 + hash(i + 11 + s) * 16;
      this.at(xo + 8 + hash(i + 13 + s) * (W - 16), i * T + hash(i + 17 + s) * 40 - dist);
      const pts = [];
      for (let q = 0; q < 9; q++) {
        const ang = (q / 9) * Math.PI * 2, rr = r * (0.72 + hash(i * 9 + q + s) * 0.42);
        pts.push([Math.cos(ang) * rr, Math.sin(ang) * rr * 0.8]);
      }
      this.blob(pts, 1.45, 'rgba(170,252,240,0.5)');
      this.blob(pts, 1.0, '#ffe7a3');
      this.blob(pts, 0.74, '#3fcf6d');
      this.blob(pts, 0.42, '#24b058');
      c.fillStyle = '#17924a';
      for (let q = 0; q < 4; q++) {
        const pt = pts[q * 2];
        c.beginPath(); c.arc(pt[0] * 0.55, pt[1] * 0.55, 1.6 + hash(i + q) * 0.8, 0, 7); c.fill();
      }
    }
  }

  blob(pts, s, fill) {
    const c = this.c, n = pts.length;
    const mid = (a, b) => [((a[0] + b[0]) / 2) * s, ((a[1] + b[1]) / 2) * s];
    c.beginPath();
    const m = mid(pts[n - 1], pts[0]);
    c.moveTo(m[0], m[1]);
    for (let q = 0; q < n; q++) {
      const p = pts[q], m2 = mid(p, pts[(q + 1) % n]);
      c.quadraticCurveTo(p[0] * s, p[1] * s, m2[0], m2[1]);
    }
    c.fillStyle = fill;
    c.fill();
  }

  drawClouds(dist, par, T, chance, alpha, size, seed, shadow, xo = 0) {
    const c = this.c, d = dist * par;
    const [i0, i1] = this.rows(d, T, 50);
    for (let i = i0; i <= i1; i++) {
      if (hash(i * 3.1 + seed) > chance) continue;
      const x = xo + hash(i + seed * 2) * W, y = i * T + hash(i + seed * 5) * T * 0.5 - d;
      const s = (8 + hash(i + seed) * 8) * size, n = 4 + Math.floor(hash(i + seed * 7) * 3);
      for (const pass of shadow ? [0, 1] : [1]) {
        this.at(pass ? x : x + 6, pass ? y : y - 9);
        c.fillStyle = pass ? `rgba(255,255,255,${alpha})` : 'rgba(3,52,84,0.12)';
        c.beginPath();
        for (let q = 0; q < n; q++) {
          const ax = (q - (n - 1) / 2) * s * 0.55, ay = (hash(i * 5 + q + seed) - 0.5) * s * 0.5;
          const r = s * (0.45 + hash(i * 7 + q) * 0.3);
          c.moveTo(ax + r, ay);
          c.arc(ax, ay, r, 0, 7);
        }
        c.fill();
      }
    }
  }

  drawCarrier(x, y) {
    const c = this.c, wake = 14 + 22 * Math.min(1, this.scroll / 14);
    this.at(x, y);
    c.fillStyle = 'rgba(255,255,255,0.45)';
    c.beginPath(); c.moveTo(-9, 43); c.lineTo(9, 43); c.lineTo(16, 43 + wake); c.lineTo(-16, 43 + wake); c.closePath(); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.6)';
    c.beginPath(); c.moveTo(-5, -47); c.lineTo(5, -47); c.lineTo(12, -38); c.lineTo(-12, -38); c.closePath(); c.fill();
    this.at(x + 1.5, y - 2);
    SPR.carrier(c, SHADOW);
    this.at(x, y);
    SPR.carrier(c, PAL.carrier);
  }

  drawShip(e, x, y) {
    const c = this.c;
    this.at(x, y, e.heading);
    c.fillStyle = 'rgba(255,255,255,0.5)';
    c.beginPath(); c.moveTo(-2, 5); c.lineTo(2, 5); c.lineTo(5, 15); c.lineTo(-5, 15); c.closePath(); c.fill();
    c.beginPath(); c.arc(0, -6.6, 1.8, 0, 7); c.fill();
    SPR.gunboat(c, e.flash > 0 ? FLASH : PAL.gunboat, e);
  }

  drawBullets(g, L) {
    const c = this.c;
    for (const b of g.pbullets) {
      if (b.dead) continue;
      const [x, y] = L(b);
      const s = b.small ? 0.75 : 1;
      this.at(x, y, b.heading, s, s);
      c.fillStyle = 'rgba(255,184,0,0.5)';
      c.beginPath(); c.ellipse(0, 0, 1.1, 2.8, 0, 0, 7); c.fill();
      c.fillStyle = '#fffbe0';
      c.beginPath(); c.ellipse(0, 0, 0.5, 2.0, 0, 0, 7); c.fill();
    }
    this.at(0, 0);
    for (const kind in EB) {
      for (const pass of [0, 1]) {
        c.beginPath();
        let any = false;
        for (const b of g.ebullets) {
          if (b.kind !== kind || b.dead) continue;
          const [x, y] = L(b), r = pass ? 0.8 : 1.75;
          c.moveTo(x + r, -y);
          c.arc(x, -y, r, 0, 7);
          any = true;
        }
        if (!any) break;
        c.fillStyle = EB[kind][pass];
        c.fill();
        if (!pass) { c.lineWidth = 0.3; c.strokeStyle = 'rgba(11,42,74,0.6)'; c.stroke(); }
      }
    }
  }

  // ---------- particles and effects ----------
  step(dt) {
    if (!dt) return;
    for (const q of this.parts) {
      q.life -= dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt - (q.ground ? this.scroll * dt : 0);
      const dr = Math.pow(q.drag ?? 0.15, dt);
      q.vx *= dr; q.vy *= dr;
      q.rot += (q.vr || 0) * dt;
    }
    this.parts = this.parts.filter(q => q.life > 0);
    for (const t of this.texts) { t.life -= dt; t.y += 8 * dt; }
    this.texts = this.texts.filter(t => t.life > 0);
    this.flash = Math.max(0, this.flash - dt * 3);
    this.shake = Math.max(0, this.shake - dt * 10);
  }

  drawParts() {
    const c = this.c;
    this.at(0, 0);
    for (const q of this.parts) {
      const u = 1 - q.life / q.max;
      if (q.t === 'smoke') {
        c.globalAlpha = (1 - u) * 0.55;
        c.fillStyle = q.col || '#f4f7fb';
        c.beginPath(); c.arc(q.x, -q.y, q.r * (1 + u * 1.6), 0, 7); c.fill();
      } else if (q.t === 'fire') {
        c.globalAlpha = 1 - u * 0.8;
        c.fillStyle = FIRE[Math.min(3, (u * 4) | 0)];
        c.beginPath(); c.arc(q.x, -q.y, q.r * (1 - u * 0.4), 0, 7); c.fill();
      } else if (q.t === 'debris') {
        c.globalAlpha = 1 - u;
        c.fillStyle = q.col;
        c.save(); c.translate(q.x, -q.y); c.rotate(q.rot); c.fillRect(-q.r, -q.r * 0.5, q.r * 2, q.r); c.restore();
      } else if (q.t === 'ring') {
        c.globalAlpha = (1 - u) * 0.9;
        c.strokeStyle = q.col || '#ffffff';
        c.lineWidth = 0.8 * (1 - u) + 0.1;
        c.beginPath(); c.arc(q.x, -q.y, q.r * (0.2 + u), 0, 7); c.stroke();
      }
    }
    c.globalCompositeOperation = 'lighter';
    for (const q of this.parts) {
      const u = 1 - q.life / q.max;
      if (q.t === 'glow') {
        c.globalAlpha = (1 - u) * 0.8;
        c.fillStyle = '#fff2b0';
        c.beginPath(); c.arc(q.x, -q.y, q.r * (0.6 + u), 0, 7); c.fill();
      } else if (q.t === 'spark') {
        c.globalAlpha = 1 - u;
        c.strokeStyle = '#ffe680';
        c.lineWidth = 0.4;
        c.beginPath(); c.moveTo(q.x, -q.y); c.lineTo(q.x - q.vx * 0.05, -(q.y - q.vy * 0.05)); c.stroke();
      }
    }
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 1;
  }

  drawTexts() {
    const c = this.c;
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    for (const t of this.texts) {
      this.at(t.x, t.y);
      c.globalAlpha = Math.min(1, t.life * 3);
      c.font = `${3.2 * t.size}px Bungee, Impact, sans-serif`;
      c.lineWidth = 0.9; c.strokeStyle = '#0b2a4a';
      c.strokeText(t.s, 0, 0);
      c.fillStyle = t.col;
      c.fillText(t.s, 0, 0);
    }
    c.globalAlpha = 1;
  }

  add(q) { this.parts.push(Object.assign({ vx: 0, vy: 0, rot: 0, drag: 0.15 }, q, { max: q.life })); }

  boom(x, y, size, ground) {
    const R = Math.random, s = Math.sqrt(size);
    this.add({ t: 'glow', x, y, r: 5 * s, life: 0.22 });
    this.add({ t: 'ring', x, y, r: 9 * s, life: 0.4 });
    for (let i = 0; i < 6 + 5 * size; i++) {
      const a = R() * 7, v = (4 + R() * 16) * s;
      this.add({ t: 'fire', x, y, ground, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: (1.1 + R() * 1.5) * s, life: 0.3 + R() * 0.45 });
    }
    for (let i = 0; i < 3 + 2 * size; i++) {
      const a = R() * 7, v = (2 + R() * 6) * s;
      this.add({ t: 'smoke', x, y, ground, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: (1.2 + R()) * s, life: 0.8 + R() * 0.7 });
    }
    for (let i = 0; i < 3 + 3 * size; i++) {
      const a = R() * 7, v = (12 + R() * 30) * s;
      this.add({ t: 'debris', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 0.35 + R() * 0.5, life: 0.5 + R() * 0.6, rot: R() * 7, vr: (R() - 0.5) * 20, col: R() < 0.5 ? '#0b2a4a' : '#ff8a1f', drag: 0.3 });
    }
    if (ground) this.add({ t: 'ring', x, y, ground, r: 12 * s, life: 0.9, col: '#d9fbff' });
    this.shake = Math.min(6, this.shake + 0.5 * size);
  }

  sparks(x, y, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 7, v = 20 + Math.random() * 30;
      this.add({ t: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.18 + Math.random() * 0.1 });
    }
  }

  puffs(x, y, n, spread) {
    for (let i = 0; i < n; i++) {
      this.add({ t: 'smoke', x: x + (Math.random() - 0.5) * spread, y: y + (Math.random() - 0.5) * 4, ground: true, vx: (Math.random() - 0.5) * 10, vy: Math.random() * 4, r: 1.2 + Math.random(), life: 0.7 + Math.random() * 0.4 });
    }
  }

  text(x, y, s, col, size = 1) { this.texts.push({ x, y, s, col, size, life: 1 }); }

  onEvent(e) {
    switch (e.type) {
      case 'explode':
        this.boom(e.x, e.y, e.size || 1, e.z === 0);
        if (e.size >= 3) this.flash = Math.max(this.flash, 0.35);
        break;
      case 'hit': this.sparks(e.x, e.y, e.kind === 'armor' ? 2 : 3); break;
      case 'cancel': this.add({ t: 'glow', x: e.x, y: e.y, r: 1.6, life: 0.25 }); break;
      case 'score': this.text(e.x, e.y, String(e.value), '#ffffff'); break;
      case 'squad': this.text(e.x, e.y + 6, `Squadron +${e.value}`, '#ffd23f', 1.2); break;
      case 'pickup':
        this.text(e.x, e.y + 5, e.label, '#ffffff', 1.2);
        this.add({ t: 'ring', x: e.x, y: e.y, r: 12, life: 0.4, col: PICK[e.kind][0] });
        break;
      case 'bomb':
        this.flash = 1; this.shake = 6;
        this.add({ t: 'ring', x: e.x, y: e.y, r: 120, life: 0.7, col: '#fff6c2' });
        break;
      case 'shield-break':
        this.add({ t: 'ring', x: e.x, y: e.y, r: 16, life: 0.4, col: '#22e3a3' });
        this.sparks(e.x, e.y, 8);
        break;
      case 'liftoff': this.puffs(e.x, e.y - 4, 6, 8); break;
      case 'touchdown': this.puffs(e.x, e.y - 3, 8, 8); this.shake = 1.5; break;
      case 'player-down': this.shake = 6; this.flash = 0.5; break;
      case 'boss-down': this.flash = 0.6; break;
    }
  }
}
