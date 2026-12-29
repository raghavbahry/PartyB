// Characters arrive as small gzipped files: a JSON header, then typed arrays.

const ROOT = new URL('../../people/', import.meta.url).href;
const TYPES = { i1: Int8Array, u1: Uint8Array, i2: Int16Array, u2: Uint16Array, i4: Int32Array, u4: Uint32Array, f4: Float32Array };
const kept = new Map();

async function gunzip(res) {
  const buf = await res.arrayBuffer(), b = new Uint8Array(buf);
  if (b[0] !== 0x1f || b[1] !== 0x8b) return buf; // a server already unpacked it
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

export function parsePack(buf) {
  const n = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), at = 4 + n;
  head.views = {};
  for (const [k, [off, count, comps, type]] of Object.entries(head.arrays || {})) head.views[k] = new TYPES[type](buf, at + off, count * comps);
  head.buffer = buf; head.at = at;
  return head;
}

/** Fetch once, keep for the night. Failures are forgotten so the next ask tries again. */
function keep(key, make) {
  let e = kept.get(key);
  if (!e) {
    e = { value: null, failed: 0 };
    e.promise = make().then((v) => (e.value = v), (err) => { e.failed = performance.now(); e.error = err; console.warn(`people: ${key} did not load`, err); setTimeout(() => kept.delete(key), 8000); return null; });
    kept.set(key, e);
  }
  return e;
}

export const pack = (name) => keep(name, async () => { const r = await fetch(`${ROOT}${name}.bin.gz`); if (!r.ok) throw new Error(`${r.status}`); return parsePack(await gunzip(r)); });
export const image = (name) => keep(name, async () => { const r = await fetch(`${ROOT}${name}`); if (!r.ok) throw new Error(`${r.status}`); return createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); });

/** Everything a cast needs, as {name: value}; null until all of it has arrived. */
export function gather(packs, images) {
  const out = {}; let all = true;
  for (const p of packs) { const v = pack(p).value; if (v) out[p] = v; else all = false; }
  for (const i of images) { const v = image(i).value; if (v) out[i] = v; else all = false; }
  return all ? out : null;
}
