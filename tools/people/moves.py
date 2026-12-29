#!/usr/bin/env python3
"""Moves motion capture onto our skeleton and finds the beat inside every take.

  python3 -I tools/people/moves.py --mocap <cmu bvh data> --body people/asha.bin.gz --out people

Source: CMU Graphics Lab Motion Capture Database, mocap.cs.cmu.edu, free for research and
commercial use. Created with funding from NSF EIA-0196217. BVH conversion by Bruce Hahne.
"""
import argparse, gzip, json, os, struct
import numpy as np

FPS = 30
CTRL = ['hips', 'waist', 'spine', 'chest', 'neck', 'nape', 'head', 'clavL', 'armL', 'foreL', 'handL', 'clavR', 'armR', 'foreR', 'handR', 'legL', 'shinL', 'footL', 'toeL', 'legR', 'shinR', 'footR', 'toeR']
SRC = ['Hips', 'LowerBack', 'Spine', 'Spine1', 'Neck', 'Neck1', 'Head', 'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase', 'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase']
PARENT = [-1, 0, 1, 2, 3, 4, 5, 3, 7, 8, 9, 3, 11, 12, 13, 0, 15, 16, 17, 0, 19, 20, 21]

# take, seconds to keep (None = find the ends), how much of the travel to keep, options
TAKES = {
    **{f'bharat{k}': (f'094/94_{k:02d}', None, .3, {}) for k in range(1, 17)},
    'whirl': ('055/55_01', None, .3, {}), 'lambada': ('055/55_02', None, .5, {}),
    **{f'salsaM{k}': (f'060/60_{k:02d}', None, .35, {'pair': f'salsaF{k}'}) for k in (1, 3, 5, 8, 11, 12, 13)},
    **{f'salsaF{k}': (f'061/61_{k:02d}', None, .35, {'pair': f'salsaM{k}'}) for k in (1, 3, 5, 8, 11, 12, 13)},
    **{f'modern{k}': (f'005/05_{k:02d}', None, .25, {}) for k in (2, 3, 4, 7, 8, 11, 12, 18)},
    **{f'adagio{k}': (f'049/49_{k:02d}', None, .3, {}) for k in (9, 10, 12, 14, 22)},
    'mug': ('137/137_35', None, .1, {'face': 1}), 'wait': ('137/137_37', None, .2, {}), 'strut': ('137/137_38', None, .0, {'face': 1}),
    'catwalk': ('142/142_18', None, .0, {'face': 1}), 'catwalk2': ('091/91_30', None, .0, {'face': 1}),
    'charleston': ('093/93_08', None, .4, {}), 'club1': ('113/113_04', None, .25, {}), 'club2': ('111/111_05', None, .25, {}),
}


def load(path):
    t = open(path, encoding='latin1').read().split('MOTION'); tok = t[0].split(); J, st, i = [], [], 0
    while i < len(tok):
        w = tok[i]
        if w in ('ROOT', 'JOINT'): J.append(dict(name=tok[i + 1], parent=st[-1] if st else -1, off=None, ch=[])); i += 2
        elif w == 'End': J.append(dict(name=J[st[-1]]['name'] + '_end', parent=st[-1], off=None, ch=[])); i += 2
        elif w == '{': st.append(len(J) - 1); i += 1
        elif w == '}': st.pop(); i += 1
        elif w == 'OFFSET': J[st[-1]]['off'] = np.array(list(map(float, tok[i + 1:i + 4]))); i += 4
        elif w == 'CHANNELS': n = int(tok[i + 1]); J[st[-1]]['ch'] = tok[i + 2:i + 2 + n]; i += 2 + n
        else: i += 1
    m = t[1].split('\n'); k = [i for i, l in enumerate(m) if 'Frame Time' in l][0]; dt = float(m[k].split(':')[1])
    D = np.array(' '.join(m[k + 1:]).split(), dtype=np.float64)
    return J, D.reshape(-1, sum(len(j['ch']) for j in J)), dt


def rot(ax, a):
    c, s = np.cos(a), np.sin(a); o, z = np.ones_like(a), np.zeros_like(a)
    return np.stack({'X': [o, z, z, z, c, -s, z, s, c], 'Y': [c, z, s, z, o, z, -s, z, c], 'Z': [c, -s, z, s, c, z, z, z, o]}[ax], -1).reshape(a.shape + (3, 3))


