import { hunt } from './bodies.js';
import { leviathan, nest } from './wild.js';
import { dragon, kraken, whale } from './deep.js';
import { garden, moths, watchers } from './lands.js';
import { medusa } from './creatures.js';
import { cathedral, kinetic, tunnel } from './architecture.js';
import { ferro, fractal, singularity, storm } from './matter.js';
import { hyperbolic, lasers, optic, ridges, signal } from './lines.js';
import { ricochet } from './ricochet.js';
import { aerial, afterhours, bhangra, cabaret, chrome, colossus, crew, duende, filmi, fuego, garba, halo, heels, kathak, masque, oasis, plumes, revue, silk, strut, tango, temple, twins, velvet, visage } from './people.js';
import { collapse, coral, fluid, swarm } from './sims.js';

/** Every world in the show, in the order the remote lists them. */
export const SCENES = [
  temple, kathak, garba, bhangra, filmi,
  tango, velvet, oasis, strut, duende, silk, afterhours, crew,
  chrome, twins, halo, aerial, plumes, revue, cabaret, heels, fuego, masque,
  leviathan, nest, dragon, kraken, whale, garden, moths, watchers,
  colossus, visage, hunt, medusa,
  ricochet, collapse, kinetic, cathedral, tunnel,
  swarm, fluid, ferro, coral, storm, singularity, fractal,
  lasers, optic, signal, ridges, hyperbolic,
];
export const GROUPS = [
  { name: 'Indian', ids: ['temple', 'kathak', 'garba', 'bhangra', 'filmi'] },
  { name: 'Slow burn', ids: ['tango', 'velvet', 'oasis', 'strut', 'duende', 'silk', 'afterhours'] },
  { name: 'Late show', ids: ['chrome', 'twins', 'halo', 'aerial', 'plumes', 'revue', 'cabaret', 'heels', 'fuego', 'masque'] },
  { name: 'Creatures', ids: ['leviathan', 'nest', 'dragon', 'kraken', 'whale', 'garden', 'moths', 'watchers', 'medusa', 'hunt'] },
  { name: 'Figures', ids: ['crew', 'colossus', 'visage'] },
  { name: 'Architecture', ids: ['ricochet', 'collapse', 'kinetic', 'cathedral', 'tunnel'] },
  { name: 'Matter', ids: ['swarm', 'fluid', 'ferro', 'coral', 'storm', 'singularity', 'fractal'] },
  { name: 'Light', ids: ['lasers', 'optic', 'signal', 'ridges', 'hyperbolic'] },
];
export const byId = Object.fromEntries(SCENES.map((s) => [s.id, s]));

/** Genes worth putting under a finger, by scene. The rest stay with the director. */
export const KNOBS = {
  ...Object.fromEntries(['temple', 'kathak', 'garba', 'bhangra', 'filmi', 'tango', 'velvet', 'oasis', 'strut', 'duende', 'silk', 'afterhours', 'crew', 'heels', 'fuego', 'masque'].map((k) => [k, [[9, 'Lamp angle'], [6, 'Together or in canon']]])),
  colossus: [[9, 'Lamp angle']],
  visage: [[3, 'Turn'], [9, 'Lamp angle']],
  hunt: [[2, 'Animal'], [0, 'Material'], [1, 'Backdrop'], [3, 'Pack size']],
  leviathan: [[1, 'Pattern'], [2, 'Girth'], [3, 'Length'], [0, 'Crest']],
  nest: [[1, 'Patterns'], [3, 'How many'], [2, 'Girth']],
  medusa: [[1, 'How many'], [2, 'Tint']],
  ricochet: [[0, 'Material'], [1, 'Balls or cubes'], [2, 'How many'], [6, 'Tiles']],
  collapse: [[0, 'Material'], [1, 'Shard size']],
  kinetic: [[1, 'Motion'], [2, 'Material'], [0, 'Block size'], [4, 'Lamp height']],
  cathedral: [[2, 'Gothic or brutal'], [3, 'Arch'], [4, 'Twist']],
  tunnel: [[0, 'Shape'], [3, 'Curves'], [4, 'Twist']],
  swarm: [[0, 'Form'], [2, 'Animal'], [4, 'Turbulence']],
  fluid: [[0, 'Material'], [3, 'Rise or sink'], [4, 'Swirl']],
  ferro: [[0, 'Blobs or spikes'], [4, 'Spike count'], [2, 'Spread'], [6, 'Oil film']],
  coral: [[1, 'Species'], [0, 'Material']],
  storm: [[0, 'Eye or bank'], [1, 'Cloud scale']],
  singularity: [[1, 'Tilt'], [2, 'Roll'], [3, 'Mass']],
  fractal: [[0, 'Relic or gasket'], [2, 'Scale'], [6, 'Fold'], [10, 'Tint']],
  lasers: [[0, 'Rig'], [7, 'Step rate'], [5, 'Haze sheet'], [4, 'Colour spread']],
  optic: [[0, 'Pattern'], [2, 'Density'], [1, 'Bulges'], [4, 'Colour']],
  signal: [[0, 'Flat or vortex'], [1, 'Density'], [2, 'Line width'], [3, 'Bus lines']],
  ridges: [[0, 'Land or sun'], [2, 'Spread']],
  hyperbolic: [[2, 'Sides'], [3, 'Meeting'], [1, 'Disc or band'], [4, 'Leading']],
};
