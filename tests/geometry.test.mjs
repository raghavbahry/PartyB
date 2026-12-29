import test from 'node:test';
import assert from 'node:assert/strict';
import { applyH, homography4, homographyLSQ, m3, rng, v3 } from '../js/core/math.js';
import { defaultSurfaces, levelFromWalls, makeSurface, snapCorner, soloFrame, solveRoom, surfaceViewProj, warpOffset } from '../js/map/geometry.js';
import { patternAt, scanPlan, solveScan } from '../js/map/scan.js';

const ASPECT = 16 / 9;
const deg = (r) => (r * 180) / Math.PI;

/** A virtual projector (or camera): position, yaw/pitch, focal in image heights. */
function lens(pos, yaw, pitch, f, aspect = ASPECT) {
  const R = m3.mul(m3.rot(0, pitch), m3.rot(1, yaw)); // world -> lens
  return {
    f, aspect,
    project(P) {
      const q = m3.mulv(R, v3.sub(P, pos));
      return [(f * q[0]) / q[2] / aspect + 0.5, (f * q[1]) / q[2] + 0.5, q[2]];
    },
    ray(u, v) {
      const d = [((u - 0.5) * aspect) / f, (v - 0.5) / f, 1];
      const T = [R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8]];
      return [pos, v3.norm(m3.mulv(T, d))];
    },
  };
}
// World: x right, y down, z away from the projector. Walls in metres.
const cornerRoom = {
  left: [[-1.6, -1, 2.2], [0, -1, 3.8], [0, 1, 3.8], [-1.6, 1, 2.2]],
  right: [[0, -1, 3.8], [1.4, -1, 2.4], [1.4, 1, 2.4], [0, 1, 3.8]],
};
const project = (L, quad) => quad.map((p) => L.project(p).slice(0, 2));

test('homography: exact and least squares agree', () => {
  const src = [[0, 0], [1, 0], [1, 1], [0, 1]], dst = [[0.1, 0.2], [0.8, 0.15], [0.95, 0.9], [0.05, 0.8]];
  const H = homography4(src, dst);
  src.forEach((s, i) => applyH(H, s).slice(0, 2).forEach((v, k) => assert.ok(Math.abs(v - dst[i][k]) < 1e-9)));
  const R = rng(5), many = Array.from({ length: 60 }, () => [R(), R()]);
  const G = homographyLSQ(many, many.map((p) => applyH(H, p).slice(0, 2)));
  assert.ok(G.every((v, i) => Math.abs(v - H[i] / H[8]) < 1e-6));
});

test('a crooked projector still recovers the true room', () => {
  const P = lens([0.5, -0.5, 0], 0.12, -0.14, 1.9);
  const s = [makeSurface(project(P, cornerRoom.left), { id: 'a' }), makeSurface(project(P, cornerRoom.right), { id: 'b' })];
  const room = solveRoom(s, { aspect: ASPECT, throwRatio: 1.4 });
  assert.equal(room.links, 1);
  assert.ok(Math.abs(room.focal / 1.9 - 1) < 0.1, `focal ${room.focal.toFixed(2)} vs 1.9`);
  const [a, b] = room.frames;
  const angle = deg(Math.acos(v3.dot(a.N, b.N)));
  assert.ok(Math.abs(angle - 90) < 5, `walls meet at ${angle.toFixed(1)} degrees, truth 90`);
  const aspect = a.size[0] / a.size[1];
  const truth = Math.hypot(1.6, 1.6) / 2;
  assert.ok(Math.abs(aspect / truth - 1) < 0.06, `wall proportions ${aspect.toFixed(3)} vs ${truth.toFixed(3)}`);
  assert.ok(Math.abs(b.size[0] / a.size[0] / (Math.hypot(1.4, 1.4) / Math.hypot(1.6, 1.6)) - 1) < 0.06, 'relative wall width');
  // Shared corner is one point in space and one point on the unfolded sheet.
  assert.ok(v3.len(v3.sub(a.corners[1], b.corners[0])) < 0.03);
  const sheet = (f, u, v) => [f.flatO[0] + f.flatU[0] * u + f.flatV[0] * v, f.flatO[1] + f.flatU[1] * u + f.flatV[1] * v];
  assert.ok(Math.hypot(sheet(a, 1, 0)[0] - sheet(b, 0, 0)[0], sheet(a, 1, 0)[1] - sheet(b, 0, 0)[1]) < 0.12);
  assert.ok(a.N[2] > 0 && b.N[2] > 0, 'walls face the audience');
});

