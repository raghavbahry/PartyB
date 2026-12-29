"""Reads the MakeHuman base mesh, its shape targets and its fitted parts (all CC0)."""
import glob, gzip, json, os, struct
import numpy as np

TYPES = {'Uint32Array': 'u4', 'Uint16Array': 'u2', 'Uint8Array': 'u1', 'Float32Array': 'f4', 'Int16Array': 'i2', 'Int32Array': 'i4'}


def read_pack(path):
    d = gzip.decompress(open(path, 'rb').read())
    assert d[:4] == b'MHP1', path
    n = struct.unpack_from('<I', d, 4)[0]
    h = json.loads(d[8:8 + n])
    out = {}
    for a in h['arrays']:
        out[a['name']] = np.frombuffer(d, dtype='<' + TYPES[a['type']], count=a['length'], offset=8 + n + a['offset']).copy()
    return h['meta'], out


class Base:
    """The naked topology. Everything that leaves this module is fitted, coloured and dressed later."""

    def __init__(self, pack_dir, target_dir):
        self.dir, self.tdir = pack_dir, target_dir
        self.meta, a = read_pack(f'{pack_dir}/base.pack')
        self.pos = a['positions'].reshape(-1, 3).astype(np.float64)
        self.quads = a['faceVerts'].reshape(-1, 4).astype(np.int64)
        self.quad_uv = a['faceUVs'].reshape(-1, 4).astype(np.int64)
        self.uv = a['uvs'].reshape(-1, 2).astype(np.float64)
        self.regions = a['regions']
        self.wo, self.wb, self.wv = a['wOff'], a['wBone'], a['wVal']
        self.bones = self.meta['bones']
        self.cache = {}

    def target(self, name):
        if name not in self.cache:
            d = np.zeros_like(self.pos)
            for line in open(f'{self.tdir}/{name}.target', encoding='utf8'):
                p = line.split()
                if len(p) == 4 and p[0][0] != '#':
                    d[int(p[0])] = [float(v) for v in p[1:]]
            self.cache[name] = d
        return self.cache[name]

    def shape(self, mix):
        p = self.pos.copy()
        for k, w in mix.items():
            if w:
                p += self.target(k) * w
        return p


def fit(meta, arrays, base_pos):
    """Places a fitted part (hair, eyes, shoes) on a body: three reference points plus an offset."""
    refs = arrays['refs'].reshape(-1, 3).astype(np.int64)
    w = arrays['weights'].reshape(-1, 3).astype(np.float64)
    off = arrays['offsets'].reshape(-1, 3).astype(np.float64)
    s = np.ones(3)
    sc = meta.get('scale')
    if sc:
        for k in range(3):
            if sc[k]:
                a, b, den = sc[k]
                s[k] = abs(base_pos[a][k] - base_pos[b][k]) / den
    return np.einsum('ij,ijk->ik', w, base_pos[refs]) + off * s, refs, w


def faces_of(arrays):
    """Quads and triangles to triangles, vertex and uv indices side by side."""
    fv, fu = arrays['faceVerts'].astype(np.int64), arrays['faceUVs'].astype(np.int64)
    size = arrays['faceSizes'].astype(np.int64)
    if len(fv) == len(size) * 4:
        return tris(fv.reshape(-1, 4), fu.reshape(-1, 4))
    at = np.concatenate([[0], np.cumsum(size)[:-1]])            # packed: threes and fours in one run
    k = at[:, None] + np.minimum(np.arange(4), size[:, None] - 1)
    k[size == 3, 3] = at[size == 3]
    return tris(fv[k], fu[k])


def tris(fv, fu):
    q = fv[:, 3] != fv[:, 0]
    a = np.concatenate([fv[:, [0, 1, 2]], fv[q][:, [0, 2, 3]]])
    b = np.concatenate([fu[:, [0, 1, 2]], fu[q][:, [0, 2, 3]]])
    ok = (a[:, 0] != a[:, 1]) & (a[:, 1] != a[:, 2]) & (a[:, 0] != a[:, 2])
    return a[ok], b[ok]


def vnormals(p, t):
    n = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]])
    out = np.zeros_like(p)
    for k in range(3):
        np.add.at(out, t[:, k], n)
    return out / np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-12)


def neighbours(n, t):
    e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]])
    e = np.unique(np.sort(e, 1), axis=0)
    return e


def smooth_step(p, e, deg):
    s = np.zeros_like(p)
    np.add.at(s, e[:, 0], p[e[:, 1]])
    np.add.at(s, e[:, 1], p[e[:, 0]])
    return s / np.maximum(deg, 1)[:, None]
