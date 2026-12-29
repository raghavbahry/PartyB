// A troupe: who dances, in what, to which takes, and how they stand together.

import { TAU, clamp, damp, lerp, rng, smoothstep } from '../core/math.js';
import { Body, Hull, Strings } from './cloth.js';
import { CLOTH_W } from './draw.js';
import { Actor } from './acts.js';
import { Mane } from './hair.js';
import { Player, dress, ground, plant, soles, Zest } from './motion.js';
import { Q, Rig, V } from './rig.js';
import { Tailor, posed } from './tailor.js';
import { HANDS, Jewels, blendHand, setFineness } from './wardrobe.js';
import { STYLES } from './styles.js';

export const SKIN = { // linear skin tones, and what the photo averages to
  fair: [0.62, 0.36, 0.25], olive: [0.5, 0.27, 0.16], wheat: [0.42, 0.215, 0.118], honey: [0.36, 0.17, 0.088], brown: [0.25, 0.108, 0.054], deep: [0.13, 0.052, 0.027],
};
const MEAN = { f: [0.7063, 0.4378, 0.2922], m: [0.6106, 0.3873, 0.2806] };
const tailors = new WeakMap();
const tailor = (ch, rig) => { let t = tailors.get(ch); if (!t) { t = new Tailor(ch, rig); tailors.set(ch, t); } return t; };

/** Where a braid lies when nobody moves: from the nape down the spine. */
function spineLine(t, n, length, out = 0.022) { const H = t.J[t.ix.head], pts = []; let y = H[1] + 0.005; const z0 = (() => { let z = 0; const v = t.ch.views['hair_bun.pos']; if (!v) return H[2] - 0.1; for (let i = 0; i < v.length; i += 4) { const yy = (v[i + 1] + 32000) / 26000; if (Math.abs(yy - y) < 0.03) z = Math.min(z, v[i + 2] / 26000); } return z; })(); pts.push([0, y, z0 - 0.004]); for (let i = 1; i <= n; i++) { y -= length / n; const q = y < t.y(1.02) ? t.around(Math.max(y, t.y(0.02)), Math.PI) : null; pts.push([0, y, Math.min(q ? q.p[2] - out : pts[i - 1][2] - 0.002, z0 + 0.02)]); } return pts; }

