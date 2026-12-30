"""Long club tracks with every breakdown and drop written down exactly. Afro house, where the
kick is buried and nothing announces the drop, and modern UK club music, where a piano and a
voice turn into two-step, half-time or jungle. Lab equipment, not part of the app.

  SAMPLES=<sonic-pi>/etc/samples python3 clubs.py OUT_DIR [name ...]
"""
import json, os, sys, zlib
import numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt
from tracks import SR, smp, env, sing

lp = lambda x, f: sosfilt(butter(2, f, 'low', fs=SR, output='sos'), x)
hp = lambda x, f: sosfilt(butter(2, f, 'high', fs=SR, output='sos'), x)
bp = lambda x, a, b: sosfilt(butter(2, [a, b], 'band', fs=SR, output='sos'), x)
T = lambda n: np.arange(n) / SR
def kick(f0=150, f1=46, dec=9, click=.3):
    n = int(.42 * SR); t = T(n); return np.sin(2 * np.pi * np.cumsum(f1 + (f0 - f1) * np.exp(-t * 38)) / SR) * env(n, dec) + hp(np.random.default_rng(1).standard_normal(n), 2500) * env(n, 180) * click
def clap(rng): n = int(.25 * SR); x = bp(rng.standard_normal(n), 900, 5000); e = env(n, 22); e[:int(.012 * SR)] *= .5; return x * e
def snare(rng): n = int(.22 * SR); return bp(rng.standard_normal(n), 1200, 8000) * env(n, 24) * .8 + np.sin(2 * np.pi * 190 * T(n)) * env(n, 30) * .5
def shaker(rng, d=60): n = int(.07 * SR); return hp(rng.standard_normal(n), 5500) * env(n, d) * np.minimum(1, T(n) * 160)
def hatO(rng): n = int(.22 * SR); return hp(rng.standard_normal(n), 7000) * env(n, 16)
def conga(f, dec=16): n = int(.3 * SR); t = T(n); return np.sin(2 * np.pi * np.cumsum(f * (1 + .35 * np.exp(-t * 60))) / SR) * env(n, dec) + bp(np.random.default_rng(int(f)).standard_normal(n), 800, 3000) * env(n, 120) * .25
def piano(hz, d): n = int(min(d + .8, 4) * SR); t = T(n); return sum(np.sin(2 * np.pi * hz * k * (1 + .0004 * k * k) * t) * np.exp(-t * (1.1 + .75 * k)) / k ** 1.25 for k in range(1, 9)) * np.minimum(1, t * 400) * np.where(t > d, np.exp(-(t - d) * 7), 1)
hz = lambda p: 440 * 2 ** ((p - 69) / 12)