def fk(J, D):
    n = len(D); P, R, c = np.zeros((n, len(J), 3)), np.zeros((n, len(J), 3, 3)), 0
    for i, j in enumerate(J):
        r, t = np.tile(np.eye(3), (n, 1, 1)), np.tile(j['off'], (n, 1)).astype(float)
        for ch in j['ch']:
            v = D[:, c]; c += 1
            if 'position' in ch:
                if j['parent'] < 0: t[:, 'XYZ'.index(ch[0])] = v
            else: r = r @ rot(ch[0], np.radians(v))
        if j['parent'] < 0: P[:, i], R[:, i] = t, r
        else: p = j['parent']; P[:, i] = P[:, p] + np.einsum('nij,nj->ni', R[:, p], t); R[:, i] = R[:, p] @ r
    return P, R


def arc(a, b):
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b); v = np.cross(a, b); c = a @ b; K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + K + K @ K / (1 + c)


def quat(R):
    """Matrices to quaternions, continuous in time."""
    m = R.reshape(-1, 9); t = m[:, 0] + m[:, 4] + m[:, 8]
    q = np.stack([np.stack([m[:, 7] - m[:, 5], m[:, 2] - m[:, 6], m[:, 3] - m[:, 1], 1 + t], -1),
                  np.stack([1 + m[:, 0] - m[:, 4] - m[:, 8], m[:, 1] + m[:, 3], m[:, 2] + m[:, 6], m[:, 7] - m[:, 5]], -1),
                  np.stack([m[:, 1] + m[:, 3], 1 - m[:, 0] + m[:, 4] - m[:, 8], m[:, 5] + m[:, 7], m[:, 2] - m[:, 6]], -1),
                  np.stack([m[:, 2] + m[:, 6], m[:, 5] + m[:, 7], 1 - m[:, 0] - m[:, 4] + m[:, 8], m[:, 3] - m[:, 1]], -1)], 1)
    n = np.linalg.norm(q, axis=-1); k = n.argmax(1); q = q[np.arange(len(q)), k] / n[np.arange(len(q)), k][:, None]
    return q.reshape(R.shape[:-2] + (4,))


def lowpass(x, sigma):
    r = int(sigma * 4) + 1; k = np.exp(-.5 * (np.arange(-r, r + 1) / sigma) ** 2); k /= k.sum(); p = np.pad(x, [(r, r)] + [(0, 0)] * (x.ndim - 1), mode='edge')
    return np.apply_along_axis(lambda c: np.convolve(c, k, 'valid'), 0, p)