export class Troupe {
  constructor(style, got, seed, genes, scale) {
    this.style = STYLES[style]; this.got = got; this.R = rng(Math.floor(seed * 1e6) + 11); this.seed = seed; this.data = new Float32Array(CLOTH_W * 512 * 4); this.rows = 0; this.figs = []; this.first = true;
    const S = this.style, look = S.look ? S.look(this.R, genes) : {}; this.look = look; const cast = S.cast(this.R, look); this.scale = scale || S.scale || 0.95;
    this.todo = cast.map((c, k) => () => { setFineness(cast.length > 3 ? 0.76 : cast.length > 1 ? 0.88 : 1); const f = this.make(c, k, cast.length, look); if (f.partner !== undefined) f.mate = this.figs[f.partner]; this.figs.push(f); if (cast.length > 2) for (const q of f.cloths) q.sim.rounds = 5; });
    for (const n of new Set([...cast.flatMap((c) => c.takes || []), ...(S.takes || [])].map((t) => t.take))) this.todo.push(() => Player.clip(got.moves, n)); // unpack the takes ahead of time too
  }
  /** Dress one more dancer. False when everyone is ready. */
  next() { const t = this.todo.shift(); if (t) t(); return this.todo.length > 0; }
  /** Called when the curtain goes up: cloth falls into place for the pose they hold now. */
  enter() { while (this.next()); for (const f of this.figs) { f.warm = 5; if (f.player) { f.player.now = null; f.player.pose = null; } f.hairS && f.hairS.list.forEach((c) => (c.P = null)); if (f.mane) f.mane.fresh = true; f.dangle && f.dangle.list.forEach((c) => (c.P = null)); for (const c of f.cloths) c.sim.fresh = true; } }
  make(c, k, n, look) {
    const { got } = this, ch = got[c.who], rig = got.rig, r = new Rig(ch, rig), t = tailor(ch, rig), S = this.style, sc = this.scale * (c.size || 1), base = r.extra, hairs = rig.bones.length; r.place.s = sc;
    const J = new Jewels(t), braid = c.braid ? spineLine(t, 14, c.braid) : null, kit = c.wear(t, J, { base, hairs, braid, scale: sc, look, R: this.R, k }), tone = SKIN[c.tone || 'wheat'], mean = MEAN[ch.male ? 'm' : 'f'];
    const f = {
      mask: c.masked ? [ch.joints[r.i('eye.L')][0], ch.joints[r.i('eye.L')][1], 1, 0] : null, ...c, r, ch, rig, t, pics: got, base, seed: this.R(), body: [ch.neck - ch.crotch, 0.52, 0.8, t.axisZ(t.y(0.95))], skin: ch.male ? 'skin_m.webp' : 'skin_f.webp', face: [0, 0], tone: [tone[0] / mean[0], tone[1] / mean[1], tone[2] / mean[2], c.glow ?? 0.5],
      make: [c.lips ?? 0.75, c.kohl ?? 0.8, c.alta || 0, c.beard || 0], lip: c.lip || [0.33, 0.03, 0.045], hairC: c.hairC || [0.022, 0.013, 0.01, 1], fitC: c.fitC || [0.05, 0.05, 0.06, -1], outfit: kit.outfit, gems: J.done(), cloths: kit.cloths || [], heels: c.heels || 0, hand: { L: HANDS.soft, R: HANDS.soft, from: { L: HANDS.soft, R: HANDS.soft }, t: 1, at: -99 }, statue: look.statue, spin: 0, spinV: 0, blink: 1 + this.R() * 3, shut: 0,
    };
    f.cloths.forEach((q) => { q.sim.f = f; q.row = this.rows; q.grid = new Float32Array(q.cols * q.rows * 3); this.rows += q.rows; });
    f.all = new Body(r, 'all'); f.low = new Hull(r); f.nape = new Body(r, 'hair');
    const list = []; const cn = ch.parts[c.hair]?.chain;
    const loose = c.hair === 'hair_long' && !(look.statue?.[0] > 0); if (loose || c.cut) { f.hair = null; f.shoulders = new Body(r, 'mane'); f.mane = new Mane(ch, rig, c.cut || 'waves', { seed: this.R(), share: c.strands || (n > 5 ? 0.3 : n > 2 ? 0.45 : n > 1 ? 0.7 : 1), length: c.long, body: f.shoulders }); f.mane.groom(r); }
    if (cn && c.hair === 'hair_long' && !loose) { const N = rig.nodes + 1; for (let q = 0; q < rig.chains; q++) list.push({ bone: r.i('head'), rest: cn.slice(q * N, (q + 1) * N), spring: 0.09, damp: 0.955, pad: 0.004 }); }
    if (braid) list.push({ bone: r.i('head'), rest: braid, spring: 0.006, damp: 0.975, pad: 0.006 });
    f.hairS = list.length ? new Strings(list, sc) : null;
    f.dangle = c.dangle ? new Strings(['L', 'R'].map((s) => { const e = V.add(t.lobe(s), [s === 'L' ? 0.003 : -0.003, 0, 0.004]); return { bone: r.i('head'), rest: [e, V.add(e, [0, -0.045, 0])], spring: 0, damp: 0.985 }; }), sc) : null;
    if (S.act) { f.actor = new Actor(r, S.act, this.seed * 7.3 + (S.unison ? 0 : k * 1.7), { flip: !!c.flip, heels: f.heels }); f.actor.ready(); } else f.player = new Player(got.moves, c.takes || S.takes, this.seed * 7.3 + (S.unison ? 0 : k * 1.7)); f.home = c.home || [0, 0]; return f;
  }

