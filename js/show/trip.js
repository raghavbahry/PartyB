// How far gone the room is.
//
// Every world that is not a dancer passes through this on its way to the wall. Surfaces
// breathe and melt, whatever moves drags a rainbow behind it, colour slides over light like
// oil, the picture folds into its own reflection, and the dark fills up with the shapes
// people have always reported seeing there: honeycombs, spirals, cobwebs and tunnels.
//
// It behaves the way the real thing does. It comes on slowly the longer you look, it
// deepens when the floor drops out of the music, it closes in before a drop and breaks over
// you when the drop lands. Nothing in it flashes: it is all drift, so the safe setting for
// strobes does not need to touch it.

import { clamp, damp, fract, lerp, smoothstep } from '../core/math.js';

/** Doses. Each new world is seen on a different one. */
const DOSES = [
  { id: 'breathe', warp: 1, echo: 0.6, hue: 0.55, vision: 0.7, melt: 0, dir: 1, kind: 2, swirl: 0.2, fold: 0 },
  { id: 'oil', warp: 0.7, echo: 0.5, hue: 1, vision: 0.7, melt: 0.3, dir: 1, kind: 3, swirl: -0.3, fold: 0 },
  { id: 'melt', warp: 1.1, echo: 0.8, hue: 0.7, vision: 0.6, melt: 1, dir: 0.4, kind: 3, swirl: 0, fold: 0 },
  { id: 'mandala', warp: 0.5, echo: 0.7, hue: 0.6, vision: 0.8, melt: 0, dir: 1, kind: 1, swirl: 0.3, fold: 6 },
  { id: 'tunnel', warp: 0.6, echo: 1, hue: 0.7, vision: 1, melt: 0, dir: 1.6, kind: 0, swirl: 0.8, fold: 0 },
  { id: 'mirror', warp: 0.7, echo: 0.6, hue: 0.6, vision: 0.7, melt: 0, dir: -0.9, kind: 2, swirl: -0.6, fold: 4 },
  { id: 'ropes', warp: 0.8, echo: 0.9, hue: 0.7, vision: 0.9, melt: 0.2, dir: 1.2, kind: 4, swirl: 0.4, fold: 0 },
  { id: 'star', warp: 0.6, echo: 0.8, hue: 0.8, vision: 0.8, melt: 0, dir: 1.2, kind: 1, swirl: 0.5, fold: 8 },
];
const KEYS = ['warp', 'echo', 'hue', 'vision', 'melt', 'dir', 'swirl'];

export class Trip {
  constructor() { this.now = { ...DOSES[0] }; this.level = 0; this.fold = 0; this.key = ''; this.age = 0; this.drift = 0; this.breath = 0; this.kind = 2; this.sides = 6; }

  /**
   * `want`: the host's slider. `hold`: how much this world can take before you lose sight of
   * it, 1 for abstract things and creatures, a third for people. `oil`: how much its own
   * colours may be painted over.
   */
  update(sig, layer, want, hold, dt, oil = 1) {
    if (layer.key !== this.key) { this.key = layer.key; this.dose = DOSES[Math.floor(fract(layer.seed * 97.31) * DOSES.length)]; this.age = 0; this.turn = fract(layer.seed * 53.7) < 0.5 ? 1 : -1; }
    this.age += dt; const D = this.dose, st = sig.state, live = st === 'silence' ? 0.25 : 1;
    // comes on over half a minute; a breakdown lets go of the ground; a build closes in
    const on = lerp(0.5, 0.78, smoothstep(2, 32, this.age)), mood = st === 'break' ? 0.95 : st === 'build' ? 0.86 + 0.2 * sig.tension : st === 'drop' ? 0.85 : st === 'peak' ? 0.8 : on, burst = sig.dropFade(2.2);
    this.level = damp(this.level, want * live * clamp(Math.max(on, mood) + 0.35 * burst, 0, 1.25), st === 'break' ? 0.5 : 1.3, dt);
    for (const k of KEYS) this.now[k] = damp(this.now[k], D[k], 0.7, dt);
    const N = this.now, L = this.level, squeeze = sig.tension * sig.tension;
    this.drift += dt * (0.35 + 0.5 * sig.energy + 0.8 * sig.tension + 1.6 * burst); // the clock everything here runs on
    this.breath = damp(this.breath, 0.5 + 0.5 * Math.sin(sig.bar * Math.PI * (st === 'break' ? 0.5 : 1)) + 0.5 * sig.kick * sig.energy, 6, dt); // the walls breathe once every two bars
    // Folding is the strongest thing it does, so it comes and goes: a few bars in, a few bars out.
    const eight = Math.floor(sig.bar / 4), turn = fract(Math.sin((eight + layer.seed * 40) * 12.9898) * 43758.5), room = hold > 0.45 ? 1 : 0;
    const folds = room * (st === 'build' ? smoothstep(0.35, 0.85, sig.tension) * 0.8 : D.fold && turn < (st === 'break' || st === 'peak' ? 0.75 : 0.45) ? 0.72 : turn < 0.13 && L > 0.7 ? 0.6 : 0) + room * 0.9 * clamp(burst * 1.4) * (D.fold ? 1 : 0.4);
    if (this.fold < 0.04) this.sides = D.fold || [4, 6, 8, 5][Math.floor(turn * 40) % 4];
    this.fold = damp(this.fold, clamp(folds) * smoothstep(0.35, 0.8, L), burst > 0.3 ? 5 : 0.8, dt); if (this.kind !== D.kind && (N.vision < 0.02 || this.age > 0.4)) this.kind = D.kind;
    return {
      a: [N.warp * L * hold * (1 + 0.5 * squeeze + 0.9 * burst), N.echo * L * lerp(0.5, 1, hold), N.hue * L * lerp(0.35, 1, hold) * oil, N.vision * L * hold * (st === 'break' ? 1.35 : 1) * (1 - 0.4 * clamp(burst))],
      b: [N.dir * this.turnless(sig), this.kind, N.swirl * this.turn, N.melt * L * hold], fold: this.fold, sides: this.sides, t: this.drift, breath: this.breath,
      // how long the past hangs in the air
      trail: clamp(0.8 + 0.155 * N.echo * L + 0.03 * squeeze, 0, 0.965) * smoothstep(0.03, 0.3, L * N.echo),
    };
  }
  /** Before a drop everything is pulled in; afterwards it flies out. */
  turnless(sig) { return sig.state === 'build' ? lerp(1, -1.7, smoothstep(0.3, 0.8, sig.tension)) : 1 + 2.4 * sig.dropFade(1.1); }
}
export { DOSES };
export const NONE = { a: [0, 0, 0, 0], b: [1, 2, 0, 0], fold: 0, sides: 6, t: 0, breath: 0, trail: 0 };
