// Camera-assisted mapping. The projector flashes a series of stripe patterns
// (Gray code); a phone camera held still watches. Every camera pixel then knows
// exactly which projector pixel it is looking at, whatever the angle. Flat walls
// show up as clean homographies in that data, so they can be found automatically,
// straightened from the camera's point of view, and joined where they meet.

import { applyH, homographyLSQ, isConvexQuad, m3, polygonArea, quadHomography, rng } from '../core/math.js';
import { levelFromWalls, makeSurface } from './geometry.js';

/** The list of frames to project. Each stripe is followed by its negative. */
export function scanPlan(width = 1920, height = 1080, cell = 10) {
  const nx = Math.ceil(width / cell), ny = Math.ceil(height / cell);
  const bx = Math.ceil(Math.log2(nx)), by = Math.ceil(Math.log2(ny));
  const steps = [{ kind: 'white' }, { kind: 'black' }];
  for (let b = bx - 1; b >= 0; b--) steps.push({ kind: 'x', bit: b, inv: 0 }, { kind: 'x', bit: b, inv: 1 });
  for (let b = by - 1; b >= 0; b--) steps.push({ kind: 'y', bit: b, inv: 0 }, { kind: 'y', bit: b, inv: 1 });
  return { nx, ny, bx, by, steps };
}

export const gray = (i) => i ^ (i >> 1);
const ungray = (g) => { let b = g; for (let s = g >> 1; s; s >>= 1) b ^= s; return b; };

/** Value of a pattern at projector position (u, v) in 0..1. */
export function patternAt(plan, step, u, v) {
  if (step.kind === 'white') return 1;
  if (step.kind === 'black') return 0;
  const n = step.kind === 'x' ? plan.nx : plan.ny;
  const i = Math.min(n - 1, Math.max(0, Math.floor((step.kind === 'x' ? u : v) * n)));
  return ((gray(i) >> step.bit) & 1) ^ step.inv;
}

/**
 * Decode captured greyscale frames (one per plan step, all w x h) into matches.
 * Returns arrays of camera index and projector coordinate for trusted pixels.
 */
export function decodeScan(plan, frames, w, h) {
  const n = w * h;
  const [white, black] = frames;
  let contrast = 0;
  for (let i = 0; i < n; i += 7) contrast = Math.max(contrast, white[i] - black[i]);
  const minC = Math.max(5, contrast * 0.1);
  const cx = new Int16Array(n), cy = new Int16Array(n), ok = new Uint8Array(n);
  let valid = 0;
  for (let i = 0; i < n; i++) {
    const c = white[i] - black[i];
    if (c < minC) continue;
    let gx = 0, gy = 0, weak = 0;
    for (let s = 2; s < plan.steps.length; s += 2) {
      const st = plan.steps[s];
      const d = frames[s][i] - frames[s + 1][i];
      // Stripe edges are ambiguous. Losing the finest bit is fine, losing more is not.
      if (Math.abs(d) < c * 0.12) weak += st.bit > 0 ? 1 : 0.4;
      if (d > 0) { if (st.kind === 'x') gx |= 1 << st.bit; else gy |= 1 << st.bit; }
    }
    if (weak >= 1) continue;
    const x = ungray(gx), y = ungray(gy);
    if (x >= plan.nx || y >= plan.ny) continue;
    cx[i] = x; cy[i] = y; ok[i] = 1; valid++;
  }
  return { w, h, cx, cy, ok, valid, coverage: valid / n, nx: plan.nx, ny: plan.ny };
}

/**
 * Find flat walls. RANSAC on small neighbourhoods proposes a wall, everything
 * consistent with it is claimed, repeat. Labels are cleaned with a majority vote.
 */
