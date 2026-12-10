// Planes and ships drawn in code, in world units, nose pointing up (-y on the canvas).
// Each sprite takes a palette, so the same shape can be drawn in colour, as a shadow or as a hit flash.
// A 3D renderer would map these same kinds ('fighter', 'carrier', ...) to models instead.

export const PAL = {
  player: { body: '#ffffff', wing: '#ff8a1f', accent: '#1b6cff', canopy: '#7fe8ff', dark: '#0b2a4a' },
  wing: { body: '#e9f6ff', wing: '#1b6cff', accent: '#ff8a1f', canopy: '#7fe8ff', dark: '#0b2a4a' },
  fighter: { body: '#ff3d6e', wing: '#ff6f91', accent: '#ffd23f', canopy: '#2b1140', dark: '#5c0f2c' },
  red: { body: '#ffd23f', wing: '#ffb800', accent: '#ff3d6e', canopy: '#2b1140', dark: '#6b3d00' },
  diver: { body: '#8b5cf6', wing: '#b197fc', accent: '#22e3a3', canopy: '#1d0b40', dark: '#2e1065' },
  bomber: { body: '#17b47c', wing: '#3fd69c', accent: '#ffd23f', canopy: '#bff8ff', dark: '#0b4d36' },
  gunboat: { body: '#5d6f96', wing: '#d6deef', accent: '#ff3d6e', canopy: '#ffd23f', dark: '#1f2a44' },
  boss: { body: '#2f3db8', wing: '#4f63e8', accent: '#ff3d6e', canopy: '#7fe8ff', dark: '#121a5c' },
  carrier: { body: '#56658a', wing: '#8d99b8', accent: '#ffd23f', canopy: '#e9eef8', dark: '#1f2a44' },
};

export const mono = c => ({ body: c, wing: c, accent: c, canopy: c, dark: c, mono: true });

function poly(c, pts, fill, stroke, lw = 0.35) {
  c.beginPath();
  c.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
  c.closePath();
  c.fillStyle = fill;
  c.fill();
  if (stroke) { c.lineWidth = lw; c.strokeStyle = stroke; c.lineJoin = 'round'; c.stroke(); }
}

function ell(c, x, y, rx, ry, fill, stroke, lw = 0.35) {
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  c.fillStyle = fill;
  c.fill();
  if (stroke) { c.lineWidth = lw; c.strokeStyle = stroke; c.stroke(); }
}

// A spinning propeller seen from above is a thin blurred bar across the nose.
function prop(c, x, y, r, t, p) {
  if (p.mono) return;
  c.globalAlpha = 0.45 + 0.2 * Math.sin(t * 70 + x);
  ell(c, x, y, r, 0.45, '#ffffff');
  c.globalAlpha = 1;
  ell(c, x, y, 0.5, 0.5, p.accent);
}

