import test from 'node:test';
import assert from 'node:assert/strict';
import { solveRoom, makeSurface } from '../js/map/geometry.js';
import { Physics } from '../js/map/physics.js';
import { v3 } from '../js/core/math.js';

/**
 * Real rooms, lit unevenly. A projector stands somewhere, points somewhere, and part of
 * each wall catches its light. Everything is built in metres, projected through a lens,
 * and handed to the app as nothing but corners in a picture.
 */
function shoot(rects, { from, to, throwRatio = 1.2, aspect = 16 / 9 }) {
  const z = v3.norm(v3.sub(to, from)), x = v3.norm(v3.cross(z, [0, 1, 0])), y = v3.cross(x, z), f = throwRatio * aspect;
  return rects.map(({ p, u, v, kind }, i) => makeSurface([p, v3.add(p, u), v3.add(v3.add(p, u), v), v3.add(p, v)].map((q) => { const d = v3.sub(q, from), c = v3.dot(d, z); return [(f * v3.dot(d, x)) / c / aspect + 0.5, 0.5 - (f * v3.dot(d, y)) / c]; }), { kind: kind || 'auto', id: `r${i}`, name: `r${i}` }));
}
const back = (x0, x1, y0, y1) => ({ p: [x0, y1, 0], u: [x1 - x0, 0, 0], v: [0, y0 - y1, 0] });
const left = (x, z0, z1, y0, y1) => ({ p: [x, y1, z1], u: [0, 0, z0 - z1], v: [0, y0 - y1, 0] });   // seen from inside: its left edge is nearest to us
const right = (x, z0, z1, y0, y1) => ({ p: [x, y1, z0], u: [0, 0, z1 - z0], v: [0, y0 - y1, 0] });
const ground = (x0, x1, z0, z1) => ({ p: [x0, 0, z0], u: [x1 - x0, 0, 0], v: [0, 0, z1 - z0], kind: 'floor' });

export const ROOMS = {
  'one wall, straight on': [[back(-1.6, 1.6, 0.2, 2.2)], { from: [0, 1.2, 4], to: [0, 1.2, 0] }],
  '80 left, 10 right, 10 floor': [[left(-1.5, 0, 3.2, 0, 2.2), back(-1.5, -0.7, 0, 2.2), ground(-1.5, -0.9, 0, 2.6)], { from: [2.2, 1.4, 2.6], to: [-1.5, 1, 1.2] }],
  '50 left, 40 right, 10 floor': [[left(-1.5, 0, 2.2, 0, 2.2), back(-1.5, 0.5, 0, 2.2), ground(-1.5, 0.4, 0, 0.5)], { from: [1.7, 1.5, 3], to: [-1.2, 1, 0.3] }],
  '70 wall, 30 floor': [[back(-1.7, 1.7, 0, 2), ground(-1.7, 1.7, 0, 1.4)], { from: [0, 2.2, 4.2], to: [0, 0.7, 0] }],
  '45 back, 45 side, 10 floor': [[back(-1.2, 0.9, 0, 2), left(-1.2, 0, 1.9, 0, 2), ground(-1.2, 0.8, 0, 0.35)], { from: [1.6, 1.6, 3.4], to: [-1, 0.9, 0.4] }],
  'sliver of floor under one wall': [[back(-1.7, 1.7, 0, 2.1), ground(-1.6, 1.6, 0, 0.22)], { from: [0.8, 1.3, 4], to: [0, 1, 0] }],
  '90 floor, 10 wall': [[back(-1.3, 1.3, 0, 0.35), ground(-1.4, 1.4, 0, 2.6)], { from: [0, 2.8, 3.6], to: [0, 0, 1.2] }],
  'three walls, no floor, off to one side': [[left(-1.9, 0, 1, 0.2, 2.2), back(-1.9, 1.4, 0.2, 2.2), right(1.4, 0, 0.6, 0.2, 2.2)], { from: [-1, 1.3, 4.4], to: [0.1, 1.2, 0] }],
  'low strip along a wall': [[back(-2.2, 2.2, 0, 0.9)], { from: [0, 0.9, 4.6], to: [0, 0.5, 0] }],
  'tall narrow wall': [[back(-0.5, 0.5, 0, 2.4)], { from: [0, 1.2, 4], to: [0, 1.2, 0] }],
  'a corner from below': [[left(-1.2, 0, 1.6, 0.4, 2.4), back(-1.2, 1.1, 0.4, 2.4)], { from: [1, 0.4, 3.2], to: [-0.7, 1.5, 0.2] }],
  'main wall with a dark door': [[back(-1.8, 1.8, 0, 2.1), ground(-1.8, 1.8, 0, 0.9)], { from: [0, 1.8, 4.4], to: [0, 0.8, 0] }, (s) => { s[0].cuts = [{ id: 'd', x: 0.4, y: 0.1, w: 0.2, h: 0.9, solid: true, round: false }]; }],
  'five surfaces, all uneven': [[left(-1.6, 0.4, 1.8, 0, 2), back(-1.6, 0.8, 0, 2), right(0.8, 0, 0.7, 0, 2), ground(-1.6, 0.8, 0, 0.6), { p: [-1.6, 2, 1.2], u: [2.2, 0, 0], v: [0, 0, -1.2], kind: 'ceiling' }], { from: [0.2, 1.1, 4.2], to: [-0.5, 1, 0] }],
};
export function build(name) { const [r, cam, more] = ROOMS[name], s = shoot(r, cam); more?.(s); return { surfaces: s, room: solveRoom(s, { throwRatio: 1.2, aspect: 16 / 9 }) }; }