export function findPlanes(dec, { maxPlanes = 6, minShare = 0.05, tries = 260, seed = 11 } = {}) {
  const { w, h, cx, cy, ok, nx, ny } = dec;
  const R = rng(seed);
  const step = Math.max(1, Math.round(Math.sqrt((w * h) / 26000)));
  const gw = Math.floor(w / step), gh = Math.floor(h / step);
  const pts = [], at = new Int32Array(gw * gh).fill(-1);
  for (let y = 0; y < gh; y++)
    for (let x = 0; x < gw; x++) {
      const i = y * step * w + x * step;
      if (!ok[i]) continue;
      at[y * gw + x] = pts.length;
      pts.push({ c: [x * step, y * step], p: [(cx[i] + 0.5) / nx, (cy[i] + 0.5) / ny], g: [x, y], label: -1 });
    }
  const planes = [];
  if (pts.length < 60) return { planes, step, gw, gh, pts };
  const tol = 1.7; // in projector cells
  const dist = (H, q) => {
    const r = applyH(H, q.c);
    if (!(r[2] > 0)) return 1e9;
    return Math.hypot((r[0] - q.p[0]) * nx, (r[1] - q.p[1]) * ny);
  };
  while (planes.length < maxPlanes) {
    const free = pts.filter((q) => q.label < 0);
    if (free.length < pts.length * minShare) break;
    let best = null;
    for (let t = 0; t < tries; t++) {
      const q = free[Math.floor(R() * free.length)];
      const r = Math.max(4, Math.round((0.05 + 0.13 * R()) * gw));
      const near = [];
      for (let k = 0; k < 30 && near.length < 10; k++) {
        const x = q.g[0] + Math.round((R() * 2 - 1) * r), y = q.g[1] + Math.round((R() * 2 - 1) * r);
        if (x < 0 || y < 0 || x >= gw || y >= gh) continue;
        const j = at[y * gw + x];
        if (j >= 0 && pts[j].label < 0) near.push(pts[j]);
      }
      if (near.length < 7) continue;
      const H = homographyLSQ(near.map((p) => p.c), near.map((p) => p.p));
      if (!H || near.some((p) => dist(H, p) > tol * 1.2)) continue;
      let n = 0;
      for (let k = 0; k < free.length; k += 3) if (dist(H, free[k]) < tol) n++;
      if (!best || n > best.n) best = { n, H };
    }
    if (!best || best.n * 3 < pts.length * minShare) break;
    let H = best.H, inl = [];
    for (let it = 0; it < 6; it++) {
      inl = free.filter((q) => dist(H, q) < tol);
      if (inl.length < 20) break;
      H = homographyLSQ(inl.map((p) => p.c), inl.map((p) => p.p)) || H;
    }
    if (inl.length < pts.length * minShare) {
      if (planes.length) break;
      return { planes, step, gw, gh, pts };
    }
    const id = planes.length;
    inl.forEach((q) => { q.label = id; });
    planes.push({ H, count: inl.length });
  }
  // Reassign everything to its best wall, then smooth.
  for (let pass = 0; pass < 2; pass++) {
    for (const q of pts) {
      let b = -1, bd = tol * 1.6;
      planes.forEach((p, i) => { const d = dist(p.H, q); if (d < bd) { bd = d; b = i; } });
      q.label = b;
    }
    const next = pts.map((q) => {
      const votes = new Array(planes.length).fill(0);
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const x = q.g[0] + dx, y = q.g[1] + dy;
        if (x < 0 || y < 0 || x >= gw || y >= gh) continue;
        const j = at[y * gw + x];
        if (j >= 0 && pts[j].label >= 0) votes[pts[j].label]++;
      }
      let b = q.label;
      votes.forEach((v, i) => { if (v > (b < 0 ? 4 : votes[b])) b = i; });
      return b;
    });
    pts.forEach((q, i) => { q.label = next[i]; });
    planes.forEach((p, i) => {
      const inl = pts.filter((q) => q.label === i && dist(p.H, q) < tol);
      if (inl.length > 20) p.H = homographyLSQ(inl.map((a) => a.c), inl.map((a) => a.p)) || p.H;
      p.count = inl.length;
    });
  }
  return { planes, step, gw, gh, pts };
}

