#!/usr/bin/env python3
"""Bakes the dancers. Not needed to run Umbra: the results are committed in /people.

  python3 -I tools/people/bake.py --parts <ara3d-data/assets> --targets <makehuman/data/targets> --out people [--only asha] [--tex]

Sources: MakeHuman base mesh, targets, skins, hair and shoes, all released as CC0 1.0.
Every character is built from the adult targets only.
"""
import argparse, gzip, json, math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from body import Base, faces_of, fit, neighbours, read_pack, smooth_step, tris, vnormals
from people import PEOPLE

SIDE = ['clavicle', 'shoulder01', 'upperarm01', 'upperarm02', 'lowerarm01', 'lowerarm02', 'wrist',
        'metacarpal1', 'metacarpal2', 'metacarpal3', 'metacarpal4',
        *[f'finger{f}-{k}' for f in range(1, 6) for k in range(1, 4)],
        'upperleg01', 'upperleg02', 'lowerleg01', 'lowerleg02', 'foot', 'toe1-1']
KEEP = ['root', 'spine05', 'spine04', 'spine03', 'spine02', 'spine01', 'neck01', 'neck02', 'neck03', 'head', 'eye.L', 'eye.R'] + [f'{n}.{s}' for s in 'LR' for n in SIDE]
CHAINS, NODES = 7, 4  # hair that hangs free: strands around the back of the head, joints down each


def q(a, lo, hi, t):
    return np.clip(np.round(a), lo, hi).astype(t)