test('head-on wall falls back to the throw ratio and stays flat', () => {
  const room = solveRoom(defaultSurfaces(), { aspect: ASPECT, throwRatio: 1.2 });
  const f = room.frames[0];
  assert.ok(Math.abs(f.size[1] - 2) < 1e-6 && Math.abs(f.size[0] / f.size[1] - ASPECT) < 1e-6);
  assert.ok(f.N[2] > 0.999);
  assert.ok(Math.abs(room.throwRatio - 1.2) < 1e-6);
});

test('hostile quads never produce NaN', () => {
  const R = rng(9);
  for (let i = 0; i < 400; i++) {
    const s = Array.from({ length: 1 + (i % 4) }, () => makeSurface(Array.from({ length: 4 }, () => [R() * 1.4 - 0.2, R() * 1.4 - 0.2])));
    const room = solveRoom(s, { aspect: 0.5 + R() * 2, throwRatio: 0.3 + R() * 3, lensShift: R() - 0.5, viewer: i % 2 ? 'projector' : 'front' });
    for (const f of room.frames) {
      const all = [...f.O, ...f.U, ...f.V, ...f.N, ...f.flatO, ...f.flatU, ...f.flatV, ...surfaceViewProj(f, room.eye), ...soloFrame(f).U];
      assert.ok(all.every(Number.isFinite), `case ${i}`);
    }
    assert.ok(room.eye.every(Number.isFinite));
  }
});

test('off-axis projection puts wall corners on the clip corners', () => {
  const room = solveRoom(defaultSurfaces(), { aspect: ASPECT });
  const f = room.frames[0];
  const M = surfaceViewProj(f, [0.7, -0.3, 4]);
  const clip = (p) => { const o = [0, 1, 2, 3].map((r) => M[r] * p[0] + M[4 + r] * p[1] + M[8 + r] * p[2] + M[12 + r]); return [o[0] / o[3], o[1] / o[3]]; };
  [[-1, 1], [1, 1], [1, -1], [-1, -1]].forEach((want, i) => clip(f.corners[i]).forEach((v, k) => assert.ok(Math.abs(v - want[k]) < 1e-5)));
});

test('corner snapping and warp grid', () => {
  const s = defaultSurfaces();
  assert.deepEqual(snapCorner([0.065, 0.058], s, 'other').p, [0.06, 0.06]);
  assert.equal(snapCorner([0.2, 0.2], s, 'other').snapped, false);
  const g = Array.from({ length: 16 }, () => [0.01, -0.02]);
  const [x, y] = warpOffset(g, 0.3, 0.8);
  assert.ok(Math.abs(x - 0.01) < 1e-9 && Math.abs(y + 0.02) < 1e-9);
});