  /** Advance everyone. `floor` is the stage height they stand on. */
  step(sig, dt, g, floor, opt = {}) {
    const S = this.style, e = sig.energy, B = sig.beat, bpm = clamp(sig.bpm || 128, 70, 190), calm = sig.state === 'break' ? 1 : sig.state === 'build' ? 0.5 : 0; const slow = S.tempo * (calm > 0.6 && S.quiet ? 0.5 : 1);
    this.quiet = damp(this.quiet || 0, calm, 1.2, dt);
    for (const f of this.figs) {
      const r = f.r, lag = (f.lag || 0) * (0.3 + g[6]);
      if (S.bust) { this.bust(f, r, sig, g, floor, opt); f.bones = r.matrices(null); this.expression(f, sig, dt, S); continue; }
      if (f.actor) { this.perform(f, sig, dt, S, g, floor, opt); this.trail(f, sig, dt, S, floor); continue; }
      // ---- the dance itself
      const lead = f.mate && f.partner < this.figs.indexOf(f) ? f.mate : null, phrase = S.phrase || 8, beat = B - lag;
      if (lead) { const w = lead.player.now; if (w && f.player.now?.at !== w.at) { const c = w.c.pair; f.player.start(w.at, bpm, {}, { ...w, c: f.player.constructor.clip(this.got.moves, c) }); f.player.now.at = w.at; } }
      const now = f.player.update(beat, dt, { bpm, phrase, snap: S.snap * (0.6 + 0.5 * e), tempo: slow, mirror: S.mirror === false ? false : S.unison && !lead ? ((Math.floor(B / phrase) + (f.flip ? 1 : 0)) % 2 === 1) : undefined, melt: S.melt || 1.1, front: !S.path && !S.scroll && !this.couple(), wish: clamp(e * (sig.state === 'break' ? 0.5 : 1)) * (S.tempo < 0.85 ? 0.45 : 1) });
      const amp = f.travel ?? S.travel ?? 1, pose = { ...now, q: S.still ? now.q : (f.zest ||= new Zest()).apply(now.q, dt, 0.35 + 0.75 * e), root: [now.root[0] * amp, now.root[1], now.root[2] * amp] }; // a copy: the player still needs the real one to join phrases
      dress(r, pose, { heels: f.heels }); r.solve();
      this.layer(f, sig, dt, S, e);
      this.hands(f, sig, S, B); r.solve(); ground(r, pose.low * (S.air ?? 1), f.heels);
      this.stand(f, r, sig, dt, S, g, floor, opt);
      r.solve(); ground(r, pose.low * (S.air ?? 1), f.heels); if (lead) this.hold(f, lead); if (!S.scroll) plant(r, (f.feet ||= {}), floor, dt);
      this.trail(f, sig, dt, S, floor);
    }
    this.first = false; this.pack();
  }

  /** Written acts: the actor supplies the pose, the prop decides where they turn. */
  perform(f, sig, dt, S, g, floor, opt) {
    const r = f.r, A = f.actor, B = sig.beat - (f.lag || 0) * (0.3 + g[6]), pose = A.update(sig, B, dt), up = pose.foot, e = sig.energy;
    dress(r, pose, { heels: f.heels }); const w = opt.wide || 1.6; f.yawNow = A.yaw + (f.turn || 0); r.place.yaw = f.yawNow; r.place.p = [f.home[0] * Math.min(1, w / 1.5) + (opt.x || 0), floor, f.home[1] + (opt.z || 0)]; r.solve();
    f.sway = up * (0.55 + 0.45 * e); this.layer(f, sig, dt, S, e); this.hands(f, sig, S, B, pose.hands); A.settle(S.act.prop); if (!S.act.prop.orbit) plant(r, (f.feet ||= {}), floor, dt, up > 0.75); r.solve();
  }