export const SPR = {
  player(c, p, e, t) {
    const s = p.mono ? null : p.dark;
    poly(c, [-2.6, 4.2, 2.6, 4.2, 2.3, 5.8, -2.3, 5.8], p.wing, s);
    poly(c, [-6.2, -0.2, 6.2, -0.2, 5.6, 2.0, -5.6, 2.0], p.wing, s);
    if (!p.mono) {
      poly(c, [-6.2, -0.2, -4.7, -0.2, -4.5, 2.0, -5.6, 2.0], p.accent);
      poly(c, [6.2, -0.2, 4.7, -0.2, 4.5, 2.0, 5.6, 2.0], p.accent);
    }
    ell(c, 0, 0.6, 1.5, 5.2, p.body, s);
    if (!p.mono) {
      ell(c, 0, -0.8, 0.7, 1.4, p.canopy, s, 0.25);
      ell(c, 0, -4.1, 1.15, 0.9, p.wing);
      ell(c, 0, 3.4, 0.6, 0.6, p.accent);
    }
    prop(c, 0, -5.4, 3, t, p);
  },

  fighter(c, p, e, t) {
    const s = p.mono ? null : p.dark;
    poly(c, [-2, 3.0, 2, 3.0, 1.7, 4.0, -1.7, 4.0], p.wing, s);
    poly(c, [-4.2, -0.2, 4.2, -0.2, 3.7, 1.6, -3.7, 1.6], p.wing, s);
    ell(c, 0, 0.4, 1.15, 3.9, p.body, s);
    if (!p.mono) {
      ell(c, 0, -0.3, 0.55, 1, p.canopy);
      ell(c, -2.8, 0.7, 0.55, 0.55, p.accent);
      ell(c, 2.8, 0.7, 0.55, 0.55, p.accent);
    }
    prop(c, 0, -3.7, 2.2, t, p);
  },

  diver(c, p) {
    const s = p.mono ? null : p.dark;
    poly(c, [0, -1.5, 4.6, 2.6, 3.8, 3.3, 0, 2.2, -3.8, 3.3, -4.6, 2.6], p.wing, s);
    ell(c, 0, 0.2, 1.0, 3.8, p.body, s);
    if (!p.mono) {
      poly(c, [-1.4, 3.0, 1.4, 3.0, 0, 4.4], p.accent);
      ell(c, 0, -0.6, 0.5, 1.1, p.canopy);
      ell(c, 0, -3.3, 0.6, 0.6, p.accent);
    }
  },

  bomber(c, p, e, t) {
    const s = p.mono ? null : p.dark;
    poly(c, [-4.6, 6, 4.6, 6, 4, 7.6, -4, 7.6], p.wing, s);
    poly(c, [-10.5, -0.5, 10.5, -0.5, 9.5, 2.6, -9.5, 2.6], p.wing, s);
    for (const x of [-7, -3.6, 3.6, 7]) {
      ell(c, x, -0.6, 0.9, 2.4, p.body, s);
      prop(c, x, -3.1, 2, t, p);
    }
    ell(c, 0, 1, 2.1, 7.2, p.body, s);
    if (!p.mono) {
      ell(c, 0, -4.6, 1.2, 1.2, p.canopy, s, 0.25);
      ell(c, -8.6, 1, 0.8, 0.8, p.accent);
      ell(c, 8.6, 1, 0.8, 0.8, p.accent);
      ell(c, 0, 4.4, 0.7, 0.7, p.accent);
    }
  },

  gunboat(c, p, e) {
    const s = p.mono ? null : p.dark;
    poly(c, [0, -6.8, 2.3, -2.5, 2.3, 5.6, -2.3, 5.6, -2.3, -2.5], p.body, s);
    if (p.mono) return;
    poly(c, [0, -5.4, 1.5, -2.2, 1.5, 4.6, -1.5, 4.6, -1.5, -2.2], p.wing);
    c.fillStyle = '#ffffff';
    c.fillRect(-1.2, 0.6, 2.4, 2.6);
    c.fillStyle = p.accent;
    c.fillRect(-1.2, 0.6, 2.4, 0.7);
    c.save();
    c.translate(0, -2.6);
    c.rotate((e.aim || 0) - e.heading);
    c.fillStyle = p.dark;
    c.fillRect(-0.35, -3.2, 0.7, 3.2);
    ell(c, 0, 0, 1.1, 1.1, p.accent, s, 0.3);
    c.restore();
  },

  boss(c, p, e, t) {
    const s = p.mono ? null : p.dark;
    poly(c, [-9, 11, 9, 11, 8, 14.5, -8, 14.5], p.wing, s, 0.5);
    poly(c, [-24, -1.5, -4, -5, 4, -5, 24, -1.5, 22, 4.5, 4, 3, -4, 3, -22, 4.5], p.wing, s, 0.5);
    for (const x of [-16, -9.5, 9.5, 16]) {
      ell(c, x, -2.5, 1.6, 4.2, p.body, s);
      prop(c, x, -6.6, 3.6, t, p);
    }
    ell(c, 0, 1.5, 4, 14, p.body, s, 0.5);
    if (!p.mono) {
      ell(c, 0, -9.5, 2.2, 2.2, p.canopy, s, 0.3);
      ell(c, 0, -2, 1.4, 1.4, p.accent);
      ell(c, 0, 4, 1.4, 1.4, p.accent);
      ell(c, -20, 1.2, 1.2, 1.2, p.accent);
      ell(c, 20, 1.2, 1.2, 1.2, p.accent);
      c.globalAlpha = 0.6 + 0.4 * Math.sin(t * 8);
      ell(c, 0, 13, 0.9, 0.9, '#ffd23f');
      ell(c, -23, -0.5, 0.7, 0.7, '#ff3d6e');
      ell(c, 23, -0.5, 0.7, 0.7, '#22e3a3');
      c.globalAlpha = 1;
    }
  },

  carrier(c, p) {
    const s = p.mono ? null : p.dark;
    poly(c, [-8.5, -40, -5, -47.5, 5, -47.5, 8.5, -40, 10, 44, -10, 44], p.body, s, 0.5);
    if (p.mono) return;
    poly(c, [-7.4, -39.5, -4.4, -46, 4.4, -46, 7.4, -39.5, 8.6, 42.5, -8.6, 42.5], p.wing);
    c.strokeStyle = '#ffffff';
    c.lineWidth = 0.5;
    c.setLineDash([3, 2.4]);
    c.beginPath(); c.moveTo(0, -44); c.lineTo(0, 38); c.stroke();
    c.setLineDash([]);
    c.strokeStyle = p.accent;
    c.lineWidth = 0.35;
    c.beginPath();
    c.moveTo(-6.4, -38); c.lineTo(-7.6, 38);
    c.moveTo(6.4, -38); c.lineTo(7.6, 38);
    c.stroke();
    for (let i = -3; i < 3; i++) { c.fillStyle = i % 2 ? '#ffffff' : p.accent; c.fillRect(i * 2.6, 39.4, 2.6, 2.2); }
    c.strokeStyle = 'rgba(255,255,255,0.4)';
    c.strokeRect(-6.2, -22, 4.6, 6);
    c.strokeRect(-6.2, 16, 4.6, 6);
    poly(c, [9.2, -6, 13, -4, 13, 12, 9.2, 13], p.canopy, s, 0.4);
    c.fillStyle = p.accent;
    c.fillRect(10, -2, 2.4, 2.2);
    ell(c, 11.2, 6, 1.1, 1.1, p.dark);
  },
};
SPR.wing = SPR.player;
