// What goes with what. Every world knows which music it belongs to, how fierce it is, and
// what is on screen when it begins and when it ends, so that one can turn into the next
// for a reason: a ring of light opens into a tunnel, silk becomes ink, fire catches.

import { clamp } from '../core/math.js';

/** like: families of music (1 is neutral). fierce: 0 tender, 1 furious. in/out: what the eye is holding. */
const S = (like, fierce, into, out, extra = {}) => ({ like, fierce, in: into.split(' '), out: out.split(' '), ...extra });
export const SENSE = {
  temple: S({ indian: 3.6, classical: 1.1, club: 0.7 }, 0.55, 'figure gold', 'gold ring'), kathak: S({ indian: 3.5, classical: 1.2, club: 0.8 }, 0.7, 'figure gold', 'ring silk'), garba: S({ indian: 3.9, mideast: 1.2, folk: 1.1 }, 0.8, 'ring crowd', 'ring sparks'), bhangra: S({ indian: 4, hiphop: 1.3, african: 1.1, club: 1 }, 0.95, 'crowd fire', 'sparks beam'), filmi: S({ indian: 4.4, pop: 1.3, soul: 1.1 }, 0.85, 'crowd gold', 'sparks gold'),
  tango: S({ latin: 2, classical: 1.6, jazz: 1.4, folk: 1.1 }, 0.3, 'figure silk', 'silk smoke'), velvet: S({ soul: 2, pop: 1.3, indian: 1.2, jazz: 1.4 }, 0.12, 'figure silk smoke', 'liquid silk'), oasis: S({ mideast: 3.6, indian: 2, latin: 1.2 }, 0.4, 'figure gold smoke', 'gold sparks'), strut: S({ club: 1.4, hiphop: 1.6, soul: 1.4, pop: 1.3 }, 0.6, 'figure beam lines', 'lines water'), duende: S({ latin: 2.4, folk: 1.4, classical: 1 }, 0.6, 'figure fire', 'fire silk'), silk: S({ classical: 2, folk: 1.5, pop: 1.2, soul: 1.2, indian: 1.1 }, 0.1, 'figure silk water', 'liquid water'), afterhours: S({ soul: 2.4, latin: 1.7, pop: 1.3, club: 1.1 }, 0.7, 'crowd glass sparks', 'sparks glass'), crew: S({ pop: 1.8, hiphop: 1.8, african: 1.9, soul: 1.4, latin: 1.5, rock: 1.3 }, 0.75, 'crowd', 'crowd sparks'),
  chrome: S({ hiphop: 1.8, club: 1.5, soul: 1.6, rock: 1.3, reggae: 1.2 }, 0.55, 'figure beam metal', 'beam metal'), twins: S({ hiphop: 1.7, club: 1.6, soul: 1.4, latin: 1.2 }, 0.65, 'figure beam metal', 'beam lines'), halo: S({ soul: 1.5, classical: 1.4, pop: 1.2, club: 1.1 }, 0.3, 'ring figure void', 'ring'), aerial: S({ classical: 1.6, pop: 1.2, club: 1.1, folk: 1.1 }, 0.45, 'silk figure', 'silk'), plumes: S({ jazz: 2.8, soul: 1.5, classical: 1 }, 0.35, 'figure silk smoke', 'smoke silk'), revue: S({ jazz: 2.2, soul: 1.8, pop: 1.3, latin: 1.3 }, 0.85, 'crowd sparks gold', 'sparks'), cabaret: S({ jazz: 2.8, soul: 1.7, rock: 1.1 }, 0.4, 'figure beam smoke', 'smoke beam'), heels: S({ pop: 1.8, hiphop: 1.8, club: 1.5, latin: 1.7, african: 1.4 }, 0.9, 'crowd blocks lines', 'blocks'), fuego: S({ african: 2.2, latin: 1.6, mideast: 1.5, club: 1.1, rock: 1.1 }, 0.75, 'fire figure', 'fire sparks'), masque: S({ classical: 2.8, jazz: 1.2, folk: 1.1 }, 0.25, 'figure gold smoke', 'gold smoke'),
  colossus: S({ club: 1.4, rock: 1.3, classical: 1.2 }, 0.6, 'metal figure', 'metal'), visage: S({ club: 1.2, soul: 1.3, classical: 1.3 }, 0.2, 'eye figure void', 'eye void'), hunt: S({ rock: 1.5, african: 1.5, club: 1.2 }, 0.9, 'crowd metal', 'sparks metal'), leviathan: S({ club: 1.6, rock: 1.4, classical: 1.3, african: 1.3, hiphop: 1.2 }, 0.55, 'water metal ring', 'water silk'),
  nest: S({ club: 1.6, african: 1.5, hiphop: 1.3, latin: 1.2 }, 0.75, 'water ring crowd', 'silk ring'), dragon: S({ club: 1.6, rock: 1.6, hiphop: 1.4, classical: 1.2 }, 0.85, 'smoke gold fire', 'fire smoke gold'), kraken: S({ club: 1.6, rock: 1.3, reggae: 1.4, hiphop: 1.2 }, 0.55, 'water eye void', 'liquid water eye'), whale: S({ club: 1.5, classical: 1.6, soul: 1.5, pop: 1.3, folk: 1.3 }, 0.22, 'void water', 'void sparks'),
  garden: S({ club: 1.5, african: 1.6, reggae: 1.6, folk: 1.4, soul: 1.2 }, 0.4, 'void sparks gold', 'sparks void'), moths: S({ club: 1.5, classical: 1.4, soul: 1.3, mideast: 1.3 }, 0.5, 'sparks eye crowd', 'eye ring sparks'), watchers: S({ club: 1.5, rock: 1.4, hiphop: 1.3 }, 0.65, 'eye ring', 'eye void'), medusa: S({ soul: 1.3, classical: 1.4, pop: 1.1 }, 0.15, 'water void', 'water liquid'),
  ricochet: S({ club: 1.3, pop: 1.3, hiphop: 1.3, latin: 1.2 }, 0.8, 'blocks', 'blocks'), collapse: S({ rock: 1.8, club: 1.4, hiphop: 1.2 }, 1, 'blocks glass', 'blocks void'), kinetic: S({ club: 1.5, hiphop: 1.3, pop: 1.1 }, 0.75, 'blocks metal', 'blocks lines'), cathedral: S({ classical: 1.9, club: 1.2, rock: 1.1 }, 0.4, 'beam glass smoke', 'beam glass'), tunnel: S({ club: 1.7, rock: 1.3 }, 0.95, 'ring void beam', 'ring beam'),
  swarm: S({ club: 1.2, classical: 1.3, pop: 1.1 }, 0.5, 'sparks figure gold', 'sparks'), fluid: S({ soul: 1.4, pop: 1.2, classical: 1.3, reggae: 1.6 }, 0.35, 'liquid smoke water', 'liquid smoke'), ferro: S({ club: 1.5, rock: 1.4, hiphop: 1.2 }, 0.75, 'metal liquid', 'metal liquid'), coral: S({ african: 1.3, reggae: 1.6, folk: 1.3 }, 0.35, 'liquid water', 'liquid'), storm: S({ rock: 1.7, classical: 1.3 }, 0.7, 'smoke void', 'smoke beam'), singularity: S({ club: 1.4, rock: 1.2, classical: 1.2 }, 0.7, 'ring void eye', 'ring void'), fractal: S({ club: 1.3, indian: 1.3, mideast: 1.5 }, 0.5, 'gold glass', 'gold glass'),
  lasers: S({ club: 1.8, hiphop: 1.2, pop: 1.2 }, 0.95, 'beam lines smoke', 'beam lines'), optic: S({ club: 1.3, soul: 1.2, rock: 1.1 }, 0.7, 'lines ring', 'lines ring'), signal: S({ club: 1.4, hiphop: 1.2 }, 0.6, 'lines', 'lines blocks'), ridges: S({ rock: 1.3, folk: 1.4, classical: 1.2 }, 0.4, 'lines', 'lines'), hyperbolic: S({ indian: 1.7, mideast: 1.8, classical: 1.4 }, 0.5, 'glass ring gold', 'glass ring'),
};
/** Names for the kinds of music, and what a host may lean the night towards. The ears still hear every beat for themselves. */
export const KIND = { indian: 'Bollywood', mideast: 'Middle Eastern', latin: 'Latin', club: 'club music', hiphop: 'hip-hop', soul: 'soul', rock: 'rock', pop: 'pop', reggae: 'reggae', african: 'Afrobeats', jazz: 'jazz', classical: 'classical', folk: 'folk' };
export const TASTES = [['auto', 'Whatever plays'], ['indian', 'Bollywood'], ['club', 'Club'], ['hiphop', 'Hip-hop'], ['pop', 'Pop'], ['latin', 'Latin'], ['rock', 'Rock'], ['romance', 'Romance']];
export function lean(ears, taste) {
  if (!taste || taste === 'auto') return ears; if (taste === 'romance') return { ...ears, feel: { ...(ears.feel || {}), tender: Math.max(0.85, ears.feel?.tender ?? 0) }, vigour: Math.min(0.4, ears.vigour ?? 0.4) };
  return { ...ears, style: taste, told: true, sure: Math.max(0.85, ears.style === taste ? ears.sure : 0) };
}
const PEOPLE = new Set(['temple', 'kathak', 'garba', 'bhangra', 'filmi', 'tango', 'velvet', 'oasis', 'strut', 'duende', 'silk', 'afterhours', 'crew', 'chrome', 'twins', 'halo', 'aerial', 'plumes', 'revue', 'cabaret', 'heels', 'fuego', 'masque', 'colossus', 'visage']);
export const isPeople = (id) => PEOPLE.has(id);