  /** Everything that hangs, and the face. */
  trail(f, sig, dt, S, floor) {
    const r = f.r;
    const wind = [0.5 * Math.sin(sig.flow * 0.7 + f.seed * 9) * (S.wind || 0), 0, 0.4 * Math.cos(sig.flow * 0.5) * (S.wind || 0) + (S.gust || 0)];
      f.all.update(); f.low.update(); f.nape.update(); if (f.shoulders) f.shoulders.update(); let h = null; const first = this.first; if (f.hairS || f.dangle) { h = []; if (f.hairS) { f.hairS.step(r, dt, f.nape, wind); f.hairS.bones(r, h); } if (f.dangle) { f.dangle.step(r, dt, null, wind); f.dangle.bones(r, []).forEach((b, i) => { h[r.extra - r.n + i] = b; }); } }
    if (S.act || S.props) { h ||= []; h[r.extra - r.n + 2] = { w: [0, 0, 0, 1], x: [0, S.act?.prop.point && f.actor.cy && S.act.flies ? f.actor.cy : 0, 0], j: [0, 0, 0] }; if (S.props) S.props(f, sig, dt, h, this); } if (S.feathers) drag(f, r, dt);
      f.bones = r.matrices(h); if (f.mane) f.mane.step(r, dt, wind); { const c = r.stage(V.add(r.X[0], [0, -0.02, 0])); f.ball = [...c, (S.reach || 1.45) * r.place.s]; }
      for (const c of f.cloths) { const at = (p) => (p.on ? sewn(p, r) : posed(r, p)), mid = r.stage(r.X[0]); c.sim.hold(at); if (c.sim.fresh) { c.sim.drape(mid); const p0 = f[c.body || 'low']; p0.p.set(p0.c); if (p0.was !== undefined) p0.was = p0.yaw; for (let i = 0; i < (f.warm || 30); i++) { c.sim.hold(at); c.sim.step(1 / 60, p0, floor, wind); } } c.sim.step(dt, f[c.body || 'low'], floor, c.wind ? c.wind(sig, f) : wind); }
      void first; this.expression(f, sig, dt, S);
  }

