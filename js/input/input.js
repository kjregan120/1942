// Turns keyboard, touch, mouse and gamepad into one set of intentions:
// mx/my (analog move, -1..1), dx/dy (direct drag in world units), fire, roll, bomb.
// The game logic never knows which device produced them.
const KEYS = {
  left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'], up: ['ArrowUp', 'KeyW'], down: ['ArrowDown', 'KeyS'],
  fire: ['Space', 'KeyZ', 'KeyJ'], roll: ['ShiftLeft', 'ShiftRight', 'KeyX', 'KeyK'], bomb: ['KeyC', 'KeyB', 'KeyL'],
};
const PREVENT = new Set([...KEYS.left, ...KEYS.right, ...KEYS.up, ...KEYS.down, 'Space']);
const TOUCH_GAIN = 1.35;

export class Input {
  constructor(surface) {
    this.keys = new Set();
    this.q = { roll: false, bomb: false };
    this.dx = 0; this.dy = 0;
    this.unitsPerPx = 0.25;
    this.touch = false;
    this.mouseFire = false;
    this.ptr = null;
    this.gpPrev = {};

    addEventListener('keydown', e => {
      if (PREVENT.has(e.code) && !e.target.closest?.('button')) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      if (KEYS.roll.includes(e.code)) this.q.roll = true;
      if (KEYS.bomb.includes(e.code)) this.q.bomb = true;
      this.touch = false;
    });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.mouseFire = false; this.ptr = null; });

    surface.addEventListener('pointerdown', e => {
      if (e.target.closest('button, .ov')) return;
      this.ptr = e.pointerId;
      this.lx = e.clientX; this.ly = e.clientY;
      if (e.pointerType === 'mouse') this.mouseFire = true;
      else { this.touch = true; document.body.classList.add('touch'); }
      try { surface.setPointerCapture(e.pointerId); } catch { /* not supported */ }
      e.preventDefault();
    });
    surface.addEventListener('pointermove', e => {
      if (e.pointerId !== this.ptr) return;
      const s = this.unitsPerPx * (e.pointerType === 'mouse' ? 1 : TOUCH_GAIN);
      this.dx += (e.clientX - this.lx) * s;
      this.dy -= (e.clientY - this.ly) * s;
      this.lx = e.clientX; this.ly = e.clientY;
    });
    const up = e => { if (e.pointerId === this.ptr) { this.ptr = null; this.mouseFire = false; } };
    surface.addEventListener('pointerup', up);
    surface.addEventListener('pointercancel', up);
  }

  press(action) { this.q[action] = true; }

  read() {
    const k = this.keys, has = list => list.some(c => k.has(c));
    let mx = (has(KEYS.right) ? 1 : 0) - (has(KEYS.left) ? 1 : 0);
    let my = (has(KEYS.up) ? 1 : 0) - (has(KEYS.down) ? 1 : 0);
    let fire = has(KEYS.fire) || this.mouseFire || this.touch;
    let roll = this.q.roll, bomb = this.q.bomb;

    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of pads) {
      if (!gp) continue;
      const b = i => !!(gp.buttons[i] && gp.buttons[i].pressed);
      const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
      if (Math.abs(ax) > 0.2) mx += ax;
      if (Math.abs(ay) > 0.2) my -= ay;
      if (b(12)) my += 1;
      if (b(13)) my -= 1;
      if (b(14)) mx -= 1;
      if (b(15)) mx += 1;
      if (b(0) || b(7)) fire = true;
      const prev = this.gpPrev[gp.index] || {};
      const rollNow = b(1) || b(5), bombNow = b(2) || b(4), startNow = b(9);
      if (rollNow && !prev.roll) roll = true;
      if (bombNow && !prev.bomb) bomb = true;
      this.gpStart = startNow && !prev.start;
      this.gpPrev[gp.index] = { roll: rollNow, bomb: bombNow, start: startNow };
    }
    const len = Math.hypot(mx, my);
    if (len > 1) { mx /= len; my /= len; }

    const out = { mx, my, dx: this.dx, dy: this.dy, fire, roll, bomb, start: !!this.gpStart };
    this.dx = this.dy = 0;
    this.q.roll = this.q.bomb = false;
    this.gpStart = false;
    return out;
  }
}
