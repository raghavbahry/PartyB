// Turns "four corners per wall" into a real 3D model of the room.
//
// A projector is a camera run backwards. If we know where a flat rectangle lands
// in the projector's image, we can recover where that rectangle is in space
// (Zhang's plane-based calibration). Walls that share a corner must agree on the
// depth of that corner, which fixes their relative size. The result is a set of
// planes in one shared world, so scenes can render through all of them at once.
//
// Surfaces also have roles. A floor sets which way is down, walls stand on it, and
// both become solid: see physics.js for what bounces off them.
//
// Conventions
//   corners : TL, TR, BR, BL in projector image space, 0..1, y down
//   camera  : projector at the origin, +x right, +y down, +z out of the lens
//   stage   : +x right, +y up, +z toward the audience, wall near z = 0, and the
//             tallest extent of the mapped area is 2 units

import { applyH, clamp, isConvexQuad, lerp, m3, polygonArea, quadHomography, v3 } from '../core/math.js';
import { Sight, lean } from './sight.js';

export const MAX_SURFACES = 6;
const SNAP = 0.0035;

export const SHAPES = {
  quad: [[0, 0], [1, 0], [1, 1], [0, 1]],
  triangle: [[0.5, 0], [1, 1], [0, 1]],
  hexagon: [[0.25, 0], [0.75, 0], [1, 0.5], [0.75, 1], [0.25, 1], [0, 0.5]],
  diamond: [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]],
  arch: (() => {
    const p = [[0, 1], [0, 0.4]];
    for (let i = 1; i < 9; i++) {
      const a = Math.PI - (Math.PI * i) / 9;
      p.push([0.5 + 0.5 * Math.cos(a), 0.4 - 0.4 * Math.sin(a)]);
    }
    p.push([1, 0.4], [1, 1]);
    return p;
  })(),
  ellipse: null, // handled analytically in the shader
};

let counter = 0;
export function makeSurface(corners, extra = {}) {
  counter++;
  return {
    id: extra.id || `s${Date.now().toString(36)}${counter}`,
    name: extra.name || `Surface ${counter}`,
    on: true,
    corners: corners.map((c) => [...c]),
    kind: 'auto', // auto | wall | floor | ceiling
    shape: 'quad',
    points: null, // custom polygon in 0..1 surface space
    feather: 0.004,
    gain: 1,
    tint: [1, 1, 1],
    widthCm: 0,
    warp: null, // 4x4 grid of [dx, dy] offsets in projector space
    cuts: [], // parts left dark: { id, x, y, w, h, round, solid } in 0..1 surface space
    ...extra,
  };
}

/** Windows, doors, screens and paintings: places on a surface that must stay black. */
export const MAX_CUTS = 6;
export const makeCut = (extra = {}) => ({ id: `c${Date.now().toString(36)}${++counter}`, x: 0.35, y: 0.3, w: 0.3, h: 0.3, round: false, solid: true, ...extra });
/** Does a circle on a surface (stage units from its first corner) stay clear of everything blacked out? */
export const openAt = (cuts, size, a, b, r) => (cuts || []).every((c) => { const dx = Math.max(Math.abs(a - (c.x + c.w / 2) * size[0]) - (c.w * size[0]) / 2, 0), dy = Math.max(Math.abs(b - (c.y + c.h / 2) * size[1]) - (c.h * size[1]) / 2, 0); return Math.hypot(dx, dy) >= r; });

export const defaultSurfaces = () => [
  makeSurface([[0.06, 0.06], [0.94, 0.06], [0.94, 0.94], [0.06, 0.94]], { id: 'main', name: 'Wall 1' }),
];

/** Image coords centred on the lens axis, in units of image height. */
const toCam = (p, aspect, shift) => [(p[0] - 0.5) * aspect, p[1] - 0.5 - shift];

/**
 * Focal length (in image heights) from the vanishing points of each surface.
 * One surface seen from a two-axis angle is enough. Head-on or one-axis keystone
 * carries no focal information, so those fall back to the projector's throw ratio.
 */