# section: name, bars, {layer: gain}, options (cut: low cut in Hz; sweep: riser; roll: snare roll; gap: silent beats at its end)
P = lambda *s: list(s)
G = {
 'afro_drive': dict(bpm=120, key=57, prog=[0, 0, -4, -2], kick=[0, 1, 2, 3], kg=.62, bass=[(0.5, .4), (1.25, .5), (2.5, .4), (3.25, .5)], secs=P(
   ('intro', 12, dict(shk=.7, con=.8, k=.9)), ('groove', 16, dict(k=1, b=1, shk=.8, con=.9, pad=.5)), ('break', 16, dict(shk=.5, con=.6, pad=1, vox=1)), ('drop', 16, dict(k=1, b=1, shk=.9, con=1, pad=.6, clp=.5, vox=.5)), ('break', 8, dict(pad=1, vox=1)), ('drop', 16, dict(k=1, b=1, shk=.9, con=1, pad=.6, clp=.5)))),
 'afro_deep': dict(bpm=121, key=54, prog=[0, 3, -2, 0], kick=[0, 1, 2, 3], kg=.45, bass=[(0, 1.4), (1.75, .5), (2.75, 1)], secs=P(
   ('intro', 8, dict(shk=.7, pad=.6)), ('groove', 16, dict(k=1, b=1, shk=.8, con=.7, pad=.7)), ('break', 12, dict(shk=.6, pad=1, vox=1, pno=.6), dict(gap=1)), ('drop', 16, dict(k=1, b=1, shk=1, con=1, pad=.7, vox=.4)), ('break', 16, dict(pad=1, vox=1, con=.5)), ('drop', 12, dict(k=1, b=1, shk=1, con=1, pad=.7, clp=.6)))),
 'afro_organic': dict(bpm=118, key=52, prog=[0, 0, 5, 3], kick=[0, 1, 2], kg=.6, bass=[(0.75, .5), (2.75, .8)], low=1, secs=P(
   ('groove', 16, dict(k=1, b=1, shk=.8, con=1, pad=.5)), ('break', 12, dict(shk=.6, con=1, pad=1, vox=1)), ('drop', 16, dict(k=1, b=1, shk=.9, con=1, pad=.6, clp=.5, vox=.5)), ('break', 8, dict(con=1, pad=1)), ('drop', 12, dict(k=1, b=1, shk=.9, con=1, pad=.6, clp=.5)))),
 'afro_vocal': dict(bpm=122, key=56, prog=[0, -4, -2, 3], kick=[0, 1, 2, 3], kg=.7, bass=[(0, .7), (1.5, .4), (2.25, .6), (3.5, .4)], secs=P(
   ('intro', 8, dict(k=1, shk=.8)), ('groove', 16, dict(k=1, b=1, shk=.8, con=.8, vox=.8)), ('break', 16, dict(b=.7, pad=1, vox=1, shk=.4)), ('drop', 16, dict(k=1, b=1, shk=1, con=1, pad=.7, clp=.6, vox=.6)), ('break', 8, dict(pad=1, vox=1, pno=.7), dict(sweep=.5)), ('drop', 12, dict(k=1, b=1, shk=1, con=1, pad=.7, clp=.6)))),
 'uk_piano': dict(bpm=134, key=58, prog=[0, -4, 3, -2], kick=[0, 2.5], kg=1, sn=[1, 3], swing=.12, bass=[(0, .8), (1.5, .4), (2.5, 1.2)], bg=1.4, secs=P(
   ('intro', 12, dict(pno=1, vox=1)), ('build', 4, dict(pno=1, vox=1, pad=.6), dict(sweep=1, roll=1, gap=1)), ('drop', 16, dict(k=1, s=1, b=1, hat=1, pno=.5, vox=.5)), ('break', 12, dict(pno=1, vox=1, pad=.7)), ('build', 4, dict(pno=1, vox=1, pad=.8), dict(sweep=1, roll=1, gap=.5)), ('drop', 16, dict(k=1, s=1, b=1, hat=1, pno=.6, vox=.6)))),
 'uk_rumble': dict(bpm=140, key=53, prog=[0, 0, 0, 1], kick=[0, 1.75], kg=1.1, sn=[2], bass=[(0, 1.4), (2.5, .4), (3, .9)], bg=1.7, growl=1, secs=P(
   ('intro', 12, dict(vox=.8, shk=.5)), ('build', 4, dict(vox=1, shk=.6), dict(gap=2)), ('drop', 16, dict(k=1, s=1, b=1, hat=.6, vox=.4)), ('break', 12, dict(vox=.9, pad=.4)), ('drop', 16, dict(k=1, s=1, b=1, hat=.7, vox=.4)))),
 'uk_house': dict(bpm=126, key=55, prog=[0, -4, 3, 5], kick=[0, 1, 2, 3], kg=.8, bass=[(.5, .4), (1.5, .4), (2.5, .4), (3.5, .4)], loud=1, secs=P(
   ('intro', 8, dict(pad=1, vox=1)), ('groove', 16, dict(k=1, b=1, pad=.9, hat=.8, vox=.6)), ('break', 12, dict(pad=1.3, vox=1.2, pno=.8)), ('build', 4, dict(pad=1.3, vox=1), dict(roll=1, sweep=.8)), ('drop', 16, dict(k=1, b=1, pad=1, hat=1, clp=.8, vox=.8)), ('break', 8, dict(pad=1.2, vox=1.2)), ('drop', 12, dict(k=1, b=1, pad=1, hat=1, clp=.8, vox=.8)))),
 'uk_jungle': dict(bpm=168, key=57, prog=[0, 0, -4, -2], kick=[], kg=1, amen=1, bass=[(0, 1.8), (2.5, 1.3)], bg=1.3, secs=P(
   ('intro', 16, dict(pad=1, vox=1, pno=.6)), ('drop', 24, dict(am=1, b=1, pad=.5, vox=.4)), ('break', 16, dict(pad=1, vox=1, pno=.7), dict(gap=2)), ('drop', 24, dict(am=1, b=1, pad=.6, vox=.5)))),
 'uk_filter': dict(bpm=132, key=59, prog=[0, 3, -2, -4], kick=[0, 1, 2, 3], kg=.95, bass=[(0.5, .4), (1.5, .4), (2.25, .3), (2.75, .3), (3.5, .4)], secs=P(
   ('intro', 8, dict(k=1, hat=.7, shk=.6)), ('groove', 16, dict(k=1, b=1, hat=.9, pad=.6, clp=.7)), ('break', 8, dict(k=.9, hat=.8, pad=1, vox=1, clp=.6), dict(cut=320)), ('drop', 16, dict(k=1, b=1, hat=1, pad=.7, clp=.8, vox=.5)), ('break', 12, dict(pad=1, vox=1), dict(sweep=.6)), ('drop', 16, dict(k=1, b=1, hat=1, pad=.7, clp=.8)))),
 # written after the detector was finished, to see whether it had only learnt the ones above
 'later_afro_a': dict(bpm=119, key=50, prog=[0, 5, 3, -2], kick=[0, 1, 2, 3], kg=.5, bass=[(.75, .6), (1.75, .4), (3, .7)], secs=P(
   ('groove', 24, dict(k=1, b=1, shk=.7, con=.9, pad=.4)), ('break', 20, dict(shk=.4, con=.4, pad=.9, vox=.9, pno=.5)), ('drop', 24, dict(k=1, b=1, shk=.9, con=1, pad=.5, vox=.4)), ('break', 12, dict(pad=1, vox=1, con=.7)), ('drop', 12, dict(k=1, b=1, shk=.9, con=1, clp=.5)))),
 'later_afro_b': dict(bpm=123, key=59, prog=[0, 0, 3, -2], kick=[0, 1, 2, 3], kg=.55, bass=[(0, .5), (.75, .5), (2, .5), (2.75, .5)], low=1, secs=P(
   ('intro', 16, dict(shk=.8, con=1, vox=.5)), ('drop', 16, dict(k=1, b=1, shk=.9, con=1, pad=.5)), ('break', 24, dict(con=.6, pad=1.1, vox=.9)), ('drop', 16, dict(k=1, b=1, shk=1, con=1, pad=.6, clp=.4)))),
 'later_afro_c': dict(bpm=120, key=55, prog=[0, -4, -2, -5], kick=[0, 1, 2, 3], kg=.65, bass=[(.5, 1.2), (2.5, 1.2)], loud=1, secs=P(
   ('groove', 16, dict(k=1, b=1, shk=.8, con=.6, pno=.5)), ('break', 14, dict(pno=1, vox=1, shk=.6), dict(gap=1)), ('drop', 16, dict(k=1, b=1, shk=1, con=.9, pno=.6)), ('break', 10, dict(b=.6, pno=1, pad=.8)), ('drop', 12, dict(k=1, b=1, shk=1, con=.9, pno=.6, clp=.6)))),
 'later_uk_a': dict(bpm=138, key=56, prog=[0, -2, -4, 3], kick=[0, 1.5, 2.75], kg=1, sn=[1, 3], swing=.1, bass=[(0, .6), (1, .4), (2, .9), (3.25, .5)], bg=1.5, growl=1, secs=P(
   ('intro', 16, dict(vox=1, pad=.8)), ('drop', 16, dict(k=1, s=1, b=1, hat=.9, vox=.5)), ('break', 16, dict(vox=1, pno=1, hat=.3)), ('drop', 16, dict(k=1, s=1, b=1, hat=1, vox=.5)))),
 'later_uk_b': dict(bpm=128, key=52, prog=[0, 3, 5, -2], kick=[0, 1, 2, 3], kg=.85, bass=[(.5, .4), (1.5, .4), (2.5, .4), (3.25, .6)], secs=P(
   ('intro', 8, dict(pno=1, vox=1)), ('build', 4, dict(pno=1, vox=1), dict(roll=.8, sweep=.7, gap=1)), ('drop', 16, dict(k=1, b=1, pno=.8, hat=.9, clp=.7)), ('break', 16, dict(pno=1.2, vox=1.1, pad=.6)), ('build', 4, dict(pno=1.2, vox=1, pad=.8), dict(roll=1, sweep=1)), ('drop', 16, dict(k=1, b=1, pno=.8, hat=1, clp=.8, vox=.5)))),
 'later_uk_c': dict(bpm=145, key=50, prog=[0, 0, 1, 0], kick=[0, 2.25], kg=1.15, sn=[2], bass=[(0, 1), (1.5, .4), (2.5, 1.2)], bg=1.6, growl=1, secs=P(
   ('intro', 16, dict(pad=.8, vox=.9)), ('drop', 16, dict(k=1, s=1, b=1, hat=.5)), ('break', 8, dict(pad=.8, vox=1)), ('drop', 16, dict(k=1, s=1, b=1, hat=.7)), ('break', 8, dict(vox=1), dict(gap=2)), ('drop', 12, dict(k=1, s=1, b=1, hat=.7)))),
 'melodic_techno': dict(bpm=123, key=53, prog=[0, 0, -4, -2], kick=[0, 1, 2, 3], kg=1, bass=[(.25, .2), (.5, .2), (.75, .2), (1.25, .2), (1.5, .2), (1.75, .2), (2.25, .2), (2.5, .2), (2.75, .2), (3.25, .2), (3.5, .2), (3.75, .2)], secs=P(
   ('groove', 16, dict(k=1, b=1, hat=.8, pad=.5)), ('break', 16, dict(pad=1, vox=.8)), ('build', 8, dict(pad=1.1, vox=.8), dict(sweep=1, roll=1, gap=1)), ('drop', 16, dict(k=1, b=1, hat=1, pad=.9, clp=.7)), ('break', 8, dict(pad=1)), ('drop', 12, dict(k=1, b=1, hat=1, pad=.9, clp=.7)))),
}
CON = [(0, 210, .8), (.5, 330, .5), (.75, 210, .5), (1.25, 330, .7), (1.5, 260, .6), (2.25, 210, .8), (2.5, 330, .5), (2.75, 260, .7), (3.25, 330, .6), (3.5, 210, .7), (3.75, 330, .4)]