/** Largest all-true axis-aligned rectangle; `band` limits it to fixed rows. */
function largestRect(mask, gw, gh, band) {
  let best = { area: 0 };
  if (band) {
    const [t, b] = band;
    let run = 0;
    for (let x = 0; x <= gw; x++) {
      let full = x < gw, miss = 0;
      if (full) for (let y = t; y <= b; y++) if (!mask[y * gw + x] && ++miss > (b - t) * 0.03) { full = false; break; }
      if (full) run++;
      else {
        if (run * (b - t + 1) > best.area) best = { area: run * (b - t + 1), x0: x - run, x1: x - 1, y0: t, y1: b };
        run = 0;
      }
    }
    return best;
  }
  const hgt = new Int32Array(gw + 1);
  for (let y = 0; y < gh; y++) {
    const st = [];
    for (let x = 0; x <= gw; x++) {
      hgt[x] = x < gw && mask[y * gw + x] ? hgt[x] + 1 : 0;
      while (st.length && hgt[st[st.length - 1]] >= hgt[x]) {
        const H = hgt[st.pop()], L = st.length ? st[st.length - 1] + 1 : 0;
        if (H * (x - L) > best.area) best = { area: H * (x - L), x0: L, x1: x - 1, y0: y - H + 1, y1: y };
      }
      st.push(x);
    }
  }
  return best;
}

/**
 * Tell floors and ceilings from walls by how the planes sit in the photo: a floor
 * runs along the feet of the walls, a ceiling along their tops.
 */
function planeRoles({ planes, gw, gh, pts }) {
  const L = new Int8Array(gw * gh).fill(-1), n = planes.length, roles = new Array(n).fill('wall');
  for (const q of pts) L[q.g[1] * gw + q.g[0]] = q.label;
  const over = Array.from({ length: n }, () => new Array(n).fill(0)), beside = Array.from({ length: n }, () => new Array(n).fill(0)), at = Array.from({ length: n }, () => new Array(n).fill(0));
  const next = (x, y, dx, dy) => { for (let k = 1; k < 5; k++) { const X = x + dx * k, Y = y + dy * k; if (X >= gw || Y >= gh) return -1; const l = L[Y * gw + X]; if (l >= 0) return l; } return -1; };
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    const a = L[y * gw + x]; if (a < 0) continue;
    if (y + 1 < gh && L[(y + 1) * gw + x] !== a) { const b = next(x, y, 0, 1); if (b >= 0 && b !== a) { over[a][b]++; at[a][b] += y; } }
    if (x + 1 < gw && L[y * gw + x + 1] !== a) { const b = next(x, y, 1, 0); if (b >= 0 && b !== a) { beside[a][b]++; beside[b][a]++; } }
  }
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
    if (a === b || over[a][b] < gw * 0.07 || over[a][b] < 1.4 * beside[a][b] || over[a][b] < 2 * over[b][a]) continue;
    if (at[a][b] / over[a][b] > gh * 0.42) roles[b] = 'floor'; else roles[a] = 'ceiling';
  }
  return roles.includes('wall') ? roles : roles.map(() => 'wall');
}

/**
 * Turn planes into surfaces. Walls become rectangles that look upright and square
 * from where the camera stood, joined where they meet. Floors are then laid out from
 * the walls, because a camera at eye height sees a floor too steeply to square it.
 */