export function estimateFocal(surfaces, aspect, throwRatio, shift) {
  const prior = throwRatio * aspect;
  let sum = 0, weight = 0;
  for (const s of surfaces) {
    const H = quadHomography(s.corners.map((c) => toCam(c, aspect, shift)));
    if (!H) continue;
    const persp = H[6] * H[7];
    if (Math.abs(persp) < 0.006) continue;
    const f2 = -(H[0] * H[1] + H[3] * H[4]) / persp;
    if (f2 <= 0) continue;
    const f = Math.sqrt(f2);
    if (f < 0.35 * prior || f > 3 * prior) continue; // not a rectangle in real life
    const w = Math.abs(persp) * Math.abs(polygonArea(s.corners));
    sum += Math.log(f) * w;
    weight += w;
  }
  const trust = weight / (weight + 0.0025);
  const f = Math.exp((weight ? sum / weight : 0) * trust + Math.log(prior) * (1 - trust));
  return { f, confidence: trust };
}

/** Pose of one quad up to scale: X(u,v) = t + u*U + v*V reprojects exactly. */
function poseOf(surface, f, aspect, shift) {
  const H = quadHomography(surface.corners.map((c) => toCam(c, aspect, shift)));
  if (!H) return null;
  const col = (i) => [H[i] / f, H[3 + i] / f, H[6 + i]];
  return { t: col(2), U: col(0), V: col(1) };
}

const cornerPoints = (p) => [
  p.t,
  v3.add(p.t, p.U),
  v3.add(v3.add(p.t, p.U), p.V),
  v3.add(p.t, p.V),
];

export const KINDS = ['auto', 'wall', 'floor', 'ceiling'];

/**
 * Points where two surfaces physically touch, as [uv on i, uv on j]. Shared corners,
 * corners resting on an edge, and walls whose feet stand anywhere on a floor.
 */
function contacts(i, j, list, kinds, inverse) {
  const uv = [[0, 0], [1, 0], [1, 1], [0, 1]], out = [];
  for (let a = 0; a < 4; a++)
    for (let b = 0; b < 4; b++) {
      const p = list[i].corners[a], q = list[j].corners[b];
      if (Math.hypot(p[0] - q[0], p[1] - q[1]) < SNAP) out.push([uv[a], uv[b]]);
    }
  if (out.length >= 2) return out;
  const rests = (from, on, flip) => {
    for (let a = 0; a < 4; a++) {
      const r = applyH(inverse[on], list[from].corners[a]);
      if (!(r[2] > 0) && !(r[2] < 0)) continue;
      const [u, v] = r;
      if (u < -0.02 || u > 1.02 || v < -0.02 || v > 1.02) continue;
      const edge = Math.min(Math.abs(u), Math.abs(u - 1), Math.abs(v), Math.abs(v - 1)) < 0.014;
      const stands = kinds[from] === 'wall' && ((kinds[on] === 'floor' && a >= 2) || (kinds[on] === 'ceiling' && a < 2));
      if ((edge || stands) && !out.some((o) => Math.hypot(o[flip ? 1 : 0][0] - uv[a][0], o[flip ? 1 : 0][1] - uv[a][1]) < 0.01)) out.push(flip ? [[u, v], uv[a]] : [uv[a], [u, v]]);
    }
  };
  rests(i, j, false); rests(j, i, true);
  return out;
}

/**
 * Full solve. Returns per-surface frames in stage space plus the audience eye.
 * Never throws and never returns NaN: a hopeless quad is treated as a flat wall.
 */
