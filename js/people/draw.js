// Puts the cast on screen: bones and cloth go up as textures, then a shadow map from
// the key lamp, a mirrored pass for the floor, and a multisampled pass for the picture.

import { surfaceViewProj } from '../map/geometry.js';
import { CUT_NONE } from './wardrobe.js';
import { FABRIC, FS_AIR, FS_CLOTH, FS_DEPTH, FS_GEM, FS_HAIR, FS_PERSON, FS_RESOLVE, LIGHT, OUT, VS_AIR, VS_CLOTH, VS_GEM, VS_HAIR, VS_PERSON } from './glsl.js';
import { MANE_H, NODES } from './hair.js';

export const ROWS = 8, CLOTH_W = 64, CLOTH_H = 512, BONE_W = 384;
const STILL = new Float32Array(12), V3 = (v) => [v[0], v[1], v[2]];
const BODY = [['pos', 0, 4], ['nrm', 1, 4], ['cloth', 2, 4], ['cnrm', 3, 4], ['leg', 4, 2], ['smile', 5, 4], ['blink', 6, 4]];
const PART = [['pos', 0, 4], ['nrm', 1, 4], ['smile', 5, 4], ['blink', 6, 4]];

/** Small solids for jewellery, all of about unit size. */
function solids() {
  const make = (rows, cols, f) => {
    const p = [], n = [], x = [], e = 4e-3;
    for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) {
      const a = f(i / rows, j / cols), u = f(Math.min(i / rows + e, 1), j / cols), u0 = f(Math.max(i / rows - e, 0), j / cols), v = f(i / rows, j / cols + e), v0 = f(i / rows, j / cols - e);
      const du = u.map((q, k) => q - u0[k]), dv = v.map((q, k) => q - v0[k]); let m = [dv[1] * du[2] - dv[2] * du[1], dv[2] * du[0] - dv[0] * du[2], dv[0] * du[1] - dv[1] * du[0]]; let l = Math.hypot(...m); if (l < 1e-12) { m = a; l = Math.hypot(...a) || 1; }
      p.push(...a); n.push(m[0] / l, m[1] / l, m[2] / l);
    }
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const a = i * (cols + 1) + j, b = a + cols + 1; x.push(a, b, a + 1, a + 1, b, b + 1); }
    return { p: new Float32Array(p), n: new Float32Array(n), x: new Uint16Array(x) };
  };
  const T = Math.PI * 2, lathe = (prof) => (t, a) => { const k = t * (prof.length - 1), i = Math.min(Math.floor(k), prof.length - 2), f = k - i, r = prof[i][0] + (prof[i + 1][0] - prof[i][0]) * f, y = prof[i][1] + (prof[i + 1][1] - prof[i][1]) * f; return [Math.cos(a * T) * r, y, Math.sin(a * T) * r]; };
  return {
    bead: make(6, 9, (t, a) => [Math.sin(t * Math.PI) * Math.cos(a * T), Math.cos(t * Math.PI), Math.sin(t * Math.PI) * Math.sin(a * T)]),
    ring: make(6, 26, (t, a) => { const c = Math.cos(t * T), s = Math.sin(t * T); return [Math.cos(a * T) * (1 + 0.085 * c), 0.085 * s, Math.sin(a * T) * (1 + 0.085 * c)]; }),
    bell: make(9, 12, lathe([[0, 1], [0.14, 0.98], [0.2, 0.85], [0.32, 0.72], [0.62, 0.45], [0.86, 0.05], [1, -0.25], [0.96, -0.36], [0.78, -0.3], [0, 0]])),
    coin: make(5, 16, lathe([[0, 0.1], [0.75, 0.1], [0.82, 0.16], [1, 0.12], [1, -0.12], [0, -0.12]])),
    spike: make(6, 10, lathe([[0, 1], [1, 1], [0.8, 0.6], [0.45, 0], [0.3, -0.6], [0.32, -1], [0, -1]])),
    rod: make(6, 8, lathe([[0, 1], [0.9, 1], [1, 0.94], [1, -0.94], [0.9, -1], [0, -1]])),
    pole: make(2, 30, lathe([[1, 0], [1, 1]])),
    hoop: make(8, 72, (t, a) => { const c = Math.cos(t * T), s = Math.sin(t * T); return [Math.cos(a * T) * (1 + 0.034 * c), 0.034 * s, Math.sin(a * T) * (1 + 0.034 * c)]; }),
    bent: make(7, 44, (t, a) => { const c = Math.cos(t * T), s = Math.sin(t * T); return [Math.cos(a * T) * (1 + 0.068 * c), 0.068 * s, Math.sin(a * T) * (1 + 0.068 * c)]; }),
    hat: make(14, 40, (t, a) => { const [x, y, z] = lathe([[0, 0.86], [0.6, 0.86], [0.655, 0.82], [0.64, 0.6], [0.6, 0.2], [0.605, 0.04], [0.68, 0.0], [0.9, 0.02], [1, 0.05], [1.0, 0.03], [0.9, -0.01], [0.62, -0.03], [0, -0.03]])(t, a), r = Math.hypot(x, z); return [x, y + (r > 0.63 ? 0.16 * Math.pow(Math.abs(Math.cos(a * T)), 3) * (r - 0.63) / 0.37 : 0), z * 1.12]; }),
    flame: make(9, 12, lathe([[0, -0.4], [0.42, -0.26], [0.6, 0.02], [0.52, 0.36], [0.34, 0.74], [0.16, 1.12], [0, 1.5]])),
    plume: plume(),
    leaf: make(3, 4, (t, a) => { const w = Math.sin(Math.PI * (0.12 + t * 0.8)); return [(a - 0.5) * 1.5 * w, (0.5 - t) * 2, 0.35 * Math.cos((a - 0.5) * 3) * w - 0.5 * t * t]; }),
    turban: make(44, 64, (t, a) => { // six metres of cotton wound on the diagonal, meeting in a point over the brow
      const w = a * T, f = Math.sin(w), side = Math.abs(Math.cos(w)), dome = Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, (t - 0.3) / 0.7), 2.6))), rim = Math.pow(Math.min(1, t / 0.3), 0.5), turn = (t * 7.5 - (f > 0 ? 1 - side : 0) * 1.9 + side * 0.5 + 8) % 1, fold = 0.0085 * Math.pow(turn, 0.7) * (1 - Math.pow(turn, 10)) * (1 - 0.6 * t), r = (0.088 + 0.03 * rim) * dome + fold * (t < 0.97 ? dome : 0);
      return [Math.cos(w) * r * 0.94, -0.03 + t * 0.186 + 0.02 * f * (1 - t) + (f > 0 ? 0.016 * (1 - side) * (1 - t) : 0) - 0.02 * side * (1 - t), Math.sin(w) * r * 1.12]; }),
    petal: make(4, 8, lathe([[0, 1], [0.55, 0.55], [0.75, 0], [0.5, -0.6], [0, -0.9]])),
  };
}

