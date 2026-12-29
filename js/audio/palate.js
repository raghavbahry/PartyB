// Turns five hundred kinds of sound into the few things a show wants to know: what family
// of music this is, how it feels, and whether anybody is singing.

import { clamp, lerp } from '../core/math.js';

/** For each family, the sounds that speak for it, and how loudly. */
export const FAMILIES = {
  indian: { 'Music of Bollywood': 1.6, 'Carnatic music': 1.3, Tabla: 1.2, Sitar: 1.1, 'Music of Asia': 0.45 },
  mideast: { 'Middle Eastern music': 2, 'Traditional music': 0.2, Mandolin: 0.3 },
  latin: { 'Salsa music': 1.4, 'Music of Latin America': 1.4, Flamenco: 0.7, Accordion: 0.3, Maraca: 0.4, 'Wood block': 0.3, Trumpet: 0.3 },
  club: { Techno: 1, 'House music': 1.1, 'Trance music': 1, 'Electronic dance music': 1, 'Dance music': 0.6, 'Electronic music': 0.6, 'Drum and bass': 0.8, Dubstep: 0.8, Electronica: 0.6, 'Drum machine': 0.5 },
  hiphop: { 'Hip hop music': 1.6, Rapping: 1.2, Beatboxing: 0.4, 'Scratching (performance technique)': 0.6, 'Rhythm and blues': 0.3 },
  soul: { 'Soul music': 1.1, 'Rhythm and blues': 1.1, Funk: 1.1, Disco: 1.2, 'Gospel music': 0.3 },
  rock: { 'Rock music': 1.2, 'Heavy metal': 1, 'Punk rock': 0.9, Grunge: 0.7, 'Rock and roll': 0.8, 'Progressive rock': 0.6, 'Electric guitar': 0.8, 'Drum kit': 0.2 },
  pop: { 'Pop music': 1.8, Song: 0.8, Singing: 0.5, 'Independent music': 0.5, 'Happy music': 0.3, Synthesizer: 0.2 },
  reggae: { Reggae: 3.2, Ska: 0.8 },
  african: { 'Music of Africa': 1.7, Afrobeat: 1.5 },
  jazz: { Jazz: 1.4, 'Swing music': 1, Saxophone: 0.8, 'Double bass': 0.7, Vibraphone: 0.4, Blues: 0.6 },
  classical: { 'Classical music': 1.3, Orchestra: 1, 'Violin, fiddle': 0.6, Cello: 0.6, 'String section': 0.6, Piano: 0.5, Opera: 0.7, Harpsichord: 0.4, 'Bowed string instrument': 0.6 },
  folk: { 'Folk music': 1.1, Country: 1, Bluegrass: 0.8, Banjo: 0.7, 'Acoustic guitar': 0.8, Mandolin: 0.5, 'Traditional music': 0.6 },
};
/** Moods as pairs that pull against each other. */
const FEEL = {
  tender: { 'Tender music': 1.2, 'Sad music': 0.8, Lullaby: 0.4, 'New-age music': 0.4, 'Ambient music': 0.4, 'Exciting music': -0.7, 'Angry music': -0.6, 'Dance music': -0.6 },
  dark: { 'Scary music': 1, 'Angry music': 0.8, 'Sad music': 0.4, 'Heavy metal': 0.4, 'Happy music': -1 },
  bright: { 'Happy music': 1.3, 'Exciting music': 0.5, 'Christmas music': 0.2, 'Sad music': -0.8, 'Scary music': -0.8 },
};

/** How likely each sound is to be reported for music in general, so that only surprises count. Set by tools/ear/usual.mjs. */
import { USUAL } from './usual.js';

export class Palate {
  constructor() { this.x = null; this.n = 0; this.score = {}; this.style = null; this.sure = 0; this.feel = { tender: 0, dark: 0, bright: 0 }; this.voice = 0; this.vigour = 0.5; this.music = 1; this.crowd = 0; }

  add(tags, brain) {
    this.n++; this.fresh = false; const X = (this.x ||= {}), F = (this.f ||= {}), z = {}, now = {}; let far = 0, m = 0;
    for (const [name, p] of Object.entries(tags)) { const u = USUAL[name], l = Math.log(p + 1e-5) - Math.log(1 - p + 1e-5); now[name] = u ? clamp((l - u[0]) / u[1], -3, 4) : 0; F[name] = name in F ? lerp(F[name], now[name], 0.5) : now[name]; if (u && name in X) { far += (F[name] - X[name]) ** 2; m++; } }
    // A new song sounds unlike the last few seconds and unlike the last minute. The less it
    // resembles them, the faster the past is let go; a pause or a new tempo settles it.
    far = Math.sqrt(far / Math.max(1, m)); this.far = far; this.since = (this.since || 0) + 1; const cue = brain && brain.time - (brain.turned ?? -99) < 9;
    if (this.n > 5 && this.since > 6 && ((cue && far > 0.5) || far > 1.1)) { Object.assign(X, F); this.n = 3; this.since = 0; this.fresh = true; }
    const k = Math.max(0.09 + 0.3 * clamp((far - 0.55) / 0.5), 1 / this.n); for (const name in now) { X[name] = name in X ? lerp(X[name], now[name], k) : now[name]; z[name] = X[name]; }
    const pull = (w) => { let s = 0, t = 0; for (const [n, g] of Object.entries(w)) { const v = z[n] ?? 0; s += g * (v > 0 ? v : v * 0.5); t += Math.abs(g); } return s / Math.sqrt(t); };
    for (const f in FAMILIES) this.score[f] = pull(FAMILIES[f]);
    // the instruments of the subcontinent leave no doubt; without one of them, do not guess
    { const m = Math.max(z['Music of Bollywood'] ?? 0, z.Tabla ?? 0, z.Sitar ?? 0, z['Carnatic music'] ?? 0); this.score.indian -= 0.9 * clamp((2.2 - m) / 1.2); }
    // the drums have a say as well
    const S = this.score, bpm = brain?.bpm || 0, four = brain?.driven ? brain.kickPresence : 0; if (four > 0.8 && bpm > 116 && bpm < 150) S.club += 0.7 * (four - 0.8) * 5; if (!brain?.driven) S.club -= 0.8;
    const rank = Object.entries(S).sort((a, b) => b[1] - a[1]), [best, v] = rank[0], lead = v - rank[1][1]; this.sure = clamp(0.25 + 0.5 * lead + 0.15 * v);
    if (!this.style || (best !== this.style && v > (S[this.style] ?? -9) + (this.n < 6 ? 0.05 : 0.35))) { if (this.n >= 3) this.style = best; }
    for (const m in FEEL) this.feel[m] = lerp(this.feel[m], clamp(0.5 + 0.28 * pull(FEEL[m])), this.since < 3 ? 0.6 : 0.25);
    this.voice = lerp(this.voice, clamp(0.5 + 0.25 * Math.max(z.Singing ?? 0, z.Rapping ?? 0, z.Song ?? 0)), 0.3);
    this.vigour = lerp(this.vigour, clamp(0.5 + 0.22 * pull({ 'Exciting music': 1, 'Dance music': 1, 'Angry music': 0.4, 'Tender music': -1, 'Sad music': -0.8, 'Ambient music': -0.6 })), this.since < 3 ? 0.6 : 0.25);
    this.music = lerp(this.music, tags.Music ?? 1, 0.2);
  }
  /** Is this the kind of night where a drop is a drop? */
  get club() { return this.style === null || this.style === 'club'; }
}