export function solveRoom(allSurfaces, opts = {}) {
  const aspect = opts.aspect || 16 / 9;
  const shift = opts.lensShift || 0;
  const list = allSurfaces.filter((s) => s.on && isConvexQuad(s.corners));
  if (!list.length) return { frames: [], eye: [0, 0, 3.4], focal: 1, confidence: 0, links: 0, floor: null, joints: [] };

  const { f, confidence } = estimateFocal(list, aspect, opts.throwRatio || 1.2, shift);
  const poses = list.map((s) => poseOf(s, f, aspect, shift));
  const flip = (p) => [p[0], -p[1], -p[2]]; // to y up, z toward the audience
  const area = list.map((s) => Math.abs(polygonArea(s.corners)));

  // Which way each surface faces does not depend on its size, so roles come first.
  const normals = poses.map((p) => v3.norm(v3.cross(flip(p.V), flip(p.U))));
  const downs = poses.map((p) => v3.norm(flip(p.V)));
  let up = [0, 1, 0], kinds;
  for (let pass = 0; pass < 3; pass++) {
    const limit = list.length === 1 ? 0.8 : 0.64;
    kinds = list.map((s, i) => { if (s.kind && s.kind !== 'auto') return s.kind; const d = v3.dot(normals[i], up); return d > limit ? 'floor' : d < -limit ? 'ceiling' : 'wall'; });
    let sum = [0, 0, 0];
    if (kinds.includes('floor')) kinds.forEach((k, i) => { if (k === 'floor') sum = v3.mad(sum, normals[i], area[i]); });
    else kinds.forEach((k, i) => { sum = k === 'ceiling' ? v3.mad(sum, normals[i], -area[i]) : v3.mad(sum, downs[i], -area[i]); });
    if (v3.len(sum) > 1e-4 && sum.every(Number.isFinite)) up = v3.norm(sum);
  }
  if (up[1] < 0.2) up = [0, 1, 0];

  // Resolve relative scale by walking from surface to surface across their contacts.
  const inverse = list.map((s) => m3.inv(quadHomography(s.corners)));
  const scale = new Array(list.length).fill(0);
  const order = list.map((s, i) => [area[i], i]).sort((a, b) => b[0] - a[0]).map((x) => x[1]);
  const parent = new Array(list.length).fill(-1);
  let links = 0;
  const measured = (i) => (list[i].widthCm > 0 ? list[i].widthCm / v3.len(poses[i].U) : 0);
  const depthAt = (i, uv) => poses[i].t[2] + poses[i].U[2] * uv[0] + poses[i].V[2] * uv[1];
  const meanDepth = (i) => cornerPoints(poses[i]).reduce((s, p) => s + p[2], 0) / 4;
  for (const root of order) {
    if (scale[root]) continue;
    const anchor = order[0];
    if (root === anchor) scale[root] = measured(root) || 1 / meanDepth(root);
    else if (measured(root) && measured(anchor)) scale[root] = measured(root);
    else scale[root] = (scale[anchor] * meanDepth(anchor)) / meanDepth(root);
    const queue = [root];
    while (queue.length) {
      const i = queue.shift();
      for (const j of order) {
        if (scale[j]) continue;
        const pairs = contacts(i, j, list, kinds, inverse);
        if (!pairs.length) continue;
        let r = 0, n = 0;
        for (const [a, b] of pairs) { const q = depthAt(i, a) / depthAt(j, b); if (q > 0 && Number.isFinite(q)) { r += Math.log(q); n++; } }
        if (!n) continue;
        scale[j] = scale[i] * Math.exp(r / n);
        parent[j] = i;
        links++;
        queue.push(j);
      }
    }
  }

  const cam = poses.map((p, i) => ({ O: flip(v3.mul(p.t, scale[i])), U: flip(v3.mul(p.U, scale[i])), V: flip(v3.mul(p.V, scale[i])) }));

  // Stage orientation: gravity from the floor if there is one, front from the walls.
  const walls = kinds.map((k, i) => (k === 'wall' ? i : -1)).filter((i) => i >= 0);
  const refs = walls.length ? walls : cam.map((_, i) => i);
  let front = [0, 0, 0], centre = [0, 0, 0], total = 0;
  for (const i of refs) {
    const c = cam[i], a = v3.len(v3.cross(c.V, c.U));
    front = v3.mad(front, walls.length ? normals[i] : kinds[i] === 'floor' ? downs[i] : v3.mul(downs[i], -1), a);
    centre = v3.mad(centre, v3.mad(v3.mad(c.O, c.U, 0.5), c.V, 0.5), a);
    total += a;
  }
  centre = v3.mul(centre, 1 / total);
  const y = v3.norm(up);
  const level = (v) => v3.sub(v, v3.mul(y, v3.dot(v, y)));
  let z = level(front);
  if (v3.len(z) < 1e-4 || v3.norm(z)[2] < 0.15) z = level([0, 0, 1]);
  z = v3.norm(z);
  const x = v3.norm(v3.cross(y, z));
  const toStage = (p) => { const d = v3.sub(p, centre); return [v3.dot(d, x), v3.dot(d, y), v3.dot(d, z)]; };

  const raw = cam.map((c) => [c.O, v3.add(c.O, c.U), v3.add(v3.add(c.O, c.U), c.V), v3.add(c.O, c.V)].map(toStage));
  const box = (idx) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const i of idx) for (const p of raw[i]) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); } return { lo, hi }; };
  const rb = box(refs);
  // Walls set the scale: two units tall. A floor on its own is measured across.
  const S = walls.length ? 2 / Math.max(rb.hi[1] - rb.lo[1], (rb.hi[0] - rb.lo[0]) / 3.2, 1e-6) : 2.4 / Math.max(rb.hi[2] - rb.lo[2], (rb.hi[0] - rb.lo[0]) / 1.8, 1e-6);
  const midY = (rb.lo[1] + rb.hi[1]) / 2;
  // When one wall carries most of the light, that wall is the middle of the show, not the
  // middle of everything the beam happens to touch.
  const main = refs.reduce((a, i) => (area[i] > area[a] ? i : a), refs[0]), share = area[main] / area.reduce((a, b) => a + b, 0), mx = box([main]), bias = refs.length > 1 ? lean(share) : 0;
  const off = [lerp((rb.lo[0] + rb.hi[0]) / 2, (mx.lo[0] + mx.hi[0]) / 2, bias), walls.length ? midY : kinds.includes('floor') ? midY + 1 / S : midY - 1 / S, 0];
  const place = (p) => v3.mul(v3.sub(p, off), S);
  /** Where a point in the room lands in the projector's image, 0..1, or null behind the lens. */
  const project = (p) => {
    const q = v3.add(v3.mul(p, 1 / S), off);
    const c = flip(v3.add(centre, v3.add(v3.add(v3.mul(x, q[0]), v3.mul(y, q[1])), v3.mul(z, q[2]))));
    return c[2] > 1e-4 ? [(f * c[0]) / c[2] / aspect + 0.5, (f * c[1]) / c[2] + 0.5 + shift] : null;
  };

  const all = box(cam.map((_, i) => i)), lo = place(all.lo), hi = place(all.hi);
  const lens = place(toStage([0, 0, 0]));
  const floors = kinds.map((k, i) => (k === 'floor' ? i : -1)).filter((i) => i >= 0);
  let floor = null;
  for (const i of floors) {
    const pts = raw[i].map(place), fy = pts.reduce((s, p) => s + p[1], 0) / 4;
    if (!floor || fy < floor.y) floor = { y: fy, x0: Math.min(...pts.map((p) => p[0])), x1: Math.max(...pts.map((p) => p[0])), z0: Math.min(...pts.map((p) => p[2])), z1: Math.max(...pts.map((p) => p[2])) };
  }
  const dist = clamp(Math.max(v3.len(lens), floor ? hi[2] + 1.2 : 0), 1.8, 9);
  const sweet = opts.sweet || [0, 0, 1];
  let eye = opts.viewer === 'projector' && lens[2] > 0.8 ? lens : [sweet[0] * 2, sweet[1] * 1.2 + (floor && !walls.length ? 0.4 : 0), dist * (sweet[2] || 1)];
  if (floor) eye = [eye[0], Math.max(eye[1], floor.y + 0.45), Math.max(eye[2], hi[2] + 0.5)];
  if (!eye.every(Number.isFinite)) eye = [0, 0, 3.4];

  const frames = list.map((s, i) => {
    const p = raw[i].map(place);
    const U = v3.sub(p[1], p[0]), V = v3.sub(p[3], p[0]);
    return {
      id: s.id, surface: s, kind: kinds[i],
      O: p[0], U, V, N: v3.norm(v3.cross(V, U)),
      size: [v3.len(U), v3.len(V)],
      corners: p, parent: parent[i],
      H: quadHomography(s.corners),
      px: projectedSize(s.corners, aspect),
    };
  });
  const touching = (i, j) => contacts(i, j, list, kinds, inverse);
  unfold(frames, eye, touching);
  const ok = frames.every((fr) => [...fr.O, ...fr.U, ...fr.V, ...fr.N].every(Number.isFinite));
  if (!ok) return solveRoom([makeSurface([[0, 0], [1, 0], [1, 1], [0, 1]], { kind: 'wall' })], opts);
  return { frames, eye, focal: f, throwRatio: f / aspect, confidence, links, lens, bounds: { lo, hi }, floor, project, sight: new Sight(frames, eye), joints: joints(frames, touching) };
}

