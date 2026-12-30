// The director. It listens to the structure of the track and decides what the room
// should feel, the way a good VJ does:
//
//   groove     establish. One idea at a time, varied every few bars.
//   breakdown  take light away. Big slow figures, few colours, room to breathe.
//   build      squeeze. Colour drains, the camera pushes in, motion doubles.
//   the gap    darkness. The most powerful effect a projector has is off.
//   drop       everything changes on one frame: world, palette, lens, scale.
//   peak       reward, then keep surprising before the eye adapts.
//
// Contrast is the currency. A scene scores higher the less it resembles the last
// one and the longer it has been away, and the showpieces are rationed. But contrast
// without sense is noise, so each world also has to suit the music (Bollywood brings the
// film number, a slow song brings silk) and, where it can, grow out of the last one.

import { clamp, damp, fract, lerp, m3, rng, smoothstep } from '../core/math.js';
import { SCENES, byId } from '../scenes/index.js';
import { SCHEMES, easePalette, makePalette } from './palette.js';
import { SENSE, WILD, isPeople, lean, shared, suits, way } from './sense.js';
import { Trip } from './trip.js';

const TRAITS = ['scale', 'detail', 'motion', 'light', 'organic'];
const ROLE = { silence: 'intro', intro: 'intro', groove: 'groove', break: 'break', build: 'build', drop: 'drop', peak: 'peak' };
const MOODS = {
  break: ['glacier', 'chrome', 'near', 'ultraviolet', 'bloodmoon', 'gold'],
  drop: ['fireice', 'split', 'acid', 'triad', 'aurora', 'ember', 'ultraviolet'],
  other: ['ember', 'glacier', 'near', 'aurora', 'gold', 'ultraviolet', 'fireice', 'bloodmoon', 'acid', 'split', 'chrome'],
};
// How often to change the world, in beats, by state. Always lands on a phrase line.
const STAY = { silence: 9999, intro: 64, groove: 64, break: 128, build: 9999, drop: 32, peak: 32 };

export class Director {
  constructor({ ready = () => true, broken = () => false, seed = Math.floor(Math.random() * 1e9) } = {}) {
    this.ready = ready; this.broken = broken;
    this.R = rng(seed);
    this.last = {}; // scene -> clock time last shown
    this.clock = 0;
    this.serial = 0;
    this.mood = 'ember';
    this.palette = this.target = makePalette('ember', { seed: 0.5 });
    this.layer = this.makeLayer('ridges');
    this.from = null; this.mixT = 1; this.mixBeats = 1; this.mixStart = 0; this.wipe = 0; this.wipeDir = [1, 0, 0]; this.wipeAt = [0, 0, 0];
    this.next = null; this.request = null;
    this.changedAt = -99; this.lastBar = -1; this.lastBeat = -1;
    this.flash = 0; this.dark = 0; this.darkUntil = 0; this.breath = 0;
    this.shot = this.newShot(0.4); this.cam = { ...this.shot };
    this.hold = { blackout: false, freeze: false, strobe: false, metronome: false };
    this.over = [0, 0, 0, 0]; this.accent = { grid: 0, lamp: 0, glitch: 0, streak: 0, spin: 0 };
    this.glitch = 0; this.manualDrop = 0; this.hue = 0;
    this.note = 'Waiting for music';
    this.recent = [];
    this.trip = new Trip(); this.ears = {}; this.run = 0; this.fold = 0; this.burst = -99; this.heat = 0;
    this.room = { floor: false, angled: false, walls: 1 }; // told by the stage whenever the mapping changes
  }

  makeLayer(scene) {
    const genes = new Float32Array(16);
    for (let i = 0; i < 16; i++) genes[i] = this.R();
    return { key: `${scene}#${++this.serial}`, scene, seed: this.R(), genes, goal: Float32Array.from(genes) };
  }

  newShot(wild = 0.6) {
    const R = this.R;
    return { yaw: (R() - 0.5) * 0.75 * wild, pitch: (R() - 0.5) * 0.3 * wild, roll: (R() - 0.5) * 0.16 * wild, x: (R() - 0.5) * 0.35 * wild, y: (R() - 0.5) * 0.12 * wild, z: lerp(0.15, -0.85 * wild, R()), dyaw: (R() - 0.5) * 0.02, dz: -R() * 0.012 };
  }