class Bin:
    def __init__(self):
        self.b, self.h = bytearray(), {}

    def add(self, name, arr, comps):
        while len(self.b) % 4:
            self.b.append(0)
        self.h[name] = [len(self.b), int(arr.size // comps), comps, arr.dtype.str[1:]]
        self.b += arr.tobytes()

    def save(self, path, extra):
        h = json.dumps({**extra, 'arrays': self.h}, separators=(',', ':')).encode()
        while (len(h) + 4) % 4:
            h += b' '
        raw = len(h).to_bytes(4, 'little') + h + bytes(self.b)
        with open(path, 'wb') as f:
            f.write(gzip.compress(raw, 9, mtime=0))
        return os.path.getsize(path)


def bone_map(base):
    par = {b['name']: b['parent'] for b in base.bones}
    out = []
    for b in base.bones:
        n = b['name']
        while n not in KEEP:
            if n.startswith('toe'):
                n = 'toe1-1.' + n[-1]
                break
            n = par[n]
        out.append(KEEP.index(n))
    return np.array(out)


def dense_weights(base, bm):
    W = np.zeros((len(base.pos), len(KEEP)), np.float64)
    owner = np.repeat(np.arange(len(base.pos)), np.diff(base.wo.astype(np.int64)))
    np.add.at(W, (owner, bm[base.wb]), base.wv)
    return W


def top4(W):
    i = np.argsort(-W, 1)[:, :4]
    w = np.take_along_axis(W, i, 1)
    w /= np.maximum(w.sum(1, keepdims=True), 1e-9)
    k = np.floor(w * 255 + .5)
    k[:, 0] += 255 - k.sum(1)
    i[k == 0] = 0
    return i.astype(np.uint8), k.astype(np.uint8)


def split(t, u):
    """One vertex per (position, uv) pair."""
    key = t.astype(np.int64) * 1_000_000 + u
    uk, inv = np.unique(key, return_inverse=True)
    return (uk // 1_000_000).astype(np.int64), (uk % 1_000_000).astype(np.int64), inv.reshape(-1, 3)


def cache_order(idx):
    """Greedy strip-like ordering is overkill here; sort by lowest vertex keeps fetches local."""
    return idx[np.argsort(idx.min(1), kind='stable')]


def occlusion(p, n, tri, rays=96, reach=.9):
    import trimesh
    m = trimesh.Trimesh(p, tri, process=False)
    from trimesh.ray.ray_pyembree import RayMeshIntersector
    r = RayMeshIntersector(m)
    k = np.arange(rays) + .5
    z = np.sqrt(1 - k / rays); ph = k * math.pi * (1 + 5 ** .5); s = np.sqrt(k / rays)
    d = np.stack([np.cos(ph) * s, np.sin(ph) * s, z], 1)
    a = np.where(np.abs(n[:, :1]) > .9, [[0, 1, 0]], [[1, 0, 0]])
    t = np.cross(n, a); t /= np.linalg.norm(t, axis=1, keepdims=True); b = np.cross(n, t)
    occ = np.zeros(len(p))
    for v in d:
        dirs = t * v[0] + b * v[1] + n * v[2]
        loc = r.intersects_first(p + n * 2e-3, dirs)
        occ += loc >= 0
    return 1 - occ / rays


def cloth_shell(p, n, edges, deg, free, rounds=60):
    """What a fitted fabric does: it bridges hollows instead of following them, and never sinks in."""
    c = p.copy()
    for _ in range(rounds):
        s = smooth_step(c, edges, deg)
        c = np.where(free[:, None], c + (s - c) * .55, c)
        d = np.einsum('ij,ij->i', c - p, n)
        c += n * np.maximum(-d, 0)[:, None]
    return c


def chain_weights(v, J, meta):
    """Loose hair below the ears belongs to swinging chains, the rest to the head."""
    H = J['head']
    top = J['eye.L'][1] - .01
    ang = np.arctan2(v[:, 0], -(v[:, 2] - H[2] + .02))          # 0 = straight back
    lo = np.quantile(v[:, 1], .01)
    span = max(top - lo, .05)
    A = np.radians(meta.get('fan', 118))
    a = np.clip((ang + A) / (2 * A), 0, 1) * (CHAINS - 1)
    d = np.clip((top - v[:, 1]) / span, 0, 1) * NODES            # 0..NODES
    a0 = np.minimum(np.floor(a).astype(int), CHAINS - 2); fa = a - a0
    W = np.zeros((len(v), CHAINS * NODES)); free = np.clip(d, 0, 1)
    k = np.clip(d - .5, 0, NODES - 1.0001); k0 = np.floor(k).astype(int); fk = k - k0
    r = np.arange(len(v))
    for da, wa in ((0, 1 - fa), (1, fa)):
        for dk, wk in ((0, 1 - fk), (1, fk)):
            np.add.at(W, (r, (a0 + da) * NODES + np.minimum(k0 + dk, NODES - 1)), wa * wk * free)
    rest = []
    for c in range(CHAINS):
        g = c / (CHAINS - 1) * 2 * A - A
        for j in range(NODES + 1):
            y = top - span * j / NODES
            near = np.exp(-((ang - g) / .35) ** 2 - ((v[:, 1] - y) / (span * .16)) ** 2) + 1e-9
            rest.append((v * near[:, None]).sum(0) / near.sum())
    return W, 1 - free, np.array(rest)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--parts', required=True); ap.add_argument('--targets', required=True); ap.add_argument('--out', required=True)
    ap.add_argument('--only'); ap.add_argument('--fast', action='store_true')
    o = ap.parse_args()
    base = Base(o.parts, o.targets); bm = bone_map(base); W = dense_weights(base, bm)
    par = {b['name']: b['parent'] for b in base.bones}; heads = {b['name']: b['head'] for b in base.bones}; tails = {b['name']: b['tail'] for b in base.bones}

    def kept_parent(n):
        p = par[n]
        while p is not None and p not in KEEP:
            p = par[p]
        return KEEP.index(p) if p else -1
    T, U = tris(base.quads, base.quad_uv)
    # the inside of the mouth is never seen
    vi, ui, idx = split(T, U)
    os.makedirs(o.out, exist_ok=True)
    shared = Bin(); bi, bw = top4(W[vi])
    uv = base.uv[ui]
    shared.add('uv', q(uv * 65535, 0, 65535, np.uint16), 2); shared.add('bones', bi, 4); shared.add('weights', bw, 4)
    shared.add('index', cache_order(idx).astype(np.uint16), 3)
    parent = [kept_parent(n) for n in KEEP]
    size = shared.save(f'{o.out}/rig.bin.gz', {'bones': KEEP, 'parent': parent, 'chains': CHAINS, 'nodes': NODES})
    print('rig', len(vi), 'verts', len(idx), 'tris', size)
    used = np.unique(T); E = neighbours(len(base.pos), T)
    # welded edges only, over the body
    deg = np.zeros(len(base.pos)); np.add.at(deg, E.ravel(), 1)

    for who, spec in PEOPLE.items():
        if o.only and who not in o.only.split(','):
            continue
        p = base.shape(spec['shape'])
        floor = p[used][:, 1].min()
        M = lambda a: (a - [0, floor, 0]) * .1                     # decimetres to metres, feet on the floor
        P = M(p); N = vnormals(P, T)
        # what a costume covers is made smooth in the body itself, so it can never show through one
        jy = lambda n: M(p[base.meta['joints'][heads[n]]].mean(0)); hidden = np.zeros(len(P))
        for side in 'LR':
            tip = M(p[base.meta['joints'][f'breast.{side}____tail']].mean(0)); r = np.linalg.norm(P - tip, axis=1); hidden = np.maximum(hidden, np.clip((.062 - r) / .028, 0, 1))
        cy = jy('upperleg01.L')[1]; hidden = np.maximum(hidden, np.clip((cy + .01 - P[:, 1]) / .03, 0, 1) * np.clip((P[:, 1] - cy + .13) / .04, 0, 1) * np.clip((.045 - np.abs(P[:, 0])) / .02, 0, 1))
        for _ in range(140):
            P[used] += ((smooth_step(P, E, deg) - P) * (hidden * .9)[:, None])[used]
        N = vnormals(P, T)
        expr = {}
        for name, mix in spec['faces'].items():
            expr[name] = base.shape({**spec['shape'], **mix}) - p
        J = {n: M(p[base.meta['joints'][heads[n]]].mean(0)) for n in KEEP}
        Jt = {n: M(p[base.meta['joints'][tails[n]]].mean(0)) for n in KEEP}
        # ---- zones a garment can be cut along
        L = {k: J[k + '.L'] for k in ('upperarm01', 'lowerarm01', 'wrist', 'upperleg01', 'lowerleg01', 'foot')}
        crotch = L['upperleg01'][1] - .045; neck = J['neck01'][1]
        tor = (P[:, 1] - crotch) / (neck - crotch)
        s = P * [1, 1, 1]; s[:, 0] = np.abs(s[:, 0])
        def along(a, b):
            d = b - a; return ((s - a) @ d) / (d @ d)
        e1, e2 = along(L['upperarm01'], L['lowerarm01']), along(L['lowerarm01'], L['wrist'])
        arm = np.where(e1 < 1, e1 * .5, .5 + np.maximum(e2, 0) * .5)
        ia = [i for i, n in enumerate(KEEP) if any(n.startswith(x) for x in ('upperarm', 'lowerarm', 'wrist', 'metacarpal', 'finger'))]
        aw = np.clip(W[:, ia].sum(1) * 1.6, 0, 1); arm = -.25 * (1 - aw) + arm * aw
        for _ in range(5):
            arm[used] = (arm * .4 + .6 * smooth_step(arm[:, None], E, deg)[:, 0])[used]
        hy, ky, fy = L['upperleg01'][1], L['lowerleg01'][1], L['foot'][1]
        leg = np.where(P[:, 1] > ky, (hy - P[:, 1]) / (hy - ky) * .5, .5 + (ky - P[:, 1]) / (ky - fy) * .5)
        leg = np.where(aw > .4, -.5, leg)
        # ---- occlusion, on the relaxed figure
        ao = np.ones(len(P))
        if not o.fast:
            ao[used] = occlusion(P, N, T)[used]
            for _ in range(2):
                ao = ao * .5 + .5 * smooth_step(ao[:, None], E, deg)[:, 0]
        # ---- how fabric would lie over the body
        head_w = W[:, KEEP.index('head')] + W[:, KEEP.index('neck03')]
        hand = W[:, [i for i, n in enumerate(KEEP) if 'finger' in n or 'metacarpal' in n]].sum(1); foot = W[:, [i for i, n in enumerate(KEEP) if 'foot' in n or 'toe' in n]].sum(1)
        free = (head_w < .3) & (hand < .3)
        C = cloth_shell(P, N, E, deg, free); lift = np.linalg.norm(C - P, axis=1); most = .012 + .02 * np.exp(-((tor - .72) / .1) ** 2) * (s[:, 0] < .09) * (P[:, 2] > 0)
        # a shoe spans the toes: carry them out to the outline of the whole forefoot
        for sg in (1, -1):
            tv = np.array([i for i in used if P[i, 0] * sg > 0 and foot[i] > .5 and P[i, 2] > J['toe1-1.L'][2] - .035]); import trimesh; hull = trimesh.convex.convex_hull(P[tv]); d = N[tv] * [1, .6, 1] + [0, 0, .15]; d /= np.linalg.norm(d, axis=1, keepdims=True)
            loc, ri, _ = hull.ray.intersects_location(P[tv] - d * 1e-4, d, multiple_hits=False); far = np.linalg.norm(loc - P[tv[ri]], axis=1); ok = far < .035; C[tv[ri[ok]]] = loc[ok]; most[tv] = .035; lift[tv] = np.linalg.norm(C[tv] - P[tv], axis=1)
        C = P + (C - P) * np.minimum(1, most / np.maximum(lift, 1e-6))[:, None]; C[used] = smooth_step(C, E, deg)[used] * .5 + C[used] * .5; CN = vnormals(C, T)
        b = Bin(); S = 26000.                                       # units per metre
        b.add('pos', q(np.c_[P[vi] * S - [0, 32000, 0], tor[vi] * 12000], -32768, 32767, np.int16), 4)
        b.add('nrm', q(np.c_[N[vi], ao[vi] * 2 - 1] * 127, -127, 127, np.int8), 4)
        b.add('cloth', q(np.c_[(C - P)[vi] * S * 4, arm[vi] * 12000], -32768, 32767, np.int16), 4)
        b.add('cnrm', q(np.c_[CN[vi], np.zeros(len(vi))] * 127, -127, 127, np.int8), 4)
        b.add('leg', q(np.c_[leg[vi], leg[vi] * 0] * 12000, -32768, 32767, np.int16), 2)
        fs = 127 / .02                                              # expressions move skin by up to 2 cm
        for k in ('smile', 'blink'):
            b.add(k, q(np.c_[expr[k][vi] * .1 * fs, np.zeros(len(vi))], -127, 127, np.int8), 4)
        parts = {}
        for slot, item in spec['parts'].items():
            meta, a = read_pack(f'{o.parts}/proxies/{item}.pack')
            v, refs, w = fit(meta, a, p); v = M(v)
            t, u = faces_of(a); pv, pu, pi = split(t, u); n = vnormals(v, t)
            WP = np.einsum('ij,ijk->ik', w, W[refs]); WP = np.maximum(WP, 0)
            ex = {k: np.einsum('ij,ijk->ik', w, d[refs]) * .1 for k, d in expr.items()}
            info = {}
            if slot.startswith('hair'):
                H = np.zeros((len(v), len(KEEP) + CHAINS * NODES)); hs = spec.get('hair', {}).get(slot, {})
                if hs.get('swing'):
                    cw, rigid, rest = chain_weights(v, J, hs)
                    H[:, KEEP.index('head')] = rigid; H[:, len(KEEP):] = cw; info['chain'] = [[round(float(x), 4) for x in r] for r in rest]
                else:
                    H[:, KEEP.index('head')] = 1
                WP = H
                hao = np.ones(len(v))
                if not o.fast:
                    hao = occlusion(v, n, t, 48)
                hao = np.clip(.35 + .65 * np.clip((np.linalg.norm(v - J['head'] - [0, .09, 0], axis=1) - .06) / .06, 0, 1), 0, 1) * (.5 + .5 * hao)
            elif slot in ('eyes',):
                WP = np.zeros_like(WP); WP[np.arange(len(v)), np.where(v[:, 0] > 0, KEEP.index('eye.L'), KEEP.index('eye.R'))] = 1; hao = np.ones(len(v))
            elif slot in ('lashes', 'brows'):
                hao = np.ones(len(v))
            else:
                hao = np.ones(len(v))
            ib, wb = top4(WP[pv])
            b.add(slot + '.pos', q(np.c_[v[pv] * S - [0, 32000, 0], np.zeros(len(pv))], -32768, 32767, np.int16), 4)
            b.add(slot + '.nrm', q(np.c_[n[pv], hao[pv] * 2 - 1] * 127, -127, 127, np.int8), 4)
            b.add(slot + '.uv', q(a['uvs'].reshape(-1, 2)[pu] * 32767, -32768, 32767, np.int16), 2)
            b.add(slot + '.bones', ib, 4); b.add(slot + '.weights', wb, 4)
            for k in ('smile', 'blink'):
                b.add(f'{slot}.{k}', q(np.c_[ex[k][pv] * fs, np.zeros(len(pv))], -127, 127, np.int8), 4)
            b.add(slot + '.index', pi.astype(np.uint16), 3)
            hide = a.get('deleteVerts')
            if slot.startswith('fit') and hide is not None and len(hide):  # skin under a tailored outfit is dropped so it can never poke through
                gone = np.zeros(len(P), bool); gone[hide[hide < len(P)].astype(np.int64)] = True
                left = idx[~gone[vi][idx].any(1)]; b.add(slot + '.skin', cache_order(left).astype(np.uint16), 3)
                shod = idx[~(gone | (P[:, 1] < J['foot.L'][1] + .02))[vi][idx].any(1)]; b.add(slot + '.shod', cache_order(shod).astype(np.uint16), 3)   # and with shoes on, no feet either
            info.update(item=item, tris=int(len(pi))); parts[slot] = info
        meta = {'name': who, 'joints': [[round(float(x), 5) for x in J[n]] for n in KEEP], 'tails': [[round(float(x), 5) for x in Jt[n]] for n in KEEP],
                'height': round(float(P[used][:, 1].max()), 4), 'crotch': round(float(crotch), 4), 'neck': round(float(neck), 4), 'parts': parts, 'scale': S, 'male': bool(spec.get('male'))}
        size = b.save(f'{o.out}/{who}.bin.gz', meta)
        print(who, 'height %.2f m' % meta['height'], 'file', size, {k: v['tris'] for k, v in parts.items()}, 'cloth lifts up to %.1f mm' % (np.linalg.norm(C - P, axis=1)[used].max() * 1000))


if __name__ == '__main__':
    main()