export function planesToSurfaces(found, opts = {}) {
  const { planes, step, gw, gh, pts } = found;
  if (!planes.length) return [];
  const roles = planeRoles(found);
  const masks = planes.map(() => new Uint8Array(gw * gh));
  for (const q of pts) if (q.label >= 0) masks[q.label][q.g[1] * gw + q.g[0]] = 1;
  for (const m of masks) {
    // Fill speckle holes left by stripe edges.
    for (let pass = 0; pass < 3; pass++) {
      const src = m.slice();
      for (let y = 1; y < gh - 1; y++) for (let x = 1; x < gw - 1; x++) {
        if (src[y * gw + x]) continue;
        let n = 0;
        for (let d = 0; d < 9; d++) n += src[(y + ((d / 3) | 0) - 1) * gw + x + (d % 3) - 1];
        if (n >= 5) m[y * gw + x] = 1;
      }
    }
  }
  let rects = masks.map((m, i) => ({ ...largestRect(m, gw, gh), i })).filter((r) => roles[r.i] === 'wall' && r.area > gw * gh * 0.01);

  // Neighbouring walls get one common top and bottom so their corners can meet.
  if (rects.length > 1) {
    const solo = rects.reduce((s, r) => s + r.area, 0);
    let best = { total: 0 };
    const tops = [...new Set(rects.map((r) => r.y0))], bots = [...new Set(rects.map((r) => r.y1))];
    const T = [Math.max(...tops), ...tops], B = [Math.min(...bots), ...bots];
    for (const t of T) for (const b of B) {
      if (b - t < gh * 0.12) continue;
      const set = rects.map((r) => ({ ...largestRect(masks[r.i], gw, gh, [t, b]), i: r.i }));
      const total = set.reduce((s, r) => s + r.area, 0);
      if (set.every((r) => r.area > gw * gh * 0.01) && total > best.total) best = { total, set };
    }
    if (best.total > solo * 0.62) rects = best.set;
  }

  // Where two rectangles nearly touch, put both edges on the line where the walls meet.
  const edges = rects.map((r) => ({ ...r, L: r.x0, Rr: r.x1 + 1, T: r.y0, B: r.y1 + 1 }));
  edges.sort((a, b) => a.L - b.L);
  for (let k = 0; k + 1 < edges.length; k++) {
    const a = edges[k], b = edges[k + 1];
    if (Math.abs(b.L - a.Rr) < gw * 0.06 && a.T === b.T && a.B === b.B) {
      const x = (a.Rr + b.L) / 2;
      a.Rr = x; b.L = x; a.join = b.joinL = true;
    }
  }
  const out = edges.map((r) => {
    const cam = [[r.L, r.T], [r.Rr, r.T], [r.Rr, r.B], [r.L, r.B]].map((p) => [p[0] * step, p[1] * step]);
    return { plane: r.i, cam, corners: cam.map((p) => applyH(planes[r.i].H, p).slice(0, 2)), join: r.join };
  });
  for (let k = 0; k + 1 < out.length; k++) {
    if (!out[k].join) continue;
    for (const [a, b] of [[1, 0], [2, 3]]) {
      const p = out[k].corners[a], q = out[k + 1].corners[b];
      const m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      out[k].corners[a] = [...m]; out[k + 1].corners[b] = [...m];
    }
  }
  const walls = out.filter((s) => isConvexQuad(s.corners) && Math.abs(polygonArea(s.corners)) > 0.004).map((s) => ({ ...s, kind: 'wall', H: planes[s.plane].H }));
  for (const kind of ['floor', 'ceiling']) {
    const k = roles.map((r, i) => (r === kind ? i : -1)).filter((i) => i >= 0).sort((a, b) => planes[b].count - planes[a].count)[0];
    if (k === undefined || !walls.length) continue;
    const back = m3.inv(planes[k].H);
    // Come forward only as far as the camera really saw lit ground.
    const seen = (q) => { const Q = quadHomography(q); let ok = 0, n = 0; if (!Q) return false; for (let v = kind === 'floor' ? 0.35 : 0.05; v < (kind === 'floor' ? 1 : 0.7); v += 0.15) for (let u = 0.12; u < 0.95; u += 0.15) { const c = applyH(back, applyH(Q, [u, v])), x = Math.round(c[0] / step), y = Math.round(c[1] / step); n++; if (x >= 0 && y >= 0 && x < gw && y < gh && masks[k][y * gw + x]) ok++; } return ok > n * 0.72; };
    const got = levelFromWalls(walls.map((w) => makeSurface(w.corners, { kind: 'wall' })), opts.room, kind, { depth: 3, fits: seen });
    if (got) walls.push({ plane: k, kind, corners: got.corners, cam: got.corners.map((p) => applyH(back, p).slice(0, 2)), H: planes[k].H });
  }
  return walls;
}

/** One call from frames to surfaces. */
export function solveScan(plan, frames, w, h, opts) {
  const dec = decodeScan(plan, frames, w, h);
  if (dec.coverage < 0.03) return { ok: false, reason: 'dark', coverage: dec.coverage, surfaces: [] };
  const found = findPlanes(dec, opts);
  const surfaces = planesToSurfaces(found, opts);
  return { ok: surfaces.length > 0, reason: surfaces.length ? '' : 'noplanes', coverage: dec.coverage, planes: found.planes.length, surfaces };
}
