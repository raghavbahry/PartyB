// Writes the synthetic track to a WAV file, optionally as heard through a room mic.
//   node tools/make-wav.mjs out.wav [bpm] [mic]
import { writeFileSync } from 'node:fs';
import { renderDemo } from '../js/audio/demo.js';
import { throughMic } from './mic.mjs';
const [, , out, bpm = '130', mic] = process.argv;
const r = renderDemo({ sampleRate: 48000, bpm: +bpm, seed: 4 });
const x = mic ? throughMic(r.samples, 48000, { gain: 0.25, noise: 0.004 }) : r.samples;
const b = Buffer.alloc(44 + x.length * 2);
b.write('RIFF', 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
b.writeUInt32LE(48000, 24); b.writeUInt32LE(96000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(x.length * 2, 40);
for (let i = 0; i < x.length; i++) b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(x[i] * 32767))), 44 + i * 2);
writeFileSync(out, b);