  /** Partners: never inside each other, and where their hands were close in the studio they touch. */
  hold(f, m) {
    const r = f.r, o = m.r, s = r.place.s, a = r.stage(r.X[0]), b = o.stage(o.X[0]), dx = a[0] - b[0], dz = a[2] - b[2], d = Math.hypot(dx, dz), least = 0.36 * s; let nx = dx / (d || 1), nz = dz / (d || 1); if (d < 0.05 * s) { nx = Math.sin(o.place.yaw); nz = Math.cos(o.place.yaw); }
    f.space = Math.max(least - d, (f.space || 0) * 0.94, 0); r.place.p[0] += nx * f.space; r.place.p[2] += nz * f.space;
    const palm = (q, k) => q.stage(V.lerp(q.X[q.i(`wrist.${k}`)], q.X[q.i(`finger3-1.${k}`)], 0.8)); let best = null;
    for (const k of 'LR') for (const j of 'LR') { const p = palm(r, k), q = palm(o, j), l = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) / s; if (!best || l < best.l) best = { k, j, l, q, p }; }
    for (const k of 'LR') { const on = best && best.k === k && best.l < 0.3; f.grip ||= { L: 0, R: 0 }; f.grip[k] += ((on ? smoothstep(0.3, 0.14, best.l) : 0) - f.grip[k]) * 0.12; if (on && f.grip[k] > 0.02) { const w = r.i(`wrist.${k}`), wr = r.stage(r.X[w]), goal = r.local([wr[0] + best.q[0] - best.p[0], wr[1] + best.q[1] - best.p[1] + 0.012 * s, wr[2] + best.q[2] - best.p[2]]); r.reach(r.i(`upperarm01.${k}`), r.i(`lowerarm01.${k}`), w, goal, null, f.grip[k]); } }
  }

  /** Style on top of the capture: hips, ribs, neck, and eyes that find the audience. */
  layer(f, sig, dt, S, e) {
    const r = f.r, B = sig.beat, L = S.layers || {}, w = (n) => r.i(n);
    if (L.hips && (f.sway ?? 1) > 0.02) {
      const q = L.hips(sig, f, e); if (f.sway !== undefined) for (const k in q) q[k] = Array.isArray(q[k]) ? q[k].map((x) => x * f.sway) : q[k] * f.sway; const feet = ['L', 'R'].map((s) => [...r.X[w(`foot.${s}`)]]), turn = ['L', 'R'].map((s) => [...r.W[w(`foot.${s}`)]]);
      r.turn('root', Q.euler(q.pitch || 0, q.yaw || 0, q.roll || 0)); r.root = V.add(r.root, [q.x || 0, q.y || 0, q.z || 0]); r.turn('spine04', Q.euler(-(q.pitch || 0) * 0.7, -(q.yaw || 0) * 0.75, -(q.roll || 0) * 0.95)); if (q.chest) r.turn('spine02', Q.euler(q.chest[0], q.chest[1], q.chest[2]));
      r.solve(); ['L', 'R'].forEach((s, k) => { r.reach(w(`upperleg01.${s}`), w(`lowerleg01.${s}`), w(`foot.${s}`), feet[k], null); r.world(w(`foot.${s}`), turn[k]); });
    }
    if (L.arms) L.arms(sig, f, r, e, this);
    // the head: isolate, then look out at the room when facing it
    const n = L.neck ? L.neck(sig, f, e) : 0; if (n) { r.turn('neck01', Q.axis([0, 0, 1], -n)); r.turn('neck02', Q.axis([0, 0, 1], -n * 0.4)); r.turn('head', Q.axis([0, 0, 1], n * 1.4)); }
    r.solve(); const H = w('head'), fw = Q.rot(r.W[H], [0, 0, 1]), yaw = (f.yawNow || 0), a = Math.atan2(fw[0], fw[2]) + yaw, off = Math.atan2(Math.sin(a), Math.cos(a)), face = smoothstep(1.35, 0.5, Math.abs(off)) * (S.gaze ?? 0.6) * smoothstep(0.25, 0.75, Q.rot(r.W[H], [0, 1, 0])[1]); f.gaze = damp(f.gaze || 0, face, 4, dt);
    const pitch = Math.asin(clamp(fw[1], -1, 1)); if (f.gaze > 0.01) { r.turn('neck02', Q.euler(0, -off * f.gaze * 0.35, 0)); r.turn('head', Q.euler((pitch - (S.chin ?? 0.02)) * f.gaze * 0.7, -off * f.gaze * 0.5, 0)); }
    // eyes lead the head
    const ex = clamp(-off * 0.5, -0.4, 0.4) * f.gaze, dart = 0.05 * Math.sin(sig.time * 0.9 + f.seed * 20) + 0.04 * Math.sin(sig.time * 2.3 + f.seed * 7); for (const s of 'LR') r.set(`eye.${s}`, Q.euler((pitch * 0.4) * f.gaze, ex + dart, 0));
    // breath
    const br = 0.012 * Math.sin(sig.time * 1.6 + f.seed * 6); r.turn('spine02', Q.axis([1, 0, 0], -br)); for (const s of 'LR') r.turn(`clavicle.${s}`, Q.axis([0, 0, 1], (s === 'L' ? 1 : -1) * (br * 0.8 + (L.shrug ? L.shrug(sig, f, s, e) : 0))));
  }

  hands(f, sig, S, B, names = null) {
    if (names) { const h = f.hand, key = names.join(); if (h.key !== key) { h.key = key; h.from = { L: h.now?.L || h.L, R: h.now?.R || h.R }; h.L = HANDS[names[0]]; h.R = HANDS[names[1]]; h.t = 0; } h.at = Math.floor((B - (f.lag || 0)) / (S.handEvery || 4)); }
    const h = f.hand, every = S.handEvery || 4, now = Math.floor((B - (f.lag || 0)) / every); if (now !== h.at) { h.at = now; const set = f.shapes || S.shapes || [['soft', 'soft']], p = set[Math.floor(rng(Math.floor(f.player.R.seed ?? this.seed * 1e4) + now * 31 + (S.unison ? 0 : f.seed * 1e4))() * set.length)]; h.from = { L: h.now?.L || h.L, R: h.now?.R || h.R }; const m = f.player.now?.mirror; h.L = HANDS[p[m ? 1 : 0]] || p[m ? 1 : 0]; h.R = HANDS[p[m ? 0 : 1]] || p[m ? 0 : 1]; h.t = 0; }
    h.t = Math.min(1, h.t + sig.dt * 3.2); const k = h.t * h.t * (3 - 2 * h.t); h.now = { L: blendHand(h.from.L, h.L, k), R: blendHand(h.from.R, h.R, k) }; if (S.ripple) for (const s of 'LR') h.now[s] = { ...h.now[s], curl: h.now[s].curl.map((c, i) => c.map((x) => x + S.ripple * 0.3 * Math.max(0, Math.sin(B * Math.PI * 0.5 - i * 0.55 + (s === 'L' ? 0 : 2))))) };
    f.r.hand('L', h.now.L); f.r.hand('R', h.now.R);
  }

  /** A head as big as the wall: only the neck and the eyes act. */
  bust(f, r, sig, g, floor, opt) {
    const s = r.place.s, H = r.J[r.i('head')], b = sig.beat * 0.0625, turn = f.side ? f.side * -(1.3 - 0.1 * Math.sin(b * TAU)) : 0.75 * Math.sin(b * TAU * 0.5 + f.seed * 6) * (0.4 + g[3]), nod = 0.1 * Math.sin(b * TAU * 1.5 + 1) - 0.05 - 0.05 * sig.pulse * sig.energy; r.reset();
    for (const [n, k] of [['neck01', 0.2], ['neck02', 0.25], ['neck03', 0.2], ['head', 0.35]]) r.set(n, Q.euler(nod * k, turn * k * 0.55, 0.12 * Math.sin(b * TAU + f.seed * 5) * k)); for (const e of 'LR') r.set(`eye.${e}`, Q.euler(0.06 * Math.sin(sig.time * 0.7), f.side ? 0 : -turn * 0.35 + 0.08 * Math.sin(sig.time * 0.5 + f.seed), 0));
    r.root = [0, 0, 0]; r.solve(); r.place.yaw = turn * 0.45; r.place.p = [(opt.x || 0) + (f.side || 0) * (opt.wide || 1.6) * (0.455 + 0.015 * Math.sin(b * TAU * 2)), (opt.mid ?? 0) - (H[1] + 0.055) * s, (opt.z || 0) - 0.55]; void floor;
  }

  /** Where they stand on the stage and which way they turn. */
  /**
   * The studio had walls on every side and this room has one crowd. When a phrase turns
   * them away, they pivot back on the foot that carries them. A real spin is left alone.
   */
  steer(f, r, dt, S) {
    if (S.path || S.scroll || this.couple() || S.turns || !(dt > 0) || dt > 0.2) return; const q = Q.rot(r.W[0], [0, 0, 1]); let h = Math.atan2(q[0], q[2]); if (f.hipY === undefined) { f.hipY = h; f.hipV = 0; f.steers = 0; f.shift = [0, 0]; }
    h = f.hipY + Math.atan2(Math.sin(h - f.hipY), Math.cos(h - f.hipY)); f.hipV = damp(f.hipV, (h - f.hipY) / dt, 6, dt); f.hipY = h; const y = h + (f.turn || 0) + f.steers, off = Math.atan2(Math.sin(y), Math.cos(y)), a = Math.abs(off), quick = Math.abs(f.hipV + (f.steerV || 0));
    const want = a < 0.3 ? 0 : -Math.sign(off) * Math.min(2.4, (a - 0.3) * 2.1) * (1 - smoothstep(4.5, 7, quick)); f.steerV = damp(f.steerV || 0, want, 7, dt); const d = f.steerV * dt; if (Math.abs(d) > 1e-6) { const fl = r.X[r.i('foot.L')], fr = r.X[r.i('foot.R')], low = fl[1] < fr[1] ? fl : fr, s = r.place.s, w = f.steers + (f.turn || 0), at = (k) => [low[0] * s * Math.cos(k) + low[2] * s * Math.sin(k), -low[0] * s * Math.sin(k) + low[2] * s * Math.cos(k)], o = at(w), n = at(w + d); f.shift[0] += o[0] - n[0]; f.shift[1] += o[1] - n[1]; f.steers += d; }
    f.shift[0] = damp(clamp(f.shift[0], -0.35, 0.35), 0, 0.7, dt); f.shift[1] = damp(clamp(f.shift[1], -0.35, 0.35), 0, 0.7, dt);
  }

  couple() { return (this.pairs ??= this.figs.some((f) => f.partner !== undefined)); }

  stand(f, r, sig, dt, S, g, floor, opt) {
    this.steer(f, r, dt, S); const st = f.steers || 0, sh = f.shift || [0, 0];
    const P = S.path ? S.path(sig, f, this, g) : { x: 0, z: 0, yaw: 0 }; let sp = 0; if (S.spins) { const k = S.spins(sig, f); f.spinV = damp(f.spinV, k, k > f.spinV ? 5 : 2.2, dt); f.spin += f.spinV * dt; if (Math.abs(k) < 0.01) { const near = Math.round(f.spin / TAU) * TAU; f.spin = damp(f.spin, near, 2.5, dt); } sp = f.spin; }
    const wide = opt.wide || 1.6, k = opt.squeeze || 1; f.yawNow = (P.yaw || 0) + sp + (f.turn || 0) + st; r.place.yaw = f.yawNow; r.place.p = [(f.home[0] + (P.x || 0)) * k * Math.min(1, wide / 1.5) + (opt.x || 0) + sh[0], floor, (f.home[1] + (P.z || 0)) * k + (opt.z || 0) + sh[1]];
  }

  expression(f, sig, dt, S) {
    f.blink -= dt; if (f.blink < 0) { f.blink = 1.6 + this.R() * 3.5; f.shut = 1; } f.shut = Math.max(0, f.shut - dt * 6.5); const lid = Math.sin(Math.min(1, f.shut) * Math.PI), smile = clamp((S.smile ?? 0.3) + 0.3 * (sig.pulse - 0.5) * sig.energy + (S.joy || 0) * sig.energy); f.face = [damp(f.face[0], smile, 3, dt), Math.max(lid, S.lids ?? 0.06)];
  }

  /** All cloth into one texture, one row of points per row of cloth. */
  pack() { const D = this.data; for (const f of this.figs) for (const c of f.cloths) { const P = c.sim.P; for (let r = 0; r < c.rows; r++) for (let i = 0; i < c.cols; i++) { const a = (r * c.cols + i) * 3, b = ((c.row + r) * CLOTH_W + i) * 4; D[b] = P[a]; D[b + 1] = P[a + 1]; D[b + 2] = P[a + 2]; } } }
}
/** Feathers lag behind whatever they are tied to. */
function drag(f, r, dt) { const at = [null, r.stage(r.X[r.i('wrist.L')]), r.stage(r.X[r.i('wrist.R')]), r.stage(r.X[r.i('head')])], D = (f.drag ||= new Float32Array(12)), o = f.dragAt; if (o && dt > 1e-3) for (let k = 1; k < 4; k++) for (let c = 0; c < 3; c++) { const v = clamp((at[k][c] - o[k][c]) / dt, -3, 3); D[k * 3 + c] = damp(D[k * 3 + c], clamp(-v * 0.075, -0.13, 0.13), 7, dt); } f.dragAt = at; }
/** A point on another skirt, a little outside it. */
function sewn(p, r) { const P = p.on.sim.P, a = p.at * 3, c = r.stage(r.X[0]), dx = P[a] - c[0], dz = P[a + 2] - c[2], l = Math.hypot(dx, dz) || 1, o = p.off * r.place.s; return [P[a] + (dx / l) * o, P[a + 1], P[a + 2] + (dz / l) * o]; }
export { lerp, soles };
