// World units, not pixels. x: 0..W left to right. y: 0..H bottom to top (forward).
// z: altitude (0 = sea level, 1 = cruising). A renderer, 2D or 3D, maps these to the screen.
export const W = 100;
export const H = 160;
export const SCROLL = 14; // cruising speed over the sea, units per second
export const DT = 1 / 60; // fixed simulation step
