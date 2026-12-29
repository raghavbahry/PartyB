// Turns "four corners per wall" into a real 3D model of the room.
//
// A projector is a camera run backwards. If we know where a flat rectangle lands
// in the projector's image, we can recover where that rectangle is in space
// (Zhang's plane-based calibration). Walls that share a corner must agree on the
// depth of that corner, which fixes their relative size. The result is a set of
// planes in one shared world, so scenes can render through all of them at once.
//
// Conventions
//   corners : TL, TR, BR, BL in projector image space, 0..1, y down
//   camera  : projector at the origin, +x right, +y down, +z out of the lens
//   stage   : +x right, +y up, +z toward the audience, wall near z = 0, and the
//             tallest extent of the mapped area is 2 units

import { applyH, clamp, isConvexQuad, m3, polygonArea, quadHomography, v3 } from '../core/math.js';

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
    shape: 'quad',
    points: null, // custom polygon in 0..1 surface space
    feather: 0.004,
    gain: 1,
    tint: [1, 1, 1],
    widthCm: 0,
    warp: null, // 4x4 grid of [dx, dy] offsets in projector space
    ...extra,
  };
}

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

/**
 * Full solve. Returns per-surface frames in stage space plus the audience eye.
 * Never throws and never returns NaN: a hopeless quad is treated as a flat wall.
 */