// ---- camera scan, simulated end to end --------------------------------------
function planeHit(o, d, q) {
  const n = v3.cross(v3.sub(q[1], q[0]), v3.sub(q[3], q[0]));
  const t = v3.dot(v3.sub(q[0], o), n) / v3.dot(d, n);
  if (!(t > 0)) return null;
  const P = v3.mad(o, d, t), e = v3.sub(P, q[0]), U = v3.sub(q[1], q[0]), V = v3.sub(q[3], q[0]);
  const u = v3.dot(e, U) / v3.dot(U, U), v = v3.dot(e, V) / v3.dot(V, V);
  return u >= 0 && u <= 1 && v >= 0 && v <= 1 ? { t, P } : null;
}
function simulate(walls, projector, camera, plan, w, h, { noise = 3, ambient = 18, seed = 1 } = {}) {
  const R = rng(seed);
  const hit = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [o, d] = camera.ray((x + 0.5) / w, (y + 0.5) / h);
    let best = null;
    walls.forEach((q, i) => { const r = planeHit(o, d, q); if (r && (!best || r.t < best.t)) best = { ...r, i }; });
    if (!best) { hit.push(null); continue; }
    const p = projector.project(best.P);
    const albedo = 0.55 + 0.35 * Math.sin(best.P[0] * 9) * Math.sin(best.P[1] * 7); // patchy paint
    hit.push({ p, albedo, lit: p[2] > 0 && p[0] >= 0 && p[0] <= 1 && p[1] >= 0 && p[1] <= 1 });
  }
  return plan.steps.map((st) => {
    const f = new Float32Array(w * h);
    for (let i = 0; i < f.length; i++) {
      const q = hit[i];
      let v = q ? ambient * q.albedo : 6;
      if (q?.lit) v += 170 * q.albedo * patternAt(plan, st, q.p[0], q.p[1]);
      f[i] = Math.max(0, Math.min(255, v + (R() - 0.5) * 2 * noise));
    }
    return f;
  });
}

test('camera scan: one flat wall, projector at a hard angle', () => {
  const wall = [[-4, -2.5, 3], [4, -2.5, 3], [4, 2.5, 3], [-4, 2.5, 3]];
  const P = lens([1.2, 0.4, 0], 0.35, 0.12, 1.8), C = lens([-0.4, 0, 0], 0.02, 0, 0.95);
  const plan = scanPlan(1920, 1080, 12), w = 400, h = 225;
  const r = solveScan(plan, simulate([wall], P, C, plan, w, h), w, h);
  assert.ok(r.ok && r.surfaces.length === 1, `${r.surfaces.length} surfaces, coverage ${r.coverage.toFixed(2)}`);
  // Light sent through the found quad must land as an upright rectangle for the camera.
  const s = r.surfaces[0];
  const seen = s.corners.map((c) => { const [o, d] = P.ray(c[0], c[1]); return C.project(planeHit(o, d, wall).P); });
  const tilt = [seen[0][1] - seen[1][1], seen[3][1] - seen[2][1], seen[0][0] - seen[3][0], seen[1][0] - seen[2][0]].map(Math.abs);
  assert.ok(Math.max(...tilt) < 0.006, `straight to ${(Math.max(...tilt) * 100).toFixed(2)}% of the photo`);
});

test('camera scan: a room corner gives two joined walls', () => {
  const P = lens([0.3, -0.2, 0], 0.05, -0.04, 1.7), C = lens([-0.2, 0, -0.4], -0.01, 0, 1.05);
  const plan = scanPlan(1920, 1080, 12), w = 480, h = 270;
  const walls = [[[-3, -1.6, 0.8], [0, -1.6, 3.8], [0, 1.6, 3.8], [-3, 1.6, 0.8]], [[0, -1.6, 3.8], [3, -1.6, 0.8], [3, 1.6, 0.8], [0, 1.6, 3.8]]];
  const r = solveScan(plan, simulate(walls, P, C, plan, w, h, { noise: 5 }), w, h);
  assert.equal(r.surfaces.length, 2, `found ${r.surfaces.length}, planes ${r.planes}`);
  const [a, b] = r.surfaces;
  assert.deepEqual(a.corners[1], b.corners[0]);
  assert.deepEqual(a.corners[2], b.corners[3]);
  const truth = P.project([0, 0, 3.8])[0];
  assert.ok(Math.abs(a.corners[1][0] - truth) < 0.012, `corner line at ${a.corners[1][0].toFixed(3)}, truth ${truth.toFixed(3)}`);
});

test('camera scan: refuses a dark room politely', () => {
  const plan = scanPlan(640, 360, 20), w = 80, h = 45;
  const r = solveScan(plan, plan.steps.map(() => new Float32Array(w * h).fill(9)), w, h);
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'dark');
});

