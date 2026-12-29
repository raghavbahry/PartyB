// The bridge from ear to eye. Turns the brain's readings into smooth, frame-rate
// independent values at the exact moment the light will leave the projector.

import { clamp, damp, fract, lerp, smoothstep } from '../core/math.js';

export class Signal {
  constructor() {
    this.time = 0; this.dt = 1 / 60; this.flow = 0;
    this.beat = 0; this.bar = 0; this.phraseBeat = 0; this.phraseIndex = 0; this.bpm = 0; this.conf = 0;
    this.kick = 0; this.snare = 0; this.hat = 0; this.pulse = 0; this.kickHit = 0; this.dropHit = 0;
    this.bands = [0, 0, 0, 0]; this.air = 0; this.energy = 0; this.tension = 0;
    this.dropAge = 99; this.dropAmt = 0; this.lead = 0.5; this.leadAmt = 0; this.noise = 0;
    this.kicks = [9, 9, 9, 9]; this.spectrum = new Float32Array(64); this.state = 'silence';
    this.level = 0; this.trust = 0; this._k = 0; this._drop = -99; this._beatFloor = 0; this.speed = 1;
    this.barLen = 4; this.phraseLen = 32; this.style = null; this.driven = true; this.step = { beat: 0, bpm: 120, rate: 1, off: 0 };
  }

  /** How much of a drop's afterglow is left, `s` seconds after it. */
  dropFade(s) { return this.dropAmt * Math.exp(-this.dropAge / s); }

  /**
   * Nobody steps on every beat of drum and bass, or once every two seconds in a ballad.
   * This is the pulse a body would pick: the beat itself, half of it, twice it, or the
   * first of three in a fast waltz, always landing where the music does.
   */
  dance(dt, bpm) {
    const D = this.step, three = this.barLen === 3; let r = D.rate; const v = bpm * r;
    if (three) r = bpm > (r < 1 ? 138 : 150) ? 1 / 3 : bpm < 58 ? 2 : 1; else if (v > 158) r /= 2; else if (v < 60) r *= 2; if (!three && ![0.5, 1, 2].includes(r)) r = 1;
    if (r !== D.rate) { D.rate = r; D.off = D.beat - (r === 1 / 3 ? this.bar : this.beat * r); }
    const raw = r === 1 / 3 ? this.bar : this.beat * r, near = Math.round(D.off); D.off += (near - D.off) * Math.min(1, dt * 1.2); // slide back onto the grid without a jump
    const beat = raw + D.off; if (Math.abs(beat - D.beat) > 1.5) D.off = Math.round(D.beat) - Math.round(raw); D.beat = Math.max(raw + D.off, D.beat - 0.02); D.bpm = bpm * r;
  }