/** Angle inside the room at every place where two surfaces meet. 180 is flat. */
function joints(frames, touching) {
  const out = [];
  for (let i = 0; i < frames.length; i++) for (let j = i + 1; j < frames.length; j++) {
    if (!touching(i, j).length) continue;
    const a = frames[i], b = frames[j];
    const mid = (f) => v3.mad(v3.mad(f.O, f.U, 0.5), f.V, 0.5);
    const bend = (Math.acos(clamp(v3.dot(a.N, b.N), -1, 1)) * 180) / Math.PI;
    out.push({ a: a.id, b: b.id, i, j, angle: v3.dot(v3.sub(mid(b), mid(a)), a.N) > 0 ? 180 - bend : 180 + bend });
  }
  return out;
}

/**
 * Work out where the floor (or ceiling) must appear in the picture, given walls that
 * are already mapped. A real rectangle on the ground, in correct perspective.
 */
export function levelFromWalls(surfaces, opts = {}, kind = 'floor', { depth = 1.7, fits = () => true } = {}) {
  const walls = surfaces.filter((s) => s.on && s.kind !== 'floor' && s.kind !== 'ceiling');
  const room = solveRoom(walls, opts), fr = room.frames.filter((f) => f.kind === 'wall');
  if (!fr.length) return null;
  const [l, r] = kind === 'floor' ? [3, 2] : [0, 1];
  const pts = fr.flatMap((f) => [f.corners[l], f.corners[r]]);
  const yy = kind === 'floor' ? Math.min(...pts.map((p) => p[1])) : Math.max(...pts.map((p) => p[1]));
  const x0 = Math.min(...pts.map((p) => p[0])), x1 = Math.max(...pts.map((p) => p[0])), z0 = Math.min(...pts.map((p) => p[2])), zf = Math.max(...pts.map((p) => p[2]));
  // Come forward as far as the projector can light. Angled wings may reach further
  // forward than that; they are drawn over the floor, as they stand on it.
  for (let d = zf - z0 + depth; d > 0.2; d *= 0.94) {
    const back = [[x0, yy, z0], [x1, yy, z0]], near = [[x1, yy, z0 + d], [x0, yy, z0 + d]];
    const q = (kind === 'floor' ? [...back, ...near] : [near[1], near[0], back[1], back[0]]).map(room.project);
    if (q.some((p) => !p)) continue;
    const front = kind === 'floor' ? q.slice(2) : q.slice(0, 2);
    if (front.every((p) => p[1] < 1.06 && p[1] > -0.06) && isConvexQuad(q) && fits(q)) return { corners: q, depth: d };
  }
  return null;
}