// ---- floors, ceilings and platforms --------------------------------------------
// Three angled walls standing on a floor, projector up high and tilted down.
const bay = {
  left: [[-2.6, -1.1, 3.0], [-1.1, -1.1, 4.2], [-1.1, 1.1, 4.2], [-2.6, 1.1, 3.0]],
  mid: [[-1.1, -1.1, 4.2], [1.1, -1.1, 4.2], [1.1, 1.1, 4.2], [-1.1, 1.1, 4.2]],
  right: [[1.1, -1.1, 4.2], [2.4, -1.1, 2.9], [2.4, 1.1, 2.9], [1.1, 1.1, 4.2]],
  floor: [[-1.7, 1.1, 4.2], [1.7, 1.1, 4.2], [1.7, 1.1, 2.4], [-1.7, 1.1, 2.4]],
};
const high = lens([0.3, -0.9, -0.6], 0.05, 0.3, 0.95);
const bayRoom = (kinds = {}) => solveRoom(['left', 'mid', 'right', 'floor'].map((k) => makeSurface(project(high, bay[k]), { id: k, kind: kinds[k] || 'auto' })), { aspect: ASPECT, throwRatio: 0.95 / ASPECT });

test('three angled walls and a floor: roles, gravity and angles', () => {
  const room = bayRoom(), by = Object.fromEntries(room.frames.map((f) => [f.id, f]));
  assert.deepEqual(room.frames.map((f) => f.kind), ['wall', 'wall', 'wall', 'floor']);
  assert.ok(by.floor.N[1] > 0.9999, 'gravity is straight down into the floor');
  for (const k of ['left', 'mid', 'right']) assert.ok(Math.abs(by[k].N[1]) < 0.09, `${k} stands upright (${by[k].N[1].toFixed(3)})`);
  const between = (a, b) => 180 - deg(Math.acos(v3.dot(by[a].N, by[b].N)));
  const truthL = 180 - deg(Math.atan2(1.2, 1.5)), truthR = 180 - deg(Math.atan2(1.3, 1.3));
  assert.ok(Math.abs(between('left', 'mid') - truthL) < 6, `left corner ${between('left', 'mid').toFixed(1)} vs ${truthL.toFixed(1)}`);
  assert.ok(Math.abs(between('mid', 'right') - truthR) < 6, `right corner ${between('mid', 'right').toFixed(1)} vs ${truthR.toFixed(1)}`);
  assert.ok(Math.abs(room.floor.y + 1) < 0.08, `floor sits at the feet of the walls (${room.floor.y.toFixed(3)})`);
  assert.ok(room.floor.z1 > 1.2, 'floor comes out toward the audience');
  assert.equal(room.links, 3, 'everything is joined, though only its back edge rests on the walls');
  assert.ok(room.eye[1] > room.floor.y + 0.4 && room.eye[2] > room.floor.z1);
});

test('the floor can be deduced from the walls alone', () => {
  const walls = ['left', 'mid', 'right'].map((k) => makeSurface(project(high, bay[k]), { id: k }));
  const got = levelFromWalls(walls, { aspect: ASPECT, throwRatio: 0.95 / ASPECT });
  assert.ok(got, 'found');
  // Lift the answer back into the real room: it must lie on the real floor.
  for (const c of got.corners) { const [o, d] = high.ray(c[0], c[1]); const t = (1.1 - o[1]) / d[1]; const P = v3.mad(o, d, t); assert.ok(t > 0); assert.ok(P[2] > 0.9 && P[2] < 4.6, `z ${P[2].toFixed(2)}`); }
  const room = solveRoom([...walls, makeSurface(got.corners, { id: 'floor', kind: 'floor' })], { aspect: ASPECT, throwRatio: 0.95 / ASPECT });
  assert.ok(room.frames[3].N[1] > 0.999 && Math.abs(room.frames[1].N[1]) < 0.09);
});