  /** Score every scene for this moment and draw one, weighted. */
  choose(role, show, avoid = this.layer?.scene) {
    const cur = byId[avoid]?.traits;
    let total = 0;
    const list = SCENES.map((s) => {
      let w = s.roles[role] ?? 0.08;
      if (show.off.includes(s.id) || this.broken(s.id)) w = 0;
      if (s.id === avoid || this.recent.slice(-3).includes(s.id)) w *= 0.02;
      const away = this.clock - (this.last[s.id] ?? -1e9), fit = suits(s.id, this.ears);
      w *= (0.12 + 0.88 * (1 - Math.exp((-away * clamp(fit, 1, 2.6)) / (s.rare ? 420 : 170)))) * (1 + Math.min(7, (this.clock - (this.last[s.id] ?? 0)) / 900)); // and nothing is forgotten
      if (cur) w *= 0.45 + 0.75 * TRAITS.reduce((d, t) => d + Math.abs(cur[t] - s.traits[t]), 0);
      w *= fit; if (shared(avoid, s.id)) w *= 2.3; // the music, and the thread from the last one
      const body = isPeople(s.id); w *= body ? [1.25, 0.8, 0.42, 0.2][Math.min(3, Math.max(0, this.run))] : [1.25, 1, 0.6, 0.35][Math.min(3, Math.max(0, -this.run))]; // bodies and worlds take turns
      if (show.love.includes(s.id)) w *= 1.9;
      if (WILD.has(s.id)) w *= role === 'break' ? 2.6 : role === 'drop' || role === 'peak' ? 1.5 : 1.25; // when the floor drops out, something enormous should swim past
      if (this.room.floor || this.room.angled) w *= s.spatial ? 1.9 : s.grounded && this.room.floor ? 1.35 : 1; // use the room you were given
      w = Math.pow(w, 1.7);
      total += w;
      return [s.id, w];
    });
    if (total <= 0) { const any = SCENES.filter((s) => !show.off.includes(s.id) && !this.broken(s.id)); return any.length ? (any.find((s) => s.id !== avoid) || any[0]).id : avoid; }
    let r = this.R() * total;
    for (const [id, w] of list) { r -= w; if (r <= 0 && w > 0) return id; }
    return list.find((x) => x[1] > 0)[0];
  }

  /** Decide what comes next early, so its shader is compiled before it is needed. */
  plan(role, show) { this.next = { role, layer: this.makeLayer(this.choose(role, show)) }; }

  /**
   * How long a change should take, in beats, so it always lands on one. The tempo is
   * in the unit itself; energy and the speed control stretch or tighten it.
   */
  span(st, energy, speed) {
    const base = { silence: 8, intro: 8, break: 8, build: 4, groove: 4, peak: 2, drop: 1 }[st] ?? 4;
    return clamp(2 ** Math.round(Math.log2((base * lerp(1.7, 0.65, energy)) / speed)), 0.5, 16);
  }
  /** How this world turns into that one: by what they share, or by force if the moment is big. */
  cross(to, st, big = false) {
    const from = this.layer?.scene, w = way(from, to, big, this.R), f = this.room.floor, side = this.R() < 0.5 ? 1 : -1, dn = [0, -0.75, 0.66]; this.link = w.by;
    if (w.type === 3) return { type: 3, dir: f && this.R() < 0.5 ? dn : [side, 0, 0] }; if (w.type === 8) return { type: 8, dir: [side, 0, 0] };
    if (w.type === 7) return { type: 7, at: [side * 1.2, this.R() - 0.5, 0] }; if (w.type === 10) return { type: 10, at: [(this.R() - 0.5) * 1.2, 0.35 * (this.R() - 0.3), 0] }; if (w.type === 2) return { type: 2, at: [0, f ? -1 : 0, 0] };
    return { type: w.type, at: [0, 0, 0] };
  }
  /** The route a change takes through the room, to suit the moment. */
  route(st) {
    const R = this.R, f = this.room.floor, many = this.room.walls > 1, side = R() < 0.5 ? 1 : -1, dn = [0, -0.75, 0.66], lat = [side, 0, 0];
    const pick = (list) => list[Math.floor(R() * list.length)];
    if (st === 'break' || st === 'silence' || st === 'intro') return pick([{ type: 0 }, { type: 1 }, { type: 5 }, { type: 3, dir: f ? dn : [0, -1, 0] }]);
    if (st === 'peak' || st === 'drop') return pick([{ type: 2, at: [0, f ? -1 : 0, 0] }, { type: 3, dir: f ? dn : lat }, { type: many ? 4 : 2, dir: lat }, { type: 2, at: [side * 1.6, -0.6, 0] }]);
    return pick([{ type: 3, dir: lat }, { type: 3, dir: f ? dn : lat }, { type: many ? 4 : 1, dir: lat }, { type: 1 }, { type: 2, at: [0, 0, -0.2] }]);
  }
  path(w) { const o = typeof w === 'number' ? { type: w } : w; return { wipe: o.type, wipeDir: o.dir || [1, 0, 0], wipeAt: o.at || [0, 0, 0] }; }