/** Longest projected edge in each direction, in units of image height. */
function projectedSize(c, aspect) {
  const d = (a, b) => Math.hypot((a[0] - b[0]) * aspect, a[1] - b[1]);
  return [Math.max(d(c[0], c[1]), d(c[3], c[2])), Math.max(d(c[0], c[3]), d(c[1], c[2]))];
}

/**
 * Flat scenes need one continuous sheet across every wall. Walls joined at a
 * shared edge unfold around it like cardboard; the rest are placed where the
 * audience sees them.
 */
function unfold(frames, eye, touching) {
  frames.forEach((f) => {
    const c = v3.mad(v3.mad(f.O, f.U, 0.5), f.V, 0.5);
    const d = v3.sub(c, eye);
    const k = Math.abs(d[2]) > 1e-3 ? -eye[2] / d[2] : 1;
    const seen = [eye[0] + d[0] * k, eye[1] + d[1] * k];
    // Orientation of the sheet as seen by the audience (handles rotated panels).
    const a = Math.atan2(f.U[1], Math.hypot(f.U[0], f.U[2]) * Math.sign(f.U[0] || 1));
    const cs = Math.cos(a), sn = Math.sin(a);
    f.flatU = [cs * f.size[0], sn * f.size[0]];
    f.flatV = [sn * f.size[1], -cs * f.size[1]];
    f.flatO = [seen[0] - (f.flatU[0] + f.flatV[0]) / 2, seen[1] - (f.flatU[1] + f.flatV[1]) / 2];
  });
  // Slide pieces so touching points coincide on the sheet. Wall to wall first, so ink
  // runs unbroken round the bend, then floors and ceilings hang off the widest wall.
  const area = (f) => f.size[0] * f.size[1], at = (g, uv) => [g.flatO[0] + g.flatU[0] * uv[0] + g.flatV[0] * uv[1], g.flatO[1] + g.flatU[1] * uv[0] + g.flatV[1] * uv[1]];
  const done = new Set(), left = new Set(frames.map((_, i) => i));
  while (left.size) {
    let best = null;
    for (const i of done) for (const j of left) {
      const pairs = touching(i, j); if (!pairs.length) continue;
      const w = Math.min(2, pairs.length) + (frames[i].kind === 'wall' && frames[j].kind === 'wall' ? 10 : 0) + area(frames[i]) * 0.1;
      if (!best || w > best.w) best = { i, j, pairs, w };
    }
    let j;
    if (best) {
      j = best.j; const f = frames[j]; let dx = 0, dy = 0;
      for (const [a, b] of best.pairs) { const P = at(frames[best.i], a), R = at(f, b); dx += P[0] - R[0]; dy += P[1] - R[1]; }
      f.flatO[0] += dx / best.pairs.length; f.flatO[1] += dy / best.pairs.length;
    } else j = [...left].sort((a, b) => (frames[b].kind === 'wall') - (frames[a].kind === 'wall') || area(frames[b]) - area(frames[a]))[0];
    done.add(j); left.delete(j);
  }
}