def track(env, lo=76, hi=170):
    """Beat tracking on movement: pick the tempo, then the best evenly spaced run of accents."""
    e = np.maximum(env - lowpass(env, FPS * .8), 0); e /= e.std() + 1e-9; n = len(e); best, bt = -1, 120
    ac = np.correlate(e, e, 'full')[n - 1:]
    for bpm in np.arange(lo, hi, .5):
        p = 60 * FPS / bpm; f = lambda x: np.interp(x, np.arange(n), ac) if x < n - 2 else 0
        s = (f(p) + .6 * f(2 * p) + .35 * f(4 * p)) * np.exp(-.5 * (np.log2(bpm / 116) / .55) ** 2)
        if s > best: best, bt = s, bpm
    p = 60 * FPS / bt; C, back = e.copy(), np.full(n, -1)
    for t in range(int(p * .6), n):
        a, b = max(0, t - int(p * 1.5)), max(1, t - int(p * .6)); w = np.arange(a, b); s = C[a:b] - 60 * np.log((t - w) / p) ** 2 * .35; k = s.argmax()
        if s[k] > 0: C[t] = e[t] + s[k]; back[t] = a + k
    t = n - 1 - int(p) + C[n - 1 - int(p):].argmax(); out = []
    while t >= 0: out.append(t); t = back[t]
    B = np.array(out[::-1], float)
    if len(B) > 6: B = lowpass(B - np.arange(len(B)) * p, 1.2) + np.arange(len(B)) * p   # people breathe; the grid should too, gently
    return B, bt


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--mocap', required=True); ap.add_argument('--body', required=True); ap.add_argument('--out', required=True); o = ap.parse_args()
    raw = gzip.decompress(open(o.body, 'rb').read()); H = json.loads(raw[4:4 + struct.unpack_from('<I', raw)[0]]); rr = gzip.decompress(open(os.path.join(os.path.dirname(o.body), 'rig.bin.gz'), 'rb').read()); BN = json.loads(rr[4:4 + struct.unpack_from('<I', rr)[0]])['bones']
    j = {n: np.array(H['joints'][i]) for i, n in enumerate(BN)}; tl = {n: np.array(H['tails'][i]) for i, n in enumerate(BN)}
    up = np.array([0, 1., 0])
    def yaw_only(a, b): return arc(a * [1, 0, 1], b * [1, 0, 1])
    leg0 = np.linalg.norm(j['upperleg01.L'] - j['lowerleg01.L']) + np.linalg.norm(j['lowerleg01.L'] - j['foot.L'])
    data, meta, envs = bytearray(), {}, {}
    for name, (take, keep, travel, opt) in TAKES.items():
        J, D, dt = load(f'{o.mocap}/{take}.bvh'); step = 1 / FPS / dt
        P, R = fk(J, D[1:]); ix = {q['name']: i for i, q in enumerate(J)}; n = int((len(P) - 1) / step); f = np.round(np.arange(n) * step).astype(int)
        w = int(step); P = lowpass(P.reshape(len(P), -1), max(step * .35, .6)).reshape(P.shape)[f]; R = R[f]
        off = lambda a, b: next(q['off'] for q in J if q['name'] == b)
        C = {k: np.eye(3) for k in CTRL}
        for s, S in (('L', 'Left'), ('R', 'Right')):
            sg = 1 if s == 'L' else -1
            C['leg' + s] = arc(j[f'lowerleg01.{s}'] - j[f'upperleg01.{s}'], off(0, S + 'Leg')); C['shin' + s] = arc(j[f'foot.{s}'] - j[f'lowerleg01.{s}'], off(0, S + 'Foot'))
            C['foot' + s] = C['toe' + s] = yaw_only(j[f'toe1-1.{s}'] - j[f'foot.{s}'] + 0, np.array([sg * .06, 0, 1.]))
            C['arm' + s] = arc(j[f'lowerarm01.{s}'] - j[f'upperarm01.{s}'], np.array([sg, 0, 0.])); C['fore' + s] = arc(j[f'wrist.{s}'] - j[f'lowerarm01.{s}'], np.array([sg, 0, 0.]))
            h = arc(j[f'finger3-1.{s}'] - j[f'wrist.{s}'], np.array([sg, 0, 0.])); palm = np.cross(j[f'finger2-1.{s}'] - j[f'wrist.{s}'], j[f'finger5-1.{s}'] - j[f'wrist.{s}']) * (-sg); palm = h @ palm; palm[0] = 0; tw = np.arctan2(*(np.array([palm[2], -palm[1]]) / np.linalg.norm(palm)))   # turn until the palm faces the floor, as it does in the capture's T-pose
            C['hand' + s] = rot('X', np.array(tw)) @ h
        W = np.stack([R[:, ix[s]] @ C[c] for c, s in zip(CTRL, SRC)], 1)
        # one capture skeleton leans; the head is damped towards the chest so nobody stares at the ceiling
        hipL, hipR = P[:, ix['LeftUpLeg']], P[:, ix['RightUpLeg']]; src_leg = np.linalg.norm(off(0, 'LeftLeg')) + np.linalg.norm(off(0, 'LeftFoot')); mid = (hipL + hipR) / 2 / src_leg   # in leg lengths
        lowest = np.minimum.reduce([P[:, ix[q]][:, 1] for q in ('LeftToeBase', 'RightToeBase', 'LeftFoot', 'RightFoot', 'LeftToeBase_end', 'RightToeBase_end')]) / src_leg
        mid[:, 1] -= np.quantile(lowest, .03)
        # ---- movement energy, ends, facing
        hands = np.stack([P[:, ix[q]] for q in ('LeftHand', 'RightHand')], 1) / src_leg; feet = np.stack([P[:, ix[q]] for q in ('LeftToeBase', 'RightToeBase', 'LeftFoot', 'RightFoot')], 1) / src_leg
        vel = lambda x: np.gradient(x, 1 / FPS, axis=0); vh, vf = np.linalg.norm(vel(hands), axis=-1), vel(feet); speed = lowpass((vh.mean(1) + np.linalg.norm(vf, axis=-1).mean(1)), FPS * .4)
        live = np.nonzero(speed > np.quantile(speed, .6) * .28)[0]; a, b = (int(live[0] + FPS * .35), int(live[-1] - FPS * .3)) if keep is None else (int(keep[0] * FPS), int(keep[1] * FPS))
        if opt.get('pair'): a, b = int(FPS * 1.1), n - int(FPS * .6)
        fwd = W[:, 0] @ np.array([0, 0, 1.]); yaw = np.unwrap(np.arctan2(fwd[:, 0], fwd[:, 2]))
        if opt.get('face'): yaw0 = lowpass(yaw, FPS * .9)
        elif opt.get('pair'): yaw0 = np.zeros(n)                                       # partners share one frame of reference
        else: yaw0 = np.full(n, np.arctan2(fwd[a:b, 0].mean(), fwd[a:b, 2].mean()))
        Y = rot('Y', -yaw0); W = Y[:, None] @ W
        slow = lowpass(mid[:, [0, 2]], FPS * 1.3); own = mid[:, [0, 2]] - slow; org = slow[a:b].mean(0) if not opt.get('pair') else 0
        if opt.get('pair'):  # keep the pair together: both follow the drift of their shared centre
            Jo, Do, dto = load(f'{o.mocap}/{TAKES[opt["pair"]][0]}.bvh'); Po, _ = fk(Jo, Do[1:]); io = {q['name']: i for i, q in enumerate(Jo)}; n2 = min(n, int((len(Po) - 1) / step)); fo = np.round(np.arange(n2) * step).astype(int)
            so = (np.linalg.norm(next(q['off'] for q in Jo if q['name'] == 'LeftLeg')) + np.linalg.norm(next(q['off'] for q in Jo if q['name'] == 'LeftFoot'))); s0 = (src_leg + so) / 2
            other = (Po[fo][:, io['LeftUpLeg']] + Po[fo][:, io['RightUpLeg']]) / 2; n = n2; W, mid, vh, vf = W[:n], mid[:n], vh[:n], vf[:n]; me = mid[:, [0, 2]] * src_leg; cen = lowpass((me + other[:, [0, 2]]) / 2, FPS * 1.3); own = (me - cen) / s0 + (cen - cen.mean(0)) / s0 * travel; b = min(b, n - int(FPS * .6)); xz = own
        else: xz = own + (slow - org) * travel; xz = np.stack([Y[:, 0, 0] * xz[:, 0] + Y[:, 0, 2] * xz[:, 1], Y[:, 2, 0] * xz[:, 0] + Y[:, 2, 2] * xz[:, 1]], -1)
        root = np.stack([xz[:, 0], mid[:, 1], xz[:, 1]], -1)
        # ---- accents: feet hitting the floor, hands arriving, the body dropping into a bend
        down = np.maximum(-vf[:, :, 1], 0); hit = np.maximum(down[:-2] - down[2:], 0).sum(1); hit = np.pad(hit, (1, 1)); stop = np.pad(np.maximum(vh[:-3] - vh[3:], 0).sum(1), (2, 1)); vy = np.gradient(mid[:, 1], 1 / FPS); land = np.pad(np.maximum(vy[2:] - vy[:-2], 0), (1, 1))
        z = lambda e: e / (e[a:b].std() + 1e-9); env = lowpass(z(hit) * 1. + z(stop) * .45 + z(land) * .5, .9)
        beats, bpm = track(env[a:b]); envs[name] = env[a:b]
        # ---- local turns
        L = W.copy()
        for k, p in enumerate(PARENT):
            if p >= 0: L[:, k] = np.transpose(W[:, p], (0, 2, 1)) @ W[:, k]
        q = quat(L[a:b]); q *= np.where(q[..., 3:] < 0, -1, 1); m = b - a
        ints = np.concatenate([np.round(q[..., :3] * 8000).reshape(m, -1), np.round(root[a:b] * 4000), np.round(np.maximum(lowest[a:b] - np.quantile(lowest, .03), 0) * 4000)[:, None]], 1).astype(np.int64)
        d = np.diff(ints, axis=0, prepend=0); d = np.diff(d, axis=0, prepend=0); u = (d & 0xffff).astype(np.uint16).T            # second differences, channel by channel, low bytes apart from high ones
        blob = (u & 255).astype(np.uint8).tobytes() + (u >> 8).astype(np.uint8).tobytes()
        meta[name] = {'at': len(data), 'n': m, 'beats': [round(float(x), 1) for x in beats], 'bpm': float(bpm), **({'pair': opt['pair']} if opt.get('pair') else {}), 'speed': round(float(speed[a:b].mean()), 2), 'start': a}
        data += blob; print(f"{name:12s} {take:12s} {m / FPS:5.1f}s kept from {a / FPS:4.1f}  {bpm:5.1f} bpm {len(beats):3d} beats  speed {speed[a:b].mean():.2f}")
    # partners must share their timing
    for k, v in meta.items():
        if k.startswith('salsaF'):
            m = meta[v['pair']]; c = min(len(envs[k]), len(envs[v['pair']])); B, bpm = track(envs[k][:c] + envs[v['pair']][:c], 85, 125)
            for w in (v, m): w['beats'], w['bpm'] = [round(float(x), 1) for x in B], float(bpm)
            print(k, bpm, 'bpm together')
    h = json.dumps({'fps': FPS, 'joints': CTRL, 'parent': PARENT, 'clips': meta}, separators=(',', ':')).encode(); h += b' ' * (-(len(h) + 4) % 4)
    out = gzip.compress(len(h).to_bytes(4, 'little') + h + bytes(data), 9, mtime=0); open(f'{o.out}/moves.bin.gz', 'wb').write(out); print('total', round(sum(v['n'] for v in meta.values()) / FPS), 's,', len(out), 'bytes')


if __name__ == '__main__':
    main()