  cut(layer, { beats = 0, wipe = 0, bpm = 128 } = {}) {
    if (!this.ready(layer.scene)) {
      if (this.broken(layer.scene)) { this.next = null; this.pendingBreak = null; if (this.request?.layer === layer) this.request = null; }
      return false;
    }
    this.from = beats ? this.layer : null;
    this.layer = layer; this.mixBeats = beats; this.mixStart = this.beatNow || 0; this.mixT = beats ? 0 : 1; Object.assign(this, wipe === undefined ? {} : this.path(wipe));
    this.lastRole = ''; this.last[layer.scene] = this.clock; this.changedAt = this.clock; this.changedBeat = this.beatNow || 0;
    this.run = isPeople(layer.scene) ? Math.max(1, this.run + 1) : Math.min(-1, this.run - 1);
    this.recent.push(layer.scene); if (this.recent.length > 12) this.recent.shift();
    this.next = null;
    const R = this.R;
    this.accent = { grid: R() < 0.2 ? 0.5 + 0.5 * R() : 0, lamp: R() < 0.22 ? 0.5 + 0.4 * R() : 0, glitch: R() < 0.35 ? 1 : 0, streak: R() < 0.3 ? R() : 0, spin: R() < 0.35 ? (R() - 0.5) * 0.01 : 0, trail: 0.3 + 0.7 * R() };
    return true;
  }

  recolour(show, sig, key, hard) {
    const pool = sig.state === 'break' || sig.state === 'build' ? MOODS.break : hard ? MOODS.drop : MOODS.other;
    let id = show.scheme;
    if (id === 'auto') do id = this.R.pick(pool); while (id === this.mood && pool.length > 1);
    this.mood = id;
    this.target = makePalette(id, { ...key, seed: this.R() });
    if (hard) this.palette = this.target;
  }

  // ---- hands on --------------------------------------------------------------------
  command(name, v) {
    if (name === 'next') this.request = { scene: null, when: 'bar', asked: true };
    else if (name === 'scene' && byId[v?.id]) this.request = { scene: v.id, when: v.now ? 'now' : 'beat', asked: true };
    else if (name === 'drop') this.manualDrop = 1;
    else if (name === 'mutate') this.reroll = true;
    else if (name === 'flash') this.flash = 1;
    else if (name === 'palette') this.repaint = true;
    else if (name === 'gene' && v && v.i >= 0 && v.i < 16) this.layer.goal[v.i] = clamp(+v.v || 0, 0, 0.999);
    else if (name in this.hold) this.hold[name] = !!v;
  }