/** One ostrich feather, a unit tall: a bending shaft with soft barbs down both sides. */
function plume() {
  const p = [], n = [], x = [], N = 36, R = (i) => { const v = Math.sin(i * 91.7 + 4.1) * 4375.5; return v - Math.floor(v); }, spine = (t) => [0, t * (1 - 0.1 * t * t), -0.3 * Math.pow(t, 2.3)];
  for (const s of [-1, 1]) for (let i = 0; i < N; i++) {
    const t = 0.07 + (0.93 * (i + 0.5 * (s > 0 ? 1 : 0))) / N, L = 0.25 * Math.pow(Math.sin(Math.PI * (0.1 + 0.83 * t)), 0.55) * (0.8 + 0.35 * R(i + s * 40)), c = spine(t), up = 0.34 + 0.75 * t * t + 0.16 * (R(i * 3 + s) - 0.5), z = 0.5 * (R(i * 7 + s * 3) - 0.5), w = 0.021 * (0.8 + 0.5 * R(i * 5 + s)), at = p.length / 3;
    for (let k = 0; k <= 3; k++) { const u = k / 3, q = [c[0] + s * L * u * (1 - 0.18 * u * u), c[1] + L * (up * u - 0.62 * u * u), c[2] + L * z * u - 0.12 * L * u * u], h = w * (1 - 0.72 * u); p.push(q[0], q[1] - h, q[2], q[0], q[1] + h, q[2]); for (let j = 0; j < 2; j++) { const m = [s * 0.35 * u + 0.2 * (R(i + k) - 0.5), 0.25, 1], l = Math.hypot(...m); n.push(m[0] / l, m[1] / l, m[2] / l); } }
    for (let k = 0; k < 3; k++) { const a = at + k * 2; x.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
  }
  for (let k = 0; k <= 8; k++) { const c = spine(k / 8), w = 0.008 * (1.2 - k / 8); p.push(c[0] - w, c[1], c[2] + 0.004, c[0] + w, c[1], c[2] + 0.004); n.push(0, 0, 1, 0, 0, 1); if (k) { const a = p.length / 3 - 4; x.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } }
  return { p: new Float32Array(p), n: new Float32Array(n), x: new Uint16Array(x) };
}

export class Company {
  constructor(gpu, head) {
    this.g = gpu; const gl = gpu.gl;
    const frag = (body) => head + LIGHT + FABRIC + body + OUT;
    this.pPerson = gpu.program(frag(FS_PERSON), VS_PERSON, 'people');
    this.pCloth = gpu.program(frag(FS_CLOTH), VS_CLOTH, 'cloth');
    this.pGem = gpu.program(frag(FS_GEM), VS_GEM, 'jewels');
    this.pAir = gpu.program(frag(FS_AIR), VS_AIR, 'petals');
    this.pHair = gpu.program(frag(FS_HAIR), VS_HAIR, 'hair');
    this.pHairD = gpu.program(FS_DEPTH, VS_HAIR, 'hair shadow');
    this.pPersonD = gpu.program(FS_DEPTH, VS_PERSON, 'people shadow');
    this.pClothD = gpu.program(FS_DEPTH, VS_CLOTH, 'cloth shadow');
    this.pGemD = gpu.program(FS_DEPTH, VS_GEM, 'jewel shadow');
    this.pResolve = gpu.program(FS_RESOLVE, undefined, 'people resolve');
    this.all = [this.pPerson, this.pCloth, this.pGem, this.pAir, this.pHair, this.pHairD, this.pPersonD, this.pClothD, this.pGemD, this.pResolve];
    this.meshes = new Map(); this.pics = new Map(); this.grids = new Map(); this.gems = new Map();
    this.bones = gpu.texture(BONE_W, ROWS * 2, { format: 'rgba32f', filter: 'nearest' }); this.boneData = new Float32Array(BONE_W * ROWS * 2 * 4); this.mane = gpu.texture(NODES, MANE_H, { format: 'rgba32f', filter: 'nearest' }); this.manes = new Map();
    this.cloth = gpu.texture(CLOTH_W, CLOTH_H, { format: 'rgba32f', filter: 'nearest' });
    this.shadow = gpu.depthMap(1536); this.flat = gpu.depthMap(768); // the second is a plain cut-out of the cast, for the footlights
    this.solid = {};
    for (const [k, s] of Object.entries(solids())) this.solid[k] = { p: this.buffer(s.p), n: this.buffer(s.n), x: this.buffer(s.x, gl.ELEMENT_ARRAY_BUFFER), count: s.x.length };
  }
  ready() { return this.all.map((p) => p.ready()).every(Boolean); }
  buffer(data, kind) {
    const gl = this.g.gl, b = gl.createBuffer(), t = kind || gl.ARRAY_BUFFER;
    gl.bindVertexArray(null); gl.bindBuffer(t, b); gl.bufferData(t, data, gl.STATIC_DRAW); gl.bindVertexArray(this.g.vao); return b;
  }
  picture(name, bmp, repeat) { let p = this.pics.get(name); if (!p) { p = this.g.picture(bmp, { repeat }); this.pics.set(name, p); } return p; }

  /** One vertex array per part of a person: body, eyes, lashes, hair, shoes. */
  mesh(ch, rig) {
    let m = this.meshes.get(ch.name); if (m) return m;
    const gl = this.g.gl, raw = (pk) => new Uint8Array(pk.buffer, pk.at), B = this.buffer(raw(ch)), BI = this.buffer(raw(ch), gl.ELEMENT_ARRAY_BUFFER), R = this.buffer(raw(rig)), RI = this.buffer(raw(rig), gl.ELEMENT_ARRAY_BUFFER);
    const T = { i1: gl.BYTE, u1: gl.UNSIGNED_BYTE, i2: gl.SHORT, u2: gl.UNSIGNED_SHORT };
    const attr = (buf, a, loc, norm = false) => { gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, a[2], T[a[3]], norm, 0, a[0]); };
    const skin = (buf, bones, w) => { gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(8); gl.vertexAttribIPointer(8, 4, gl.UNSIGNED_BYTE, 0, bones[0]); attr(buf, w, 9, true); };
    m = {};
    let vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    for (const [k, loc] of BODY) attr(B, ch.arrays[k], loc);
    attr(R, rig.arrays.uv, 7, true); skin(R, rig.arrays.bones, rig.arrays.weights); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, RI);
    m.body = { vao, count: rig.arrays.index[1] * 3, at: rig.arrays.index[0], uvs: 1 };
    for (const slot of Object.keys(ch.parts)) {
      vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      for (const [k, loc] of PART) attr(B, ch.arrays[`${slot}.${k}`], loc);
      attr(B, ch.arrays[`${slot}.uv`], 7, true); skin(B, ch.arrays[`${slot}.bones`], ch.arrays[`${slot}.weights`]); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, BI);
      if (slot.startsWith('hair')) { // which way each strand runs, averaged over its neighbours so highlights flow
        const P = ch.views[`${slot}.pos`], U = ch.views[`${slot}.uv`], I = ch.views[`${slot}.index`], t = new Float32Array((P.length / 4) * 3);
        for (let i = 0; i < I.length; i += 3) { const [a, b, c] = [I[i], I[i + 1], I[i + 2]], e = [0, 1, 2].map((k) => P[b * 4 + k] - P[a * 4 + k]), f = [0, 1, 2].map((k) => P[c * 4 + k] - P[a * 4 + k]), u1 = U[b * 2] - U[a * 2], v1 = U[b * 2 + 1] - U[a * 2 + 1], u2 = U[c * 2] - U[a * 2], v2 = U[c * 2 + 1] - U[a * 2 + 1], s = Math.sign(u1 * v2 - u2 * v1) || 1; for (const q of [a, b, c]) for (let k = 0; k < 3; k++) t[q * 3 + k] += (f[k] * u1 - e[k] * u2) * s; }
        const at = new Map(); for (let i = 0; i < t.length / 3; i++) { const key = `${P[i * 4]},${P[i * 4 + 1]},${P[i * 4 + 2]}`, o = at.get(key); if (o) o.push(i); else at.set(key, [i]); }
        for (const g of at.values()) if (g.length > 1) { const s = [0, 0, 0]; for (const i of g) { const w = t[i * 3] * t[g[0] * 3] + t[i * 3 + 1] * t[g[0] * 3 + 1] + t[i * 3 + 2] * t[g[0] * 3 + 2] < 0 ? -1 : 1; for (let k = 0; k < 3; k++) s[k] += t[i * 3 + k] * w; } for (const i of g) for (let k = 0; k < 3; k++) t[i * 3 + k] = s[k]; }
        for (let i = 0; i < t.length; i += 3) { const l = Math.hypot(t[i], t[i + 1], t[i + 2]) || 1; t[i] /= l; t[i + 1] /= l; t[i + 2] /= l; }
        gl.bindBuffer(gl.ARRAY_BUFFER, null); const tb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, tb); gl.bufferData(gl.ARRAY_BUFFER, t, gl.STATIC_DRAW); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, BI);
      }
      m[slot] = { vao, count: ch.arrays[`${slot}.index`][1] * 3, at: ch.arrays[`${slot}.index`][0], uvs: 1 };
    }
    // under a tailored outfit only the skin that shows is drawn
    for (const slot of Object.keys(ch.parts).flatMap((s) => [`${s}.skin`, `${s}.shod`])) {
      const sk = ch.arrays[slot]; if (!sk) continue; vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      for (const [k, loc] of BODY) attr(B, ch.arrays[k], loc);
      attr(R, rig.arrays.uv, 7, true); skin(R, rig.arrays.bones, rig.arrays.weights); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, BI); m[slot] = { vao, count: sk[1] * 3, at: sk[0] };
    }
    gl.bindVertexArray(this.g.vao); this.meshes.set(ch.name, m); return m;
  }

  grid(c, r) {
    const key = `${c}x${r}`; let e = this.grids.get(key);
    if (!e) {
      const gl = this.g.gl, x = new Uint32Array(c * r * 6); let k = 0;
      for (let j = 0; j < r; j++) for (let i = 0; i < c; i++) { const a = j * (c + 1) + i, b = a + c + 1; x[k++] = a; x[k++] = b; x[k++] = a + 1; x[k++] = a + 1; x[k++] = b; x[k++] = b + 1; }
      const vao = gl.createVertexArray(), ib = this.buffer(x, gl.ELEMENT_ARRAY_BUFFER); gl.bindVertexArray(vao); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bindVertexArray(this.g.vao);
      e = { vao, count: x.length }; this.grids.set(key, e);
    }
    return e;
  }

  /** Instances never move relative to their bone, so they are uploaded once. */
  gem(fig) {
    let e = this.gems.get(fig.gems); if (e) { e.used = this.tick; return e; }
    const gl = this.g.gl; e = { used: this.tick, sets: [], bufs: [] };
    for (const [shape, data] of Object.entries(fig.gems)) {
      const s = this.solid[shape], vao = gl.createVertexArray(), b = this.buffer(data); gl.bindVertexArray(vao);
      for (const [buf, loc] of [[s.p, 0], [s.n, 1]]) { gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0); }
      gl.bindBuffer(gl.ARRAY_BUFFER, b); for (let i = 0; i < 4; i++) { gl.enableVertexAttribArray(10 + i); gl.vertexAttribPointer(10 + i, 4, gl.FLOAT, false, 64, i * 16); gl.vertexAttribDivisor(10 + i, 1); }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, s.x); e.sets.push({ vao, count: s.count, n: data.length / 16 }); e.bufs.push(b);
    }
    gl.bindVertexArray(this.g.vao); this.gems.set(fig.gems, e); return e;
  }

  /** Send this frame's poses and cloth. */
  upload(figs, clothData, clothRows) {
    const gl = this.g.gl; this.tick = (this.tick || 0) + 1;
    for (const [k, e] of this.gems) if (this.tick - e.used > 600) { for (const s of e.sets) gl.deleteVertexArray(s.vao); for (const b of e.bufs) gl.deleteBuffer(b); this.gems.delete(k); }
    figs.slice(0, ROWS).forEach((f, r) => { this.boneData.set(f.bones, r * BONE_W * 4); this.boneData.set(f.r.dq, (r + ROWS) * BONE_W * 4); });
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.bones.tex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, BONE_W, ROWS * 2, gl.RGBA, gl.FLOAT, this.boneData);
    let row = 0; for (const f of figs) if (f.mane && row + f.mane.G <= MANE_H) { gl.bindTexture(gl.TEXTURE_2D, this.mane.tex); f.mane.row = row; gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, row, NODES, f.mane.G, gl.RGBA, gl.FLOAT, f.mane.tex); row += f.mane.G; }
    for (const [k, e] of this.manes) if (this.tick - e.used > 600) { gl.deleteVertexArray(e.vao); gl.deleteBuffer(e.b); this.manes.delete(k); }
    if (clothRows) { gl.bindTexture(gl.TEXTURE_2D, this.cloth.tex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, CLOTH_W, Math.min(CLOTH_H, clothRows), gl.RGBA, gl.FLOAT, clothData); }
  }

  strands(m) {
    let e = this.manes.get(m); if (!e) { const gl = this.g.gl, b = this.buffer(m.data), vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b); for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(10 + i); gl.vertexAttribPointer(10 + i, 4, gl.FLOAT, false, 48, i * 16); gl.vertexAttribDivisor(10 + i, 1); } gl.bindVertexArray(this.g.vao); e = { vao, b }; this.manes.set(m, e); } e.used = this.tick; return e;
  }

  /** One pass over the whole cast. `depth` picks the cheap shaders for the shadow map. */
  pass(figs, u, depth = false) {
    const gl = this.g.gl, P = depth ? this.pPersonD : this.pPerson, C = depth ? this.pClothD : this.pCloth, G = depth ? this.pGemD : this.pGem, a2c = !depth && u.smooth;
    const tri = (m) => { gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, m.at); };
    P.use({ uClipY: -99, ...u, uBones: this.bones, uMirror: u.uMirror ?? -99, uSkirt: [0, 0, 0, 0] });
    figs.forEach((f, r) => {
      if (f.unseen) return; const m = this.mesh(f.ch, f.rig), pic = (n) => this.picture(n, f.pics[n]), o = f.outfit;
      P.set({ uRow: r, uFace: f.face, uBody: f.body, uFaceY: [f.ch.joints[10][1] - 0.02, 0], uStatue: f.statue || [0, 0, 0, 0], uTop: o.top || CUT_NONE.top, uTopB: o.topB || CUT_NONE.topB, uTopC: o.topC || CUT_NONE.topC, uBot: o.bot || CUT_NONE.bot, uBotB: o.botB || CUT_NONE.botB, uMore: o.more || CUT_NONE.more, uHose: o.hose || CUT_NONE.hose, uMask: f.mask || [0, 0, 0, 0], uFab: o.fab, uTone: f.tone, uMake: f.make, uLip: f.lip, uHairC: f.hairC });
      P.set({ uKind: 0, uTex: pic(f.skin), uPaint: pic('paint.webp') }); tri((f.fit && m[`${f.fit}.${f.shoe ? 'shod' : 'skin'}`]) || m.body);
      if (f.fit) { const nm = `${f.fit}_n.webp`; P.set({ uKind: 5, uTex: pic(`${f.fit}.webp`), uPaint: f.pics[nm] ? pic(nm) : null, uHairC: f.fitC }); tri(m[f.fit]); P.set({ uHairC: f.hairC }); }
      if (m.eyes && !depth) { P.set({ uKind: 1, uTex: pic('eyes.webp') }); tri(m.eyes); }
      if (f.shoe && m[f.shoe]) { P.set({ uKind: 4, uTex: pic(f.shoeTex), uHairC: f.shoeC }); tri(m[f.shoe]); P.set({ uHairC: f.hairC }); }
    });
    if (a2c) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    figs.forEach((f, r) => {
      if (f.unseen) return; const m = this.mesh(f.ch, f.rig), pic = (n) => this.picture(n, f.pics[n]); P.set({ uRow: r, uFace: f.face, uHairC: f.hairC });
      P.set({ uStatue: f.statue || [0, 0, 0, 0] }); if (!depth && !(f.statue?.[0] > 0)) { for (const s of ['brows', 'lashes']) if (m[s]) { P.set({ uKind: 3, uTex: pic(`${s}.webp`) }); tri(m[s]); } }
      if (f.hair && m[f.hair]) { P.set({ uKind: 2, uTex: pic(`${f.hair}.webp`) }); tri(m[f.hair]); }
    });
    if (figs.some((f) => f.mane && !f.unseen)) {
      const D = depth ? this.pHairD : this.pHair; D.use({ uClipY: -99, ...u, uBones: this.bones, uMane: this.mane, uMirror: u.uMirror ?? -99, uSkirt: [0, 0, 0, 0], uKind: 0, uStatue: [0, 0, 0, 0] }); const few = depth || u.half ? 3 : 1, M = u.uVP, px = 1 / Math.hypot(M[1], M[5], M[9]) / (u.high || 1080);
      figs.forEach((f, r) => { const m = f.mane; if (!m || f.unseen) return; const c = m.cut, seg = few > 1 ? 10 : 18; D.set({ uRow: r, uHairC: f.hairC, uTint: f.tint || [0, 0, 0, 0], uFrom: V3(m.s.mid), uManeA: [m.row, NODES, seg, m.s.bone], uManeB: [c.wave, c.turns, c.clump, c.frizz], uManeC: [0.0007 * m.wide * (few > 1 ? 2 : 1), 1, c.tie ? (c.pinned - 1) / (NODES - 1) : 0, m.scale || 1], uManeD: [depth ? 0 : 0.8, px * 2, 0, 0] }); gl.bindVertexArray(this.strands(m).vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (seg + 1) * 2, Math.floor(m.count / few)); });
    }
    if (a2c) gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    if (figs.some((f) => f.gems)) {
      G.use({ ...u, uBones: this.bones, uMirror: u.uMirror ?? -99, uKind: 0, uSkirt: [0, 0, 0, 0] });
      figs.forEach((f, r) => { if (!f.gems || f.unseen) return; G.set({ uRow: r, uFab: f.outfit.fab, uHairC: f.hairC, uDrag: f.drag || STILL }); for (const s of this.gem(f).sets) { gl.bindVertexArray(s.vao); gl.drawElementsInstanced(gl.TRIANGLES, s.count, gl.UNSIGNED_SHORT, 0, s.n); } });
    }
    C.use({ ...u, uBones: this.bones, uGrid: this.cloth, uMirror: u.uMirror ?? -99, uKind: 0 });
    for (const sheer of [false, true]) {
      if (sheer && a2c) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      figs.forEach((f) => { if (f.unseen) return; for (const c of f.cloths || []) { if ((c.sheer > 0) !== sheer) continue; const k = depth || u.half ? 2 : 1, fc = Math.round(c.fine[0] / k), fr = Math.round(c.fine[1] / k), e = this.grid(fc, fr);
        C.set({ uFab: f.outfit.fab, uCloth: [c.cols, c.rows, c.row, c.ring ? 1 : 0], uPleat: c.pleat, uFine: [fc, fr], uClothSize: c.size, uSkirt: [c.slot, c.sheer, c.border, c.fringe] }); gl.bindVertexArray(e.vao); gl.drawElements(gl.TRIANGLES, e.count, gl.UNSIGNED_INT, 0); } });
      if (sheer && a2c) gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    }
    if (!depth) this.air(u);
    gl.bindVertexArray(this.g.vao);
  }

  /** Petals and paper. One instanced draw. */
  air(u) {
    const gl = this.g.gl, a = u.air, s = this.solid.leaf; if (!a || a.much <= 0.01) return;
    if (!this.airV) { const N = 520, d = new Float32Array(N * 4); for (let i = 0; i < N * 4; i++) d[i] = ((Math.sin(i * 127.1 + 3.7) * 43758.5453) % 1 + 1) % 1; const b = this.buffer(d); this.airV = gl.createVertexArray(); gl.bindVertexArray(this.airV); for (const [buf, loc] of [[s.p, 0], [s.n, 1]]) { gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0); } gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(10); gl.vertexAttribPointer(10, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(10, 1); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, s.x); this.airN = N; }
    this.pAir.use({ ...u, uMirror: u.uMirror ?? -99, uClock: a.clock, uFloorY: a.floor, uMuch: a.much, uAir_: [a.kind, a.speed, a.size, a.spread], uAt: a.at }); gl.bindVertexArray(this.airV); gl.drawElementsInstanced(gl.TRIANGLES, s.count, gl.UNSIGNED_SHORT, 0, u.half ? this.airN >> 1 : this.airN);
  }

  shadows(figs, LVP, time = 0, map = this.shadow) {
    this.cull(figs, null); const gl = this.g.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, map.fbo); gl.viewport(0, 0, map.w, map.h);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3);
    this.pass(figs, { uVP: LVP, uPiv: [0, 0, 0], uCamP: [0, 0, 0], uCamI: [1, 0, 0, 0, 1, 0, 0, 0, 1], uFlip: 1, uTime: time }, true);
    gl.disable(gl.POLYGON_OFFSET_FILL); gl.disable(gl.DEPTH_TEST);
  }

  /** What the camera sees of the virtual world, for one wall. */
  camera(view, common) {
    const R = common.uCam, I = [R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8]], piv = [0, 0, -0.6], e = [view.eye[0] - piv[0], view.eye[1] - piv[1], view.eye[2] - piv[2]], T = common.uCamT;
    // uCam is column-major: world = R * stage. The mesh goes the other way.
    const eye = [0, 1, 2].map((i) => R[i] * e[0] + R[3 + i] * e[1] + R[6 + i] * e[2] + piv[i] + T[i]);
    return { uFlip: -1, uVP: surfaceViewProj(view, view.eye), uCamI: I, uPiv: piv, uCamP: T, uEyeP: eye };
  }

  /** Leave out dancers this wall cannot show. `cam` is what camera() returned. */
  cull(figs, cam, mirrorY) {
    const M = cam?.uVP, I = cam?.uCamI; for (const f of figs) {
      if (!cam || !f.ball) { f.unseen = false; continue; } let [x, y, z, r] = f.ball; if (mirrorY !== undefined) y = 2 * mirrorY - y; const p = cam.uPiv, c = cam.uCamP, a = [x - p[0] - c[0], y - p[1] - c[1], z - p[2] - c[2]]; const q = [0, 1, 2].map((i) => I[i] * a[0] + I[3 + i] * a[1] + I[6 + i] * a[2] + p[i]);
      const row = (i) => [M[i], M[4 + i], M[8 + i], M[12 + i]], w = row(3); f.unseen = [0, 1].some((i) => [1, -1].some((s) => { const m = row(i), P = [0, 1, 2, 3].map((k) => w[k] + s * m[k]); return (P[0] * q[0] + P[1] * q[1] + P[2] * q[2] + P[3]) / Math.hypot(P[0], P[1], P[2]) < -r; }));
    }
    return figs.some((f) => !f.unseen);
  }

  mirror(figs, u, view, w, h, floorY) {
    const g = this.g, gl = g.gl, W = Math.max(16, w >> 1), H = Math.max(16, h >> 1);
    if (!this.refl || this.refl.w < W || this.refl.h < H) { g.free(this.refl); this.refl = g.target(Math.max(W, this.refl?.w || 0), Math.max(H, this.refl?.h || 0), { depth: true }); gl.bindTexture(gl.TEXTURE_2D, this.refl.tex); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.refl.fbo); gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); const cam = this.camera(view, u); if (this.cull(figs, cam, floorY)) { this.state(true); this.pass(figs, { ...u, ...cam, uShadow: this.shadow, uMirror: floorY, smooth: false, half: true, high: H }); this.state(false); }
    return { uRefl: this.refl, uReflUse: [W / this.refl.w, H / this.refl.h] };
  }

  picture3(figs, u, view, part, whole) {
    const g = this.g, gl = g.gl, cam = this.camera(view, u); if (!this.cull(figs, cam) && !u.air) return;
    if (!this.ms || this.ms.w < part.w || this.ms.h < part.h) { const w = Math.max(whole[0], this.ms?.w || 0), h = Math.max(whole[1], this.ms?.h || 0); this.ms?.free(); this.ms = g.msaa(w, h); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.ms.fbo); gl.viewport(0, 0, part.w, part.h); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); this.state(true);
    this.pass(figs, { ...u, ...cam, uShadow: this.shadow, smooth: this.ms.samples > 1, high: part.h }); this.state(false);
    this.ms.resolve(part.w, part.h);
    g.bind(part); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.SRC_ALPHA, gl.ZERO, gl.ONE);
    this.pResolve.use({ uS: this.ms.out, uUse: [part.w / this.ms.w, part.h / this.ms.h] }); g.quad(); gl.disable(gl.BLEND);
  }
  /** Colour replaces what is there; alpha counts down from one, so it ends up as "how much shows through". */
  state(on) {
    const gl = this.g.gl;
    if (on) { gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ZERO, gl.ZERO, gl.ZERO); } else { gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); }
  }
}