/** How right a world is for this music. */
export function suits(id, { style = null, sure = 0, feel = null, vigour = 0.5, energy = 0.6, told = false } = {}) {
  const q = SENSE[id]; if (!q) return 1; let w = 1;
  if (style) { const l = q.like[style] ?? (PEOPLE.has(id) ? 0.5 : style === 'indian' ? (WILD.has(id) ? 0.45 : 0.72) : 0.85); w *= 1 + (l - 1) * clamp(0.35 + 0.75 * sure); if (told && l > 1.7) w *= 1.3; } // the host said so
  const tender = feel?.tender ?? 0.4, want = clamp(0.1 + 0.62 * energy + 0.45 * (vigour - 0.5) - 0.62 * Math.max(0, tender - 0.55) + 0.1); w *= 0.07 + 0.93 * Math.exp(-(((q.fierce - want) / 0.38) ** 2));
  return Math.max(0.02, w);
}
/** Living worlds that travel through the whole room: where a long breakdown belongs. */
export const WILD = new Set(['leviathan', 'nest', 'dragon', 'kraken', 'whale', 'garden', 'moths', 'watchers', 'medusa']);
/** Something the eye can hold on to from one world to the next. */
export const shared = (from, to) => { const a = SENSE[from]?.out, b = SENSE[to]?.in; return a && b ? a.find((x) => b.includes(x)) || null : null; };

/** The way across, by what the two have in common. Numbers are the kinds in engine.js. */
const WAY = { ring: 9, void: 9, eye: 9, beam: 3, lines: 3, silk: 8, liquid: 1, water: 1, smoke: 1, fire: 6, gold: 6, sparks: 5, blocks: 7, metal: 7, glass: 10, figure: 5, crowd: 7 };
export function way(from, to, big, R = Math.random) {
  const m = shared(from, to); if (m) return { type: WAY[m], by: m };
  const a = SENSE[from]?.out || [], b = SENSE[to]?.in || []; if (big) return { type: [10, 9, 7, 2][Math.floor(R() * 4)], by: 'impact' };
  for (const x of ['fire', 'silk', 'glass', 'blocks', 'liquid', 'ring']) if (a.includes(x) && R() < 0.7) return { type: WAY[x], by: x }; for (const x of ['fire', 'silk', 'glass', 'blocks', 'liquid', 'ring', 'smoke', 'beam']) if (b.includes(x)) return { type: WAY[x], by: x };
  return { type: [1, 3, 5][Math.floor(R() * 3)], by: '' };
}
