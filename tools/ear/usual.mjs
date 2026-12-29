// Works out how strongly each kind of sound is reported for music in general, from the
// readings of many songs, and writes js/audio/usual.js.  node tools/ear/usual.mjs labels.json readings.json ...
import { readFileSync, writeFileSync } from 'node:fs';
const [lab, ...files] = process.argv.slice(2), labels = JSON.parse(readFileSync(lab)), rows = [];
for (const f of files) { const r = JSON.parse(readFileSync(f)); if (r.length) rows.push(labels.map((_, j) => r.reduce((s, x) => s + x[j], 0) / r.length)); }
const out = {}; labels.forEach((n, j) => { const v = rows.map((r) => r[j]).sort((a, b) => a - b), q = (p) => v[Math.floor(p * (v.length - 1))], mid = q(0.5), sd = Math.max(0.45, (q(0.84) - q(0.16)) / 2); out[n] = [+mid.toFixed(2), +sd.toFixed(2)]; });
writeFileSync(new URL('../../js/audio/usual.js', import.meta.url), `// Written by tools/ear/usual.mjs from ${rows.length} readings of ${files.length} songs: the middle and the spread of each sound, in log-odds.\nexport const USUAL = ${JSON.stringify(out)};\n`); console.log(rows.length, 'songs');
