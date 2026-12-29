// npm i wabt somewhere on NODE_PATH, then: node tools/nets/build-dense.mjs > the base64 that goes into js/audio/nets.js
import { createRequire } from 'node:module'; import { readFileSync } from 'node:fs';
const wabt = await createRequire(process.cwd() + '/')('wabt')();
const m = wabt.parseWat('dense.wat', readFileSync(new URL('./dense.wat', import.meta.url), 'utf8'), { simd: true });
process.stdout.write(Buffer.from(m.toBinary({}).buffer).toString('base64') + '\n');