/** A surface pretending to be a flat, head-on wall (independent routing). */
export function soloFrame(frame, eyeZ = 3.4) {
  const a = frame.size[0] / frame.size[1];
  const h = a > 3.2 ? 6.4 / a : 2, w = h * a;
  return {
    ...frame,
    O: [-w / 2, h / 2, 0], U: [w, 0, 0], V: [0, -h, 0], N: [0, 0, 1], size: [w, h],
    flatO: [-w / 2, h / 2], flatU: [w, 0], flatV: [0, -h], eye: [0, 0, eyeZ],
  };
}

/** Off-axis projection for drawing particles and meshes through a wall (Kooima). */
export function surfaceViewProj(frame, eye, near = 0.05, far = 60) {
  const pa = v3.add(frame.O, frame.V), pb = v3.add(pa, frame.U), pc = frame.O;
  const vr = v3.norm(v3.sub(pb, pa)), vu = v3.norm(v3.sub(pc, pa));
  const vn = v3.norm(v3.cross(vr, vu));
  const va = v3.sub(pa, eye), vb = v3.sub(pb, eye), vc = v3.sub(pc, eye);
  const d = Math.max(-v3.dot(va, vn), 1e-3);
  const l = (v3.dot(vr, va) * near) / d, r = (v3.dot(vr, vb) * near) / d;
  const b = (v3.dot(vu, va) * near) / d, t = (v3.dot(vu, vc) * near) / d;
  const P = [
    (2 * near) / (r - l), 0, 0, 0,
    0, (2 * near) / (t - b), 0, 0,
    (r + l) / (r - l), (t + b) / (t - b), -(far + near) / (far - near), -1,
    0, 0, (-2 * far * near) / (far - near), 0,
  ];
  const M = [
    vr[0], vu[0], vn[0], 0, vr[1], vu[1], vn[1], 0, vr[2], vu[2], vn[2], 0,
    -v3.dot(vr, eye), -v3.dot(vu, eye), -v3.dot(vn, eye), 1,
  ];
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let row = 0; row < 4; row++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += P[k * 4 + row] * M[c * 4 + k];
      out[c * 4 + row] = s;
    }
  return out;
}

/** Bicubic (Bernstein) displacement for curved walls and columns. */
export function warpOffset(grid, u, v) {
  if (!grid) return [0, 0];
  const B = (t) => [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3];
  const bu = B(u), bv = B(v);
  let x = 0, y = 0;
  for (let j = 0; j < 4; j++)
    for (let i = 0; i < 4; i++) {
      const w = bu[i] * bv[j];
      x += grid[j * 4 + i][0] * w;
      y += grid[j * 4 + i][1] * w;
    }
  return [x, y];
}

/** Snap a dragged corner to corners of other surfaces. */
export function snapCorner(p, surfaces, selfId, radius = 0.012) {
  let best = null, bd = radius;
  for (const s of surfaces) {
    if (s.id === selfId || !s.on) continue;
    for (const c of s.corners) {
      const d = Math.hypot(c[0] - p[0], c[1] - p[1]);
      if (d < bd) { bd = d; best = c; }
    }
  }
  if (best) return { p: [...best], snapped: true };
  bd = radius * 0.7; // no corner near: rest on an edge instead, as a wall does on a floor
  for (const s of surfaces) {
    if (s.id === selfId || !s.on) continue;
    for (let i = 0; i < 4; i++) {
      const a = s.corners[i], b = s.corners[(i + 1) % 4], ex = b[0] - a[0], ey = b[1] - a[1];
      const t = clamp(((p[0] - a[0]) * ex + (p[1] - a[1]) * ey) / (ex * ex + ey * ey || 1)), q = [a[0] + ex * t, a[1] + ey * t], d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (d < bd) { bd = d; best = q; }
    }
  }
  return best ? { p: best, snapped: true } : { p, snapped: false };
}

export { applyH, m3 };