const GROUPS = { solo: [[0, 0]], pair: [[-0.9, 0], [0.9, 0]], trio: [[0, 0.25], [-0.95, -0.2], [0.95, -0.2]], line: [[-1.2, 0], [-0.6, 0], [0, 0], [0.6, 0], [1.2, 0]] };
for (const name of Object.keys(ROOMS)) test(`uneven room: ${name}`, () => {
  const { room } = build(name), S = room.sight, F = room.floor, floor = F ? F.y : S.main.O[1] + S.main.V[1] + 0.065 * Math.min(2, Math.abs(S.main.V[1])), z = F ? F.z0 + (F.z1 - F.z0) * 0.36 : 0.05, share = S.list.map((f) => `${f.kind} ${(f.share * 100).toFixed(0)}%`).join(', ');
  const half = S.main && (S.main.share > 0.6 || S.list.length === 1) ? Math.max(0.55, Math.abs(S.main.U[0]) / 2) : F ? (F.x1 - F.x0) / 2 : 1.7, one = S.spot([[0, 0]], { floor, tall: 1.6, half: 0.24, z, real: F }), only = one.k;
  for (const [g, homes] of Object.entries(GROUPS)) {
    const c = Math.min(1, half / 1.5), p = S.spot(homes.map((h) => [h[0] * c, h[1]]), { floor, tall: 1.6 * only, half: 0.26, z, real: F }), least = { solo: 0.86, pair: 0.72, trio: 0.72, line: 0.62 }[g] * (name.includes('90 floor') || name.includes('low strip') ? 0.6 : 1);
    assert.ok(p.lit >= least, `${g}: only ${(p.lit * 100).toFixed(0)}% of them in the light (${share})`);
    if (g === 'solo') assert.ok(p.bend < 0.3, `solo is folded round a corner (${p.bend.toFixed(2)}, ${share})`);
  }
  // things that bounce: mostly where they can be seen, never lost, always landing
  const px = new Physics(0.4); px.setRoom(room.frames, room.floor, room.bounds, S); let seen = 0, n = 0, hits = 0; for (let i = 0; i < 60 * 20; i++) { const t = i / 60; px.step({ bpm: 120, beat: t * 2, trust: 1, tension: 0, state: 'groove', dropHit: 0, energy: 0.8 }, 1 / 60, { want: 9, size: 0.13 }); for (const b of px.bodies) { if (b.age < 0.3) continue; n++; if (S.seen(b.p)) seen++; else if (process.env.DBG && i % 97 === 0) console.log(name, b.p.map((v) => v.toFixed(2)).join(), "vy", b.v[1].toFixed(1), JSON.stringify(px.box)); assert.ok(b.p.every(Number.isFinite)); } } hits = px.count || 0;
  assert.ok(n > 1500, `only ${n} body-frames`); assert.ok(hits > 30, `only ${hits} landings`); assert.ok(seen / n > (name.includes('low strip') ? 0.5 : 0.74), `bodies in the light only ${((100 * seen) / n).toFixed(0)}% of the time (${share})`);
});