test('projecting the solved room lands back on the corners you set', () => {
  const room = bayRoom();
  for (const f of room.frames) f.corners.forEach((p, i) => { const q = room.project(p); assert.ok(Math.hypot(q[0] - f.surface.corners[i][0], q[1] - f.surface.corners[i][1]) < 1e-6); });
});

test('a table top is a platform above the floor', () => {
  const table = [[-0.5, 0.4, 3.4], [0.5, 0.4, 3.4], [0.5, 0.4, 2.8], [-0.5, 0.4, 2.8]];
  const face = [[-0.5, 0.4, 2.8], [0.5, 0.4, 2.8], [0.5, 1.1, 2.8], [-0.5, 1.1, 2.8]];
  const s = [['mid', bay.mid], ['floor', bay.floor], ['table', table], ['face', face]].map(([id, q]) => makeSurface(project(high, q), { id }));
  const room = solveRoom(s, { aspect: ASPECT, throwRatio: 0.95 / ASPECT }), by = Object.fromEntries(room.frames.map((f) => [f.id, f]));
  assert.equal(by.table.kind, 'floor'); assert.equal(by.face.kind, 'wall');
  assert.ok(by.table.O[1] > by.floor.O[1] + 0.4, `table at ${by.table.O[1].toFixed(2)}, floor at ${by.floor.O[1].toFixed(2)}`);
  assert.ok(Math.abs(room.floor.y - by.floor.O[1]) < 0.05, 'the lowest one is the ground');
});

test('a ceiling hangs from the top of the wall', () => {
  const low = lens([0, 0.8, -0.4], 0, 0.22, 1.2);
  const ceil = [[-1.1, -1.1, 2.2], [1.1, -1.1, 2.2], [1.1, -1.1, 4.2], [-1.1, -1.1, 4.2]];
  const s = [['mid', bay.mid], ['ceil', ceil]].map(([id, q]) => makeSurface(project(low, q), { id }));
  const room = solveRoom(s, { aspect: ASPECT, throwRatio: 1.2 / ASPECT });
  assert.deepEqual(room.frames.map((f) => f.kind), ['wall', 'ceiling']);
  assert.ok(room.frames[1].N[1] < -0.95 && Math.abs(room.joints[0].angle - 90) < 5, `angle ${room.joints[0].angle.toFixed(1)}`);
});

test('camera scan: finds the floor as well as the wall', () => {
  const wall = [[-1.6, -1.3, 4], [1.6, -1.3, 4], [1.6, 1.1, 4], [-1.6, 1.1, 4]], ground = [[-3, 1.1, 4], [3, 1.1, 4], [3, 1.1, 0.8], [-3, 1.1, 0.8]];
  const P = lens([0.2, -0.8, -0.4], 0.03, 0.27, 1.0), C = lens([-0.3, -0.35, -1.6], -0.02, 0.1, 1.15);
  const plan = scanPlan(1920, 1080, 12), w = 480, h = 270;
  const r = solveScan(plan, simulate([wall, ground], P, C, plan, w, h, { noise: 4 }), w, h, { room: { aspect: ASPECT, throwRatio: 1.0 / ASPECT } });
  assert.deepEqual(r.surfaces.map((s) => s.kind), ['wall', 'floor'], `planes ${r.planes}`);
  for (const c of r.surfaces[1].corners) { const [o, d] = P.ray(c[0], c[1]), t = (1.1 - o[1]) / d[1], X = v3.mad(o, d, t); assert.ok(X[2] > 1.2 && X[2] < 4.5 && Math.abs(X[0]) < 2.6, `on the ground at ${X.map((v) => v.toFixed(2))}`); }
  const room = solveRoom(r.surfaces.map((s) => makeSurface(s.corners, { kind: s.kind })), { aspect: ASPECT, throwRatio: 1.0 / ASPECT });
  assert.ok(room.floor && Math.abs(room.joints[0].angle - 90) < 6, `wall meets floor at ${room.joints[0].angle.toFixed(1)}`);
});