  update(brain, now, dt, { latency = 0, speed = 1, events = [] } = {}) {
    this.dt = dt; this.time += dt;
    const live = brain.state !== 'silence';
    const t = now + latency, bpm = brain.bpm || 0;
    this.bpm = bpm; this.conf = brain.conf; this.state = brain.state;
    const beat = bpm ? brain.beatAt(t) : this.beat + dt * 1.6;
    // The clock may be corrected backwards by a few milliseconds; the picture never is.
    this.beat = beat < this.beat && this.beat - beat < 0.3 ? this.beat + dt * 0.2 : beat;
    this.barLen = brain.barLen || 4; this.phraseLen = this.barLen * 8; this.style = brain.style; this.driven = brain.driven; this.bar = bpm ? brain.barAt(t) : this.beat / 4;
    const ph = bpm ? brain.phraseAt(t) : this.beat / 32;
    this.phraseIndex = Math.floor(ph); this.phraseBeat = (ph - this.phraseIndex) * this.phraseLen;

    let hit = 0;
    this.dropHit = 0;
    for (const e of events) {
      if (e.type === 'kick') hit = Math.max(hit, e.strength);
      if (e.type === 'drop') { this._drop = this.time; this.dropAmt = e.strength; this.dropHit = e.strength; }
      if (e.type === 'fakeout') this.dropAmt *= 0.3;
    }
    this._k = Math.max(this._k * Math.exp(-dt * 7.5), hit);
    // Locked and confident: play from the clock, which is already early enough to
    // beat the projector's delay. Otherwise: react to what was just heard.
    const soft = brain.driven === false, trust = live && (brain.kickPresence > 0.45 || (brain.following && soft)) ? smoothstep(0.35, 0.6, brain.conf) : 0;
    this.trust = damp(this.trust, trust, 4, dt);
    const f = fract(this.beat), T = bpm ? 60 / bpm : 0.5;
    const strong = Math.max(Math.min(1, brain.kickPresence * 1.3), soft ? 0.35 + 0.35 * brain.energy : 0), onOne = soft && Math.floor(this.bar * this.barLen + 1e-3) % this.barLen === 0 ? 1.25 : 1;
    const clock = Math.min(1, Math.exp(-f * T * (soft ? 5 : 7.5)) * (0.7 + 0.3 * strong) * strong * onOne);
    this.kick = lerp(this._k, clock, this.trust);
    const idx = Math.floor(this.beat);
    const ticked = idx > this._beatFloor && idx - this._beatFloor < 8;
    this._beatFloor = idx;
    this.kickHit = this.trust > 0.5 ? (ticked ? 0.9 * strong : 0) : hit;
    // Without a kick the pulse becomes a slow breath, so breakdowns still live.
    const breath = 0.28 * (0.5 + 0.5 * Math.cos((this.beat * Math.PI * 2) / this.barLen)) * (live ? 1 : 0.5);
    const roll = this.state === 'build' ? this.tension * Math.exp(-fract(this.beat * (this.tension > 0.75 ? 4 : this.tension > 0.5 ? 2 : 1)) * 3) * 0.8 : 0;
    this.pulse = Math.max(this.kick, breath, roll);
    for (let i = 3; i > 0 && this.kickHit; i--) this.kicks[i] = this.kicks[i - 1];
    if (this.kickHit) this.kicks[0] = 0;
    for (let i = 0; i < 4; i++) this.kicks[i] = Math.min(9, this.kicks[i] + (this.kickHit && i === 0 ? 0 : dt));

    this.snare = damp(this.snare, brain.hits.snare, brain.hits.snare > this.snare ? 90 : 9, dt);
    this.hat = damp(this.hat, brain.hits.hat, brain.hits.hat > this.hat ? 90 : 16, dt);
    const e = brain.env;
    const want = [e.sub, Math.max(e.kick, e.low), Math.max(e.lowmid, e.mid), e.high];
    this.bands = this.bands.map((v, i) => damp(v, want[i], want[i] > v ? 45 : 8, dt));
    this.air = damp(this.air, e.air, 12, dt);
    this.energy = damp(this.energy, live ? brain.energy : 0.06, 3, dt);
    this.tension = damp(this.tension, brain.tension, brain.tension > this.tension ? 3 : 14, dt);
    this.lead = damp(this.lead, brain.lead, 9, dt); this.leadAmt = damp(this.leadAmt, brain.leadAmt, 6, dt);
    this.noise = damp(this.noise, brain.flat, 5, dt);
    this.level = clamp(brain.loudFast || 0);
    this.dropAge = Math.min(99, this.time - this._drop);
    for (let i = 0; i < 64; i++) this.spectrum[i] = damp(this.spectrum[i], live ? brain.spectrum[i] : 0, brain.spectrum[i] > this.spectrum[i] ? 60 : 9, dt);
    this.dance(dt, bpm || 96);
    // Musical time: runs with the energy of the track, so motion never jumps.
    this.speed = damp(this.speed, speed, 3, dt);
    this.flow += dt * this.speed * (0.3 + 1.05 * this.energy * this.energy + 0.75 * this.kick * this.energy + 0.9 * this.tension + 1.6 * this.dropAmt * Math.exp(-this.dropAge * 1.2));
    return this;
  }
}