  update(sig, events, show, dt, key = { key: 9, major: false }, latency = 0) {
    this.clock += dt; this.beatNow = sig.beat;
    this.ears = lean({ style: key.style ?? null, sure: key.sure ?? 0, feel: key.feel || null, vigour: key.vigour ?? 0.5, energy: sig.energy }, show.taste);
    const I = show.intensity, bpm = sig.bpm || 126, st = sig.state;
    const role = ROLE[st] || 'groove';
    const beat = Math.floor(sig.beat), newBeat = beat !== this.lastBeat;
    const bar = Math.floor(sig.bar), newBar = bar !== this.lastBar;
    this.lastBeat = beat; this.lastBar = bar;
    const stay = this.beatNow - (this.changedBeat || 0);

    let drop = events.find((e) => e.type === 'drop');
    // On a slow link, reacting is too late: the light would land after the kick. The
    // cut-out before a drop plus the bar line is enough to call it ahead of time.
    if (drop && this.clock - (this.calledAt ?? -99) < 1.5) drop = null;
    else if (!drop && this.dark && newBar && latency > 0.07) {
      drop = { strength: 0.9 }; this.calledAt = this.clock;
      sig._drop = sig.time; sig.dropAmt = 0.9; sig.dropHit = 0.9; sig.dropAge = 0;
    }
    if (this.manualDrop) { drop = { strength: this.manualDrop }; this.manualDrop = 0; sig._drop = sig.time; sig.dropAmt = drop.strength; sig.dropHit = drop.strength; sig.dropAge = 0; }

    // ---- the big moments ----
    if (drop && drop.strength > 0.5) {
      this.dark = 0; this.darkUntil = 0; this.breath = 0;
      this.flash = Math.max(this.flash, 0.35 + 0.65 * drop.strength * I);
      if (show.auto) {
        // A drop with a long build behind it lands on one frame. One that simply arrives, the way it does in deep house, breaks over the room as a wave.
        const told = sig.tension > 0.45 || (this.squeezed ?? 0) > 0.6, just = this.changedAt > 0 && stay < 3 && this.lastRole !== 'break';
        if (just) { this.mixT = 1; this.from = null; } // the world has only just changed: this is its moment, not another one's
        else { if (!this.next || this.next.role !== 'drop') this.plan('drop', show); const l = this.next.layer; if (!this.cut(l, drop.chorus ? { beats: 2, wipe: this.cross(l.scene, 'drop', true) } : told && !drop.late ? {} : { beats: 1, wipe: { type: [2, 9, 10, 2][Math.floor(this.R() * 4)], at: [0, this.room.floor ? -0.6 : 0, 0] } })) this.flash = 1; else this.lastRole = 'drop'; }
      }
      this.burst = sig.beat; this.heat = 1;
      this.recolour(show, sig, key, true);
      this.shot = this.newShot(0.9 * I + 0.2); this.cam = { ...this.shot, z: this.shot.z - 0.9 };
      this.note = drop.chorus ? 'Chorus: opening everything up' : drop.beats > 40 ? `The drop, after ${Math.round(drop.beats / (sig.barLen || 4))} bars without a floor` : 'The drop: new world, new colour, all at once';
    }
    for (const e of events) {
      if (e.type === 'gap' && this.clock - (this.calledAt ?? -99) > 2) { this.dark = 1; this.darkUntil = this.clock + (60 / bpm) * 3; this.note = 'Blackout: holding its breath'; }
      if (e.type === 'fakeout') { this.dark = 0; }
      if (e.type === 'song' && !drop) { // the next song deserves its own world, and its own colours
        this.note = 'A new song: a new world'; if (show.auto && stay > 8 && !this.request) { this.next = null; this.request = { scene: null, when: 'bar', big: sig.energy > 0.6, beats: 4 }; } if (show.scheme === 'auto') this.repaint = true;
      }
      if (e.type === 'section' && !drop) { // the song turned a corner: turn with it
        const long = stay > 12 && st !== 'break' && st !== 'build'; /* one world carries a breakdown all the way to its drop */ if (e.up) { this.flash = Math.max(this.flash, 0.3 * I); this.shot = this.newShot(0.7 * I); if (show.auto && long && !this.request) this.request = { scene: null, when: 'beat', big: e.strength > 0.75 }; else if (show.scheme === 'auto') this.repaint = true; this.note = 'It lifts: moving on'; }
        else { this.shot = this.newShot(0.4); if (show.auto && long && !this.request) this.request = { scene: null, when: 'bar', beats: 4 }; this.note = 'It settles: something quieter'; }
      }
      if (e.type === 'state' && e.state === 'break') {
        if (this.request && !this.request.asked) this.request = null; // one answer to one moment, not two
        if (show.auto && this.mixT >= 1 && stay > 4) { const l = this.next?.role === 'break' ? this.next.layer : this.makeLayer(this.choose('break', show)); this.pendingBreak = l; }
        this.recolour(show, sig, key, false);
        this.shot = this.newShot(0.55);
        this.note = 'Breakdown: taking light away';
      }
      if (e.type === 'state' && e.state === 'build') { this.note = 'Build: draining colour, closing in'; if (show.auto) this.plan('drop', show); }
      if (e.type === 'state' && e.state === 'peak') this.note = 'Peak: paying it off';
      if (e.type === 'state' && e.state === 'groove') {
        this.note = 'Groove: one idea at a time';
        if (show.auto && (e.from === 'intro' || e.from === 'silence') && !this.request) this.request = { scene: null, when: 'beat' }; // the music just arrived: answer it
      }
      if (e.type === 'state' && e.state === 'silence') this.note = 'Quiet: embers';
      if (e.type === 'key' && show.scheme === 'auto') this.repaint = this.repaint || ['split', 'near', 'triad'].includes(this.mood);
    }
    if (this.pendingBreak && newBeat && this.cut(this.pendingBreak, { beats: this.span('break', sig.energy, show.speed), wipe: this.cross(this.pendingBreak.scene, 'break') })) { this.pendingBreak = null; this.lastRole = 'break'; this.plan('drop', show); } // have the answer ready: some drops give no warning
    this.squeezed = st === 'break' || st === 'build' ? Math.max(sig.tension, (this.squeezed ?? 0) * Math.exp(-dt / 3)) : 0;

    // ---- requests, from the remote or from the music ----
    if (this.request && !this.request.asked && stay < 7 && this.changedAt > 0) this.request = null; // it has only just changed
    if (this.request) {
      const q = this.request;
      if (!q.layer) q.layer = this.makeLayer(q.scene || (this.next && this.next.role === role ? this.next.layer.scene : this.choose(role, show)));
      const due = q.when === 'now' || sig.bpm === 0 || (q.when === 'beat' ? newBeat : newBar);
      if (due && this.cut(q.layer, q.when === 'now' ? {} : { beats: q.beats || Math.min(4, this.span(st, sig.energy, show.speed)), wipe: this.cross(q.layer.scene, st, q.big) })) { this.request = null; this.shot = this.newShot(0.6); if (this.R() < 0.5) this.recolour(show, sig, key, false); }
    }
    if (show.auto && show.off.includes(this.layer.scene) && !this.request && show.off.length < SCENES.length) { this.next = null; this.request = { scene: null, when: 'bar' }; }
    if (this.next && show.off.includes(this.next.layer.scene) && show.off.length < SCENES.length) this.next = null;
    if (this.repaint) { this.repaint = false; this.recolour(show, sig, key, false); }

    // ---- the running order ----
    if (show.auto && !this.request && newBar) {
      const line = Math.floor(sig.phraseBeat / (sig.barLen || 4) + 0.25); // bar within the phrase
      let limit = STAY[st] ?? 64; if (limit === 64) limit = clamp(Math.floor((lerp(38, 15, clamp(0.6 * sig.energy + 0.4 * this.ears.vigour)) * bpm) / 60 / 16) * 16, 16, 64); // a slow song has fewer beats in the same half minute, and a wild one less patience
      if (this.ears.style === 'club' && (this.ears.vigour ?? 0.5) < 0.5) limit = Math.max(limit, st === 'drop' ? 48 : 64); // long hypnotic records: let it work on you
      limit *= lerp(1.6, 0.85, I); if (suits(this.layer.scene, this.ears) < 0.3) limit *= 0.5; // the music has changed its mind: do not sit in the wrong world
      if (stay > limit - 8 && (!this.next || this.next.role !== role) && STAY[st] < 999 && st !== 'break') this.plan(role, show);
      if (stay >= limit - 2 && (line % 4 === 0 || stay > limit + 32) && STAY[st] < 999) {
        if (!this.next || this.next.role !== role) this.plan(role, show);
        if (this.cut(this.next.layer, { beats: Math.max(2, this.span(st, sig.energy, show.speed)), wipe: this.cross(this.next.layer.scene, st) })) {
          this.shot = this.newShot(0.4 + 0.5 * I);
          if (this.R() < 0.6) this.recolour(show, sig, key, false);
        }
      } else if (st !== 'silence' && line % (st === 'peak' || st === 'drop' ? 2 : 4) === 0 && stay > 6) {
        // Same world, new angle. Small moves in the groove, hard re-deals at the peak.
        const bold = (st === 'peak' || st === 'drop') && this.R() < 0.55 * I;
        if (bold) { const l = this.makeLayer(this.layer.scene); if (byId[l.scene].step) { l.key = this.layer.key; l.seed = this.layer.seed; } else { this.from = this.layer; this.mixBeats = 0.5; this.mixStart = sig.beat; this.mixT = 0; Object.assign(this, this.path(this.route(st))); } this.layer = l; this.shot = this.newShot(0.5 + 0.5 * I); } else {
          for (let k = 0; k < 3; k++) { const i = this.R.int(2, 11); this.layer.goal[i] = clamp(this.layer.goal[i] + (this.R() - 0.5) * 0.7, 0, 0.999); }
          if (this.R() < 0.5) this.shot = this.newShot(0.4 + 0.4 * I);
        }
      }
    }
    if (this.reroll) { this.reroll = false; const l = this.makeLayer(this.layer.scene); if (byId[l.scene].step) l.key = this.layer.key; this.layer = l; this.shot = this.newShot(0.7); }

    // ---- continuous motion ----
    const ease = 1 - Math.exp(-dt * 1.4);
    for (let i = 0; i < 16; i++) this.layer.genes[i] += (this.layer.goal[i] - this.layer.genes[i]) * ease;
    if (this.mixT < 1) { this.mixT = clamp((sig.beat - this.mixStart) / this.mixBeats); if (this.mixT >= 1 || sig.beat < this.mixStart - 1) { this.mixT = 1; this.from = null; } }
    this.palette = easePalette(this.palette, this.target, st === 'break' ? 1.1 : 2.2, dt);
    this.hue = damp(this.hue, 0.06 * Math.sin(this.clock * 0.05) + 0.05 * (sig.lead - 0.5) * sig.leadAmt, 1.5, dt);
    const s = this.shot, c = this.cam, rate = st === 'drop' ? 2.6 : st === 'break' ? 0.5 : 1.1, T = sig.tension;
    s.yaw += s.dyaw * dt; s.z += s.dz * dt;
    for (const k of ['yaw', 'pitch', 'roll', 'x', 'y', 'z']) c[k] = damp(c[k], s[k], rate, dt);
    const flow = sig.flow, punch = sig.kick * sig.energy * I;
    const yaw = c.yaw + 0.05 * Math.sin(flow * 0.21), pitch = c.pitch + 0.025 * Math.sin(flow * 0.17 + 1), roll = c.roll + 0.05 * T * Math.sin(sig.beat * 0.4);
    const R = m3.mul(m3.rot(2, roll), m3.mul(m3.rot(0, pitch), m3.rot(1, yaw)));
    const camT = [c.x, c.y, clamp(c.z - 0.75 * T * T - 0.07 * punch, -1.7, 0.6)];

    // ---- light ----
    if (this.dark && this.clock > this.darkUntil) this.dark = 0;
    // If the clock says a drop is due on the next beat, hold the light back for it.
    const L16 = (sig.barLen || 4) * 4, toLine = L16 - fract(sig.phraseBeat / L16) * L16;
    this.breath = damp(this.breath, st === 'build' && T > 0.62 && toLine < 1 ? 0.7 : 0, 22, dt);
    this.flash *= Math.exp(-dt * 6.5);
    let strobe = 1;
    const wantStrobe = this.hold.strobe || (!show.safe && st === 'build' && T > 0.86 && I > 0.7);
    if (wantStrobe) {
      const hz = bpm / 60; let div = 8; const max = show.safe ? 2.9 : 16;
      while (hz * div > max && div > 0.25) div /= 2;
      strobe = fract(sig.beat * div) < 0.45 ? 1 : 0.02;
    }
    const lights = { silence: 0.55, intro: 0.85, groove: 1, break: 0.86, build: lerp(0.95, 0.8, T), drop: 1.22, peak: 1.12 }[st] ?? 1;
    const punchy = 1 + 0.12 * sig.kick * sig.energy * I;
    const master = show.master * (this.hold.blackout ? 0 : 1) * (1 - 0.97 * this.dark) * (1 - this.breath);
    if (newBeat && this.accent.glitch && (st === 'peak' || st === 'drop' || T > 0.7) && this.R() < 0.22 * I) this.glitch = 1;
    this.glitch *= Math.exp(-dt * 9);
    { // after a real drop the world folds in on itself, differently on every beat, for two bars
      const b = sig.beat - this.burst, on = show.auto && I > 0.55 && b >= 0.98 && b < (sig.barLen || 4) * 2 && sig.dropAmt > 0.6 && !isPeople(this.layer.scene) && !byId[this.layer.scene].solid && !this.room.floor && !this.from; this.fold = on ? [0, 4, 0, 6, 0, 8, 3, 0][Math.floor(b) % 8] : 0;
      if (b > 0 && b < (sig.barLen || 4) * 2 && newBeat && I > 0.6 && !(byId[this.layer.scene].grounded && this.room.floor)) { this.shot = this.newShot(0.75 * I); this.cam = { ...this.shot, z: this.shot.z - 0.25 }; } // and the camera cuts with it
      this.heat *= Math.exp(-dt / 90); }
    const walls = show.surfaces.length;
    const line = { silence: 0.15, intro: 0.5, groove: 0.4, break: 0.12, build: 0.35 + 0.6 * T, drop: 0.9 * Math.exp(-sig.dropAge / 6) + 0.35, peak: 0.45 }[st] ?? 0.4;
    const want = [show.outline * 2 * line * (walls > 1 ? 1 : 0.55), this.accent.grid * (st === 'break' ? 0.2 : 0.7) * I * (byId[this.layer.scene].traits.organic < 0.3 ? 1 : 0.25), this.accent.lamp * (byId[this.layer.scene].traits.light > 0.55 ? 1 : 0.35), ((this.accent.trail ?? 0) > 0.8 ? (st === 'drop' || st === 'peak' ? 0.7 : 0.3) : 0) * I + 0.9 * sig.dropFade(0.8)];
    this.over = this.over.map((v, i) => damp(v, want[i], 3, dt));
    const trail = show.trails * (this.accent.trail ?? 0.6) * (st === 'break' ? 1 : 0.86);

    const look = {
      layer: this.layer, from: this.from, mix: this.wipe === 0 || this.wipe === 5 ? smoothstep(0, 1, this.mixT) : this.mixT, wipe: this.wipe, wipeDir: this.wipeDir, wipeAt: this.wipeAt, mixBeats: this.mixBeats, palette: this.palette, hueShift: this.hue,
      cam: { R, T: camT }, over: this.over, fold: this.fold, trip: this.trip.update(sig, this.layer, show.trip, byId[this.layer.scene].trip ?? (isPeople(this.layer.scene) ? 0.22 : 1), dt, byId[this.layer.scene].oil),
      post: {
        trail: clamp(trail + 0.25 * T * show.trails, 0, 0.965), zoom: (0.0025 + 0.012 * T) * show.trails * 1.4, spin: this.accent.spin * show.trails * (1 + 2 * T),
        exposure: lights * punchy * lerp(0.8, 1.12, I), saturation: lerp(1.25, lerp(0.35, 1.15, show.trip), smoothstep(0.35, 0.95, T)) + (st === 'drop' ? 0.12 : 0), contrast: 0.3 + 0.2 * T,
        bloom: show.glow * lerp(0.42, 0.75, smoothstep(0, 1, T + sig.dropFade(1.5))), streak: this.accent.streak, aberration: 0.18 + 0.9 * T * I + 1.6 * sig.dropFade(0.9) * I,
        glitch: this.glitch * I, ripple: (st === 'drop' || st === 'peak' ? 0.75 : 0.2) * I + sig.dropFade(1.2) * 1.5, grain: 0.25,
      },
      master, flash: this.flash * 1.6, strobe, freeze: this.hold.freeze, blackout: this.hold.blackout,
    };
    if (this.hold.metronome) { // bare flashes on the beat, for lining light up with sound
      look.post.exposure = 0.04; look.post.bloom = 0; look.over = [0, 0, 0, 0]; look.master = 1; look.strobe = 1; look.flash = fract(sig.beat) < 0.14 && sig.bpm ? 3 : 0;
    }
    return look;
  }

  /** What the remote shows. */
  report() {
    return { scene: this.layer.scene, next: this.request?.layer?.scene || this.next?.layer.scene || null, scheme: this.mood, note: this.note, genes: Array.from(this.layer.goal, (v) => +v.toFixed(3)), hold: { ...this.hold } };
  }
}
export { SCHEMES, SENSE };
