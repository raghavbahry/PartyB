// Developer probe: prints what the music brain hears in the demo track.
import { Brain, HOP } from '../js/audio/brain.js';
import { renderDemo } from '../js/audio/demo.js';
const bpm = +(process.argv[2] || 132), mic = process.argv[3];
const tr = renderDemo({ sampleRate: 44100, bpm, seed: bpm });
let x = tr.samples;
if (mic) { process.env.NODE_TEST_CONTEXT = ''; const { throughMic } = await import('./mic.mjs'); x = throughMic(x, 44100, mic === 'tiny' ? { hp: 220, noise: 0.05, gain: 0.02 } : {}); }
const b = new Brain(44100); const T = 60 / bpm;
console.log(tr.plan.sections.map(s => `${s.name}@${s.start.toFixed(1)}`).join(' '));
let next = 0, errs = [];
for (let i = 0; i + HOP <= x.length; i += HOP) {
  const t = (i + HOP) / 44100; b.process(x.subarray(i, i + HOP), t);
  for (const e of b.drain()) if (!['beat', 'kick', 'snare', 'hat'].includes(e.type)) console.log('   ', e.time.toFixed(2), e.type, e.state || '', e.from || '', e.strength?.toFixed(2) || '', e.beats?.toFixed(1) || '', e.key ?? '', e.major ?? '');
  if (t > 12) { let e = (b.beatPos % 1) - ((t / T) % 1); if (e > .5) e--; if (e < -.5) e++; errs.push(e * T * 1000); }
  if (t >= next) { next += 2; let e = (b.beatPos % 1) - ((t / T) % 1); if (e > .5) e--; if (e < -.5) e++;
    console.log(t.toFixed(1), 'bpm', b.bpm.toFixed(2), 'c', b.conf.toFixed(2), 'err', (e * T * 1000).toFixed(0) + 'ms', b.state, 'ten', b.tension.toFixed(2), 'kp', b.kickPresence.toFixed(2), 'E', b.energy.toFixed(2), 'k', b.bands.kick.toFixed(2), 'lo', b.bands.low.toFixed(2), 'hi', b.trend.hi.toFixed(2), 'cen', b.trend.cen.toFixed(2)); }
}
errs.sort((a, b) => Math.abs(a) - Math.abs(b));
console.log('mean', (errs.reduce((a, b) => a + b) / errs.length).toFixed(1), 'p95', errs[Math.floor(errs.length * .95)].toFixed(1), 'kicks', tr.kicks.length);