def make(name, out):
    g = G[name]; rng = np.random.default_rng(zlib.crc32(name.encode())); spb = 60 / g['bpm']; bars = sum(s[1] for s in g['secs']); n = int((bars * 4 * spb + 2.5) * SR); t0 = .3
    stems = {}; put = lambda L, t, x, v: (stems.setdefault(L, np.zeros(n + SR * 5)).__setitem__(slice(int(t * SR), int(t * SR) + len(x)), stems[L][int(t * SR):int(t * SR) + len(x)] + x * v))
    J = lambda ms: rng.normal(0, ms / 1000); K = kick(dec=7 if g['kg'] < .7 else 9, click=.12 if g['kg'] < .7 else .35); am = smp('loop_amen_full', 1.0) if g.get('amen') else None
    voice, duck, secs, B0 = [], np.ones(n), [], 0; vm = {}
    for si, (sn, nb, lay, *o) in enumerate(g['secs']):
        o = o[0] if o else {}; a, b = t0 + B0 * 4 * spb, t0 + (B0 + nb) * 4 * spb; secs.append(dict(name=sn, start=round(a, 3), end=round(b, 3))); gap = o.get('gap', 0) * spb
        for bi in range(nb):
            B = a + bi * 4 * spb; r = g['prog'][(bi // (2 if name.startswith('afro') else 1)) % 4]; ok = lambda t: t < b - gap - .01; at = lambda q: B + (q + (g.get('swing', 0) if abs(q * 4 % 2 - 1) < .01 else 0)) * spb
            if 'k' in lay:
                for q in g['kick']:
                    if ok(at(q)): put('k', at(q), K, lay['k'] * g['kg']); i = int(at(q) * SR); m = int(.26 * SR); duck[i:i + m] = np.minimum(duck[i:i + m], .35 + .65 * np.linspace(0, 1, m) ** .7)[:len(duck[i:i + m])]
            if 'am' in lay:
                L = len(am) // 4; seg = np.interp(np.linspace(0, L - 1, int(4 * spb * SR)), np.arange(L), am[(bi % 4) * L:(bi % 4) * L + L]);
                if ok(B + 3.9 * spb) or gap == 0: put('am', B, seg, lay['am'] * 1.0)
            if 's' in lay:
                for q in g.get('sn', []): put('s', at(q), snare(rng), lay['s'] * .8)
            if 'clp' in lay:
                for q in (1, 3): put('clp', at(q), clap(rng), lay['clp'] * .7)
            if 'hat' in lay:
                for q in (.5, 1.5, 2.5, 3.5):
                    if ok(at(q)): put('hat', at(q), hatO(rng), lay['hat'] * .28)
                for q in np.arange(0, 4, .25): put('hat', at(q), shaker(rng, 90), lay['hat'] * .2) if ok(at(q)) else 0
            if 'shk' in lay:
                for q in np.arange(0, 4, .25):
                    if ok(at(q)): put('shk', at(q) + J(4), shaker(rng), lay['shk'] * (.34 if q % 1 == .5 else .2 if q % .5 else .26))
            if 'con' in lay:
                for q, f, v in CON:
                    if ok(at(q)) and rng.random() < .93: put('con', at(q) + J(6), conga(f), lay['con'] * v * .42 * rng.uniform(.75, 1))
                if g.get('low'):
                    for q in (0.5, 1.75, 3): put('con', at(q) + J(6), conga(92, 9), lay['con'] * .55)
            if 'b' in lay:
                for q, d in g['bass']:
                    if not ok(at(q)): continue
                    p = g['key'] + r; p -= 12 * ((p - 30) // 12); m = int(d * spb * SR); t = T(m); f = hz(p); s = np.sin(2 * np.pi * f * t) + .35 * np.sin(4 * np.pi * f * t) + .15 * np.sin(6 * np.pi * f * t)
                    if g.get('growl') or g.get('amen'): s = np.tanh(2.5 * s) + .5 * lp(np.sign(np.sin(2 * np.pi * f * 1.004 * t)) * (1 + np.sin(2 * np.pi * (2 / spb) * t)), 900)
                    put('b', at(q), s * np.minimum(1, t * 120) * np.minimum(1, (d * spb - t) * 60), lay['b'] * .42 * g.get('bg', 1))
            if 'pad' in lay:
                m = int(4.15 * spb * SR); t = T(m); s = 0
                for iv in (0, 3, 7, 10): f = hz(g['key'] + r + iv); s = s + sum(((f * dt * t + rng.random()) % 1) - .5 for dt in (.996, 1, 1.005))
                put('pad', B, lp(s, 1500 if sn in ('drop', 'groove') else 2300) * np.minimum(1, t * 9) * np.minimum(1, (4.15 * spb - t) * 9), lay['pad'] * .115)
            if 'pno' in lay:
                for q, iv in [(0, 0), (0, 7), (0, 15), (.75, 12), (1.5, 10), (1.5, 3), (2.5, 7), (2.5, 14), (3.25, 12)]:
                    if ok(at(q)): put('pno', at(q) + J(7), piano(hz(g['key'] + r + iv), 1.2 * spb), lay['pno'] * .2)
            if 'vox' in lay:
                key = bi % 4
                if key not in vm:
                    q, m = rng.choice([0, .5, 1]), []
                    while q < 3.4: d = rng.choice([.5, .75, 1, 1.5]); m.append((q, d, rng.choice([0, 3, 5, 7, 10, 12]))); q += d + rng.choice([0, 0, .5])
                    vm[key] = m
                for q, d, iv in vm[key]:
                    if ok(at(q)): voice.append((at(q) + J(9), min(d * spb, b - gap - at(q)) * .92, g['key'] + iv + (12 if g['key'] + iv < 60 else 0), lay['vox']))
        if 'roll' in o:
            for q in range(nb * 16):
                bar = q / 16; st = 4 if bar < nb / 2 else 2 if bar < nb * .75 else 1
                if q % st == 0 and a + q * spb / 4 < b - gap - .01: put('roll', a + q * spb / 4, snare(rng), (.25 + .5 * bar / nb) * o['roll'])
        if 'sweep' in o: m = int((b - gap - a) * SR); u = np.linspace(0, 1, m); nz = rng.standard_normal(m); put('fx', a, (lp(nz, 1800) * (1 - u) + hp(nz, 3500) * u) * u ** 2.2, .5 * o['sweep'])
        if sn == 'drop': m = int(1.6 * SR); put('fx', a, hp(rng.standard_normal(m), 3000) * env(m, 2.6), .4)
        B0 += nb
    N = n; mix = np.zeros(N)
    for L, x in stems.items(): mix += x[:N] * (duck if L in ('b', 'pad', 'pno') else 1)
    if voice: mix += sing(voice, N, rng, True) * .62 * (duck * .4 + .6)
    wet = np.zeros(N); d = int(.19 * SR)
    for k in range(1, 5): wet[d * k:] += mix[:N - d * k] * .16 / k
    mix = mix + hp(wet, 300)
    for (sn, nb, lay, *o), s in zip(g['secs'], secs):
        if o and 'cut' in o[0]: i, j = int(s['start'] * SR), int(s['end'] * SR); mix[i:j] = hp(hp(mix[max(0, i - 4000):j], o[0]['cut'])[i - max(0, i - 4000):], o[0]['cut'] * .6)
    e = np.sqrt(np.convolve(mix ** 2, np.ones(8820) / 8820, 'same')) + 1e-4; hot = np.percentile(e, 95); x = np.tanh(mix / hot * .3 * (np.maximum(e / hot, .12) ** (-.62 if g.get('loud') else -.4))); x *= .92 / np.abs(x).max()
    os.makedirs(f'{out}/wav', exist_ok=True); os.makedirs(f'{out}/ref', exist_ok=True); sf.write(f'{out}/wav/{name}.wav', x.astype(np.float32), SR, subtype='PCM_16')
    json.dump(dict(genre='edm', bpm=g['bpm'], bar=4, beats=[[round(t0 + i * spb, 3), i % 4 + 1] for i in range(bars * 4)], sections=secs), open(f'{out}/ref/{name}.json', 'w')); print(name, round(n / SR), 's')

if __name__ == '__main__':
    for nm in sys.argv[2:] or list(G): make(nm, sys.argv[1])