export function solveRoom(allSurfaces, opts = {}) {
  const aspect = opts.aspect || 16 / 9;
  const shift = opts.lensShift || 0;
  const list = allSurfaces.filter((s) => s.on && isConvexQuad(s.corners));
  if (!list.length) return { frames: [], eye: [0, 0, 3.4], focal: 1, confidence: 0, links: 0 };

  const { f, confidence } = estimateFocal(list, aspect, opts.throwRatio || 1.2, shift);
  const poses = list.map((s) => poseOf(s, f, aspect, shift));

  // Resolve relative scale by walking shared corners from the largest surface.
  const scale = new Array(list.length).fill(0);
  const order = list.map((s, i) => [Math.abs(polygonArea(s.corners)), i]).sort((a, b) => b[0] - a[0]).map((x) => x[1]);
  const parent = new Array(list.length).fill(-1);
  let links = 0;
  const measured = (i) => (list[i].widthCm > 0 ? list[i].widthCm / v3.len(poses[i].U) : 0);
  const shared = (i, j) => {
    const out = [];
    for (let a = 0; a < 4; a++)
      for (let b = 0; b < 4; b++) {
        const p = list[i].corners[a], q = list[j].corners[b];
        if (Math.hypot(p[0] - q[0], p[1] - q[1]) < SNAP) out.push([a, b]);
      }
    return out;
  };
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
        const pairs = shared(i, j);
        if (!pairs.length) continue;
        const pi = cornerPoints(poses[i]), pj = cornerPoints(poses[j]);
        let r = 0;
        for (const [a, b] of pairs) r += pi[a][2] / pj[b][2];
        scale[j] = (scale[i] * r) / pairs.length;
        parent[j] = i;
        links++;
        queue.push(j);
      }
    }
  }

  // Camera space, y up and z toward the audience.
  const flip = (p) => [p[0], -p[1], -p[2]];
  const cam = poses.map((p, i) => ({
    O: flip(v3.mul(p.t, scale[i])),
    U: flip(v3.mul(p.U, scale[i])),
    V: flip(v3.mul(p.V, scale[i])),
  }));

  // Stage orientation: face the area-weighted average normal, keep gravity plausible.
  let normal = [0, 0, 0], centre = [0, 0, 0], area = 0, up = [0, 0, 0];
  for (const c of cam) {
    const n = v3.cross(c.V, c.U); // V points down, so V x U faces the audience
    const a = v3.len(n);
    const nn = n[2] < 0 ? v3.mul(n, -1) : n;
    normal = v3.add(normal, nn);
    centre = v3.mad(centre, v3.mad(v3.mad(c.O, c.U, 0.5), c.V, 0.5), a);
    up = v3.mad(up, c.V, -a / (v3.len(c.V) || 1));
    area += a;
  }
  centre = v3.mul(centre, 1 / area);
  let z = v3.norm(normal);
  if (z[2] < 0.15) z = [0, 0, 1];
  let y = v3.sub(up, v3.mul(z, v3.dot(up, z)));
  if (v3.len(y) < 1e-3) y = [0, 1, 0];
  y = v3.norm(y);
  const x = v3.norm(v3.cross(y, z));
  y = v3.cross(z, x);
  const toStage = (p) => {
    const d = v3.sub(p, centre);
    return [v3.dot(d, x), v3.dot(d, y), v3.dot(d, z)];
  };

  let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  const raw = cam.map((c) => {
    const O = toStage(c.O);
    const pts = [O, toStage(v3.add(c.O, c.U)), toStage(v3.add(v3.add(c.O, c.U), c.V)), toStage(v3.add(c.O, c.V))];
    for (const p of pts) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
    return pts;
  });
  const S = 2 / Math.max(hi[1] - lo[1], (hi[0] - lo[0]) / 3.2, 1e-6);
  const off = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, 0];
  const place = (p) => v3.mul(v3.sub(p, off), S);

  const lens = place(toStage([0, 0, 0]));
  const dist = clamp(v3.len(lens), 1.8, 9);
  const sweet = opts.sweet || [0, 0, 1];
  let eye = opts.viewer === 'projector' && lens[2] > 0.8 ? lens : [sweet[0] * 2, sweet[1] * 1.2, dist * (sweet[2] || 1)];
  if (!eye.every(Number.isFinite)) eye = [0, 0, 3.4];

  const frames = list.map((s, i) => {
    const p = raw[i].map(place);
    const U = v3.sub(p[1], p[0]), V = v3.sub(p[3], p[0]);
    return {
      id: s.id, surface: s,
      O: p[0], U, V, N: v3.norm(v3.cross(V, U)),
      size: [v3.len(U), v3.len(V)],
      corners: p, parent: parent[i],
      H: quadHomography(s.corners),
      px: projectedSize(s.corners, aspect),
    };
  });
  unfold(frames, eye);
  const ok = frames.every((fr) => [...fr.O, ...fr.U, ...fr.V].every(Number.isFinite));
  if (!ok) return solveRoom([makeSurface([[0, 0], [1, 0], [1, 1], [0, 1]])], opts);
  return { frames, eye, focal: f, throwRatio: f / aspect, confidence, links, lens, bounds: { lo: place(lo), hi: place(hi) } };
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
function unfold(frames, eye) {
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
  // Slide children so shared corners coincide on the sheet.
  const done = new Set();
  const settle = (i, guard = 0) => {
    const f = frames[i];
    if (done.has(i) || guard > 8) return;
    done.add(i);
    if (f.parent < 0 || !frames[f.parent]) return;
    settle(f.parent, guard + 1);
    const p = frames[f.parent];
    const uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
    let dx = 0, dy = 0, n = 0;
    for (let a = 0; a < 4; a++)
      for (let b = 0; b < 4; b++) {
        const q = p.surface.corners[a], r = f.surface.corners[b];
        if (Math.hypot(q[0] - r[0], q[1] - r[1]) > SNAP) continue;
        const at = (g, k) => [g.flatO[0] + g.flatU[0] * uv[k][0] + g.flatV[0] * uv[k][1], g.flatO[1] + g.flatU[1] * uv[k][0] + g.flatV[1] * uv[k][1]];
        const P = at(p, a), R = at(f, b);
        dx += P[0] - R[0]; dy += P[1] - R[1]; n++;
      }
    if (n) { f.flatO[0] += dx / n; f.flatO[1] += dy / n; }
  };
  frames.forEach((_, i) => settle(i));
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
  return best ? { p: [...best], snapped: true } : { p, snapped: false };
}

export { applyH, m3 };
