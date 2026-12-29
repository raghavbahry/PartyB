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
  }

  /** How much of a drop's afterglow is left, `s` seconds after it. */
  dropFade(s) { return this.dropAmt * Math.exp(-this.dropAge / s); }

  update(brain, now, dt, { latency = 0, speed = 1, events = [] } = {}) {
    this.dt = dt; this.time += dt;
    const live = brain.state !== 'silence';
    const t = now + latency, bpm = brain.bpm || 0;
    this.bpm = bpm; this.conf = brain.conf; this.state = brain.state;
    const beat = bpm ? brain.beatAt(t) : this.beat + dt * 1.6;
    // The clock may be corrected backwards by a few milliseconds; the picture never is.
    this.beat = beat < this.beat && this.beat - beat < 0.3 ? this.beat + dt * 0.2 : beat;
    this.bar = bpm ? brain.barAt(t) : this.beat / 4;
    const ph = bpm ? brain.phraseAt(t) : this.beat / 32;
    this.phraseIndex = Math.floor(ph); this.phraseBeat = (ph - this.phraseIndex) * 32;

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
    const trust = live && brain.kickPresence > 0.45 ? smoothstep(0.35, 0.6, brain.conf) : 0;
    this.trust = damp(this.trust, trust, 4, dt);
    const f = fract(this.beat), T = bpm ? 60 / bpm : 0.5;
    const clock = Math.exp(-f * T * 7.5) * (0.7 + 0.3 * brain.kickPresence) * Math.min(1, brain.kickPresence * 1.3);
    this.kick = lerp(this._k, clock, this.trust);
    const idx = Math.floor(this.beat);
    const ticked = idx > this._beatFloor && idx - this._beatFloor < 8;
    this._beatFloor = idx;
    this.kickHit = this.trust > 0.5 ? (ticked ? 0.9 * brain.kickPresence : 0) : hit;
    // Without a kick the pulse becomes a slow breath, so breakdowns still live.
    const breath = 0.28 * (0.5 + 0.5 * Math.cos(this.beat * Math.PI * 0.5)) * (live ? 1 : 0.5);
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
    // Musical time: runs with the energy of the track, so motion never jumps.
    this.speed = damp(this.speed, speed, 3, dt);
    this.flow += dt * this.speed * (0.3 + 1.05 * this.energy * this.energy + 0.75 * this.kick * this.energy + 0.9 * this.tension + 1.6 * this.dropAmt * Math.exp(-this.dropAge * 1.2));
    return this;
  }
}
