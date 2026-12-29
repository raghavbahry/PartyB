#!/usr/bin/env python3
"""Bakes the shared pictures: skins, make-up masks, eyes, brows, lashes, hair, shoes.

  python3 -I tools/people/skins.py --parts <ara3d-data/assets> --targets <makehuman/data/targets> --out people

The dancers are always dressed. What a garment covers is smoothed out of the skins here as well.
"""
import argparse, os, sys
import numpy as np
from PIL import Image, ImageFilter
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from body import Base, fit, read_pack, tris
from people import PEOPLE


def raster(uv, t, attrs, n):
    """Paint per-corner attributes into uv space: for every texel, what is there on the body."""
    out = np.zeros((n, n, attrs.shape[-1]), np.float32); hit = np.zeros((n, n), bool)
    P = uv[t] * n; P[..., 1] = n - P[..., 1]
    for k in range(len(t)):
        a, b, c = P[k]; x0, y0 = np.floor(P[k].min(0)).astype(int) - 1; x1, y1 = np.ceil(P[k].max(0)).astype(int) + 1
        x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, n - 1), min(y1, n - 1)
        if x1 < x0 or y1 < y0:
            continue
        X, Y = np.meshgrid(np.arange(x0, x1 + 1) + .5, np.arange(y0, y1 + 1) + .5)
        d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(d) < 1e-9:
            continue
        w1 = ((X - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (Y - a[1])) / d; w2 = ((b[0] - a[0]) * (Y - a[1]) - (X - a[0]) * (b[1] - a[1])) / d; w0 = 1 - w1 - w2
        e = -.6 / max(1., min(np.linalg.norm(b - a), np.linalg.norm(c - a), np.linalg.norm(c - b)))
        m = (w0 >= e) & (w1 >= e) & (w2 >= e)
        yy, xx = np.nonzero(m)
        out[yy + y0, xx + x0] = w0[m][:, None] * attrs[k, 0] + w1[m][:, None] * attrs[k, 1] + w2[m][:, None] * attrs[k, 2]; hit[yy + y0, xx + x0] = True
    return out, hit


def box(z, r):
    for ax in (0, 1):
        q = np.pad(z, [(r + 1, r) if k == ax else (0, 0) for k in range(3)], mode='edge').cumsum(ax, dtype=np.float64); n = z.shape[ax]
        z = (np.take(q, np.arange(n) + 2 * r + 1, ax) - np.take(q, np.arange(n), ax)) / (2 * r + 1)
    return z.astype(np.float32)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--parts', required=True); ap.add_argument('--targets', required=True); ap.add_argument('--out', required=True); ap.add_argument('--size', type=int, default=2048)
    o = ap.parse_args(); base = Base(o.parts, o.targets); tex = f'{o.parts}/textures'
    T, U = tris(base.quads, base.quad_uv); uv = base.uv
    p = base.shape(PEOPLE['asha']['shape']); J = {b['name']: p[base.meta['joints'][b['head']]].mean(0) for b in base.bones}; E = {b['name']: p[base.meta['joints'][b['tail']]].mean(0) for b in base.bones}
    N = 1024

    # ---- make-up, found by what the shape targets move
    mv = lambda *n: np.clip(sum(np.linalg.norm(base.target(x), axis=1) for x in n), 0, None)
    lips = mv('mouth/mouth-lowerlip-volume-incr', 'mouth/mouth-upperlip-volume-incr'); lips /= np.quantile(lips[lips > 0], .9)
    lashes, _, _ = fit(*read_pack(f'{o.parts}/proxies/eyelashes_eyelashes03.pack'), p)
    used = np.unique(T); d_eye = np.full(len(p), 9.); d_eye[used] = np.sqrt(((p[used][:, None] - lashes[None]) ** 2).sum(-1)).min(1)
    tips = np.array([E[f'finger{f}-3.{s}'] for f in range(1, 6) for s in 'LR']); d_tip = np.full(len(p), 9.); d_tip[used] = np.sqrt(((p[used][:, None] - tips[None]) ** 2).sum(-1)).min(1)
    a = np.zeros((len(p), 6)); a[:, :3] = p; a[:, 3] = lips; a[:, 4] = d_eye; a[:, 5] = d_tip
    img, hit = raster(uv, U, a[T], N); X = img[..., :3]
    head = X[..., 1] > J['head'][1] - .55; floor = p[used][:, 1].min()
    m_lip = np.clip((img[..., 3] - .12) / .35, 0, 1) * head
    m_eye = np.clip(np.exp(-(np.maximum(img[..., 4] - .018, 0) / .034) ** 2), 0, 1) * head
    nails = np.clip((.2 - img[..., 5]) / .06, 0, 1) * ~head
    sole = np.clip((floor + .32 - X[..., 1]) / .1, 0, 1)                         # alta: red along the edge of the foot
    nose = J['head'][1] + .1; mouth = np.array([0, *(np.array([p[lips > .7][:, 1].mean(), p[lips > .7][:, 2].mean()]))])
    ax = np.abs(X[..., 0]); dy = X[..., 1] - mouth[1]; back = np.clip((J['head'][2] + .62 - X[..., 2]) / .5, 0, 1)
    # a trimmed beard: moustache, a dip at the corner of the mouth, then the cheek line climbing to the sideburn
    line = np.where(ax < .3, .2 - .35 * ax, .095 + 1.5 * np.clip(ax - .34, 0, 1) ** 2) + .62 * back ** 1.6
    jaw = np.clip((line - dy) / .17 + .5, 0, 1) * np.clip((X[..., 2] - (J['head'][2] + .06)) / .14, 0, 1) * np.clip((dy + 1.12) / .26, 0, 1); jaw = jaw * jaw * (3 - 2 * jaw)
    patch = np.clip(1 - np.hypot((ax - .13) / .1, (dy + .15) / .06), 0, 1)                                       # thinner either side of the soul patch
    face = (X[..., 1] > J['head'][1] - 1.2) & (ax < 1); beard = jaw * face * (1 - m_lip) * (1 - .6 * patch)
    m3 = np.where(face, beard, np.maximum(nails, sole))
    # where hair grows: soft at the forehead and temples, so a hairline never looks like a cap
    rel = X - J['head']; el = J['eye.L']; fr = np.clip(rel[..., 2] / .9, -1, 1); line = el[1] + .56 - .62 * np.clip(ax - .3, 0, 1) - 1.25 * np.clip(.46 - fr, 0, 1)
    rnd = np.random.default_rng(3).normal(size=(N, N)).astype(np.float32)[..., None]; streak = box(rnd, 1)[..., 0]; streak /= streak.std()
    scalp = np.clip((X[..., 1] - line) / .3 + streak * .1, 0, 1) ** 1.6 * head; m_lip = np.maximum(m_lip, scalp * (X[..., 1] > el[1] - .5) * (1 - m_lip))
    paint = np.stack([m_lip, m_eye, m3], -1) * hit[..., None]
    im = Image.fromarray((np.clip(paint, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(.8)); im.save(f'{o.out}/paint.webp', quality=88, method=6)

    # ---- skins, with everything a costume always covers evened out
    n = o.size; big = np.kron(X, np.ones((n // N, n // N, 1))); bh = np.kron(hit, np.ones((n // N, n // N), bool))
    chest = used[(p[used][:, 1] > J['spine02'][1]) & (p[used][:, 1] < J['spine01'][1] + .9) & (np.abs(p[used][:, 0]) < 1.5)]
    top = [chest[p[chest][:, 0] * s > .2] for s in (1, -1)]; bust = [p[c[np.argmax(p[c][:, 2])]] for c in top]
    hide = np.zeros((n, n))
    for b in bust:
        hide = np.maximum(hide, np.clip(1.7 - np.linalg.norm(big - b, axis=-1) / .3, 0, 1))
    c = J['upperleg01.L'][1]; low = np.clip((c + .35 - big[..., 1]) / .3, 0, 1) * np.clip((big[..., 1] - (c - 1.1)) / .3, 0, 1) * np.clip((.75 - np.abs(big[..., 0])) / .3, 0, 1)
    hide = np.maximum(hide, low) * bh
    M = Image.fromarray((hide * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(n / 170))
    means = {}
    for out, src in {'skin_f': 'skin_young_asian_female', 'skin_m': 'skin_young_asian_male'}.items():
        s = Image.open(f'{tex}/{src}.jpg').convert('RGB').resize((n, n), Image.LANCZOS); A = np.asarray(s, np.float32) / 255
        ok = (bh & (hide < .02))[..., None]; w = Image.fromarray((ok[..., 0] * 255).astype(np.uint8))
        blur = lambda a, r: np.stack([np.asarray(Image.fromarray((np.clip(a[..., k], 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)), np.float32) / 255 for k in range(3)], -1)
        bw = np.asarray(w.filter(ImageFilter.GaussianBlur(n / 26)), np.float32)[..., None] / 255; fill = blur(A * ok, n / 26) / np.maximum(bw, .04)
        grain = A - blur(A, 3); k = np.asarray(M, np.float32)[..., None] / 255; A = A * (1 - k) + np.clip(fill + grain * .4, 0, 1) * k
        body = bh & (big[..., 1] < J['neck01'][1]) & (hide < .02); means[out] = ((A[body] ** 2).mean(0)).round(4).tolist()
        # pad the islands so mipmaps never pull in background
        inside = np.asarray(Image.fromarray((bh * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(5)), np.float32)[..., None] / 255
        acc, wt = A * inside, inside.copy()
        for r in (2, 5, 12, 30, 80):
            aa, ww = box(acc, r), box(wt, r); grow = (wt < .5) & (ww > .004); acc = np.where(grow, aa / np.maximum(ww, 1e-4), acc); wt = np.where(grow, 1, wt)
        A = np.where(inside > .5, A, np.where(wt > .5, acc, A.mean((0, 1))))
        Image.fromarray((np.clip(A, 0, 1) * 255).astype(np.uint8)).save(f'{o.out}/{out}.webp', quality=84, method=6)
    print('mean skin, squared', means)

    def flat(src, out, size, q=86, keep_alpha=True):
        im = Image.open(f'{tex}/{src}'); im = im.convert('RGBA' if keep_alpha else 'RGB').resize((size, size), Image.LANCZOS)
        if keep_alpha:  # colour under transparent texels bleeds into mipmaps: spread the opaque colour outwards
            a = np.asarray(im, np.float32); al = a[..., 3:] / 255; acc, wt = a[..., :3] * al, al.copy()
            for r in (2, 6, 16, 40):
                f = lambda z: box(z, r)
                aa, ww = f(acc), f(wt); acc, wt = np.where(wt > .5, acc, aa / np.maximum(ww, 1e-4)), np.where(wt > .5, wt, np.minimum(ww * 4, 1))
            rgb = np.clip(acc / np.maximum(wt, 1e-3) * (wt > 0), 0, 255); rgb = np.where(al > .5, a[..., :3], rgb)
            im = Image.fromarray(np.concatenate([rgb, a[..., 3:]], -1).astype(np.uint8), 'RGBA')
        im.save(f'{o.out}/{out}.webp', quality=q, method=6, **({'exact': True} if keep_alpha else {}))
    flat('eyes_darkbrown.png', 'eyes', 512, 90); flat('eyebrows_eyebrow004.png', 'brows', 512); flat('eyelashes_eyelashes03.png', 'lashes', 512)
    done = set()
    for spec in PEOPLE.values():
        for slot, item in spec['parts'].items():
            if slot.startswith('hair') and slot not in done:
                done.add(slot)
                flat(f'{item}.png', slot, 1024, 84)
            if (slot.startswith('shoe') or slot.startswith('fit')) and slot not in done:
                done.add(slot); f = f"outfit_{item.replace('shoes_', '').replace('outfit_', '')}"; src = f'{f}.jpg' if os.path.exists(f'{tex}/{f}.jpg') else f'{f}.png'; flat(src, slot, 1024 if slot.startswith('fit') else 512, 84, False)
                if os.path.exists(f'{tex}/{f}_normal.jpg'):
                    flat(f'{f}_normal.jpg', slot + '_n', 1024 if slot.startswith('fit') else 512, 84, False)


if __name__ == '__main__':
    main()
