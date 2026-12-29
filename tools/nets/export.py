"""Packs the two listening networks into the files the app loads.

  python3 -I tools/nets/export.py --beat BeatNet/src/BeatNet/models --madmom <site-packages> --tags yamnet.tflite --labels yamnet_class_map.csv --out nets

beat.bin  BeatNet, three trained versions that vote (M. Heydari, F. Cwitkowitz, Z. Duan, CC BY 4.0)
tags.bin  YAMNet with only the outputs that say something about music (Google, Apache 2.0)

File layout: u32 header length, JSON header, tensors. Matrices are stored as one
signed byte per weight with one scale per row; small tensors as 32-bit floats.
"""
import argparse, csv, json, struct
import numpy as np

class Pack:
    def __init__(self): self.t, self.b = {}, bytearray()
    def raw(self, a):
        while len(self.b) % 4: self.b.append(0)
        o = len(self.b); self.b += a.tobytes(); return o
    def f32(self, name, a):
        a = np.asarray(a, np.float32); self.t[name] = dict(shape=list(a.shape), type='f32', at=self.raw(a))
    def i8(self, name, a, scale=None):
        a = np.asarray(a); rows = a.reshape(a.shape[0], -1)
        if scale is None:
            scale = np.maximum(np.abs(rows).max(1), 1e-9) / 127
            rows = np.clip(np.round(rows / scale[:, None]), -127, 127)
        self.t[name] = dict(shape=list(a.shape), type='i8', at=self.raw(rows.astype(np.int8)), scale=self.raw(np.asarray(scale, np.float32)))
    def save(self, path, meta):
        head = json.dumps(dict(meta, tensors=self.t), separators=(',', ':')).encode()
        head += b' ' * (-(len(head) + 4) % 4)
        open(path, 'wb').write(struct.pack('<I', len(head)) + head + bytes(self.b))
        print(path, len(head) + 4 + len(self.b))

def beat(models, madmom, out):
    import sys, torch
    sys.path.insert(0, madmom)
    from madmom.audio.filters import LogarithmicFilterbank
    sr, win = 22050, int(0.064 * 22050)
    freqs = np.fft.fftfreq(win, 1 / sr)[:win // 2]
    fb = np.asarray(LogarithmicFilterbank(freqs, num_bands=24, fmin=30, fmax=17000, norm_filters=True))
    p = Pack(); start, count, w = [], [], []
    for b in range(fb.shape[1]):
        nz = np.nonzero(fb[:, b])[0]; start.append(int(nz[0])); count.append(int(nz[-1] - nz[0] + 1)); w += list(fb[nz[0]:nz[-1] + 1, b])
    p.f32('bank', w)
    for m in (1, 2, 3):
        s = torch.load(f'{models}/model_{m}_weights.pt', map_location='cpu', weights_only=True)
        for k, v in s.items():
            v = v.numpy(); n = f'{m}.{k}'
            p.i8(n, v) if v.size > 2000 else p.f32(n, v)
    p.save(f'{out}/beat.bin', dict(sr=sr, win=win, hop=int(0.02 * sr), start=start, count=count, models=[1, 2, 3]))

KEEP = list(range(132, 277)) + [0, 24, 25, 27, 29, 32, 35, 61, 62, 63, 64, 67, 494, 13, 16, 55, 56, 57, 58]
def tags(path, labels, out):
    import tflite
    buf = open(path, 'rb').read(); m = tflite.Model.GetRootAsModel(buf, 0); g = m.Subgraphs(0)
    def ten(i):
        T = g.Tensors(int(i)); d = m.Buffers(T.Buffer()).DataAsNumpy(); q = T.Quantization()
        a = np.frombuffer(d.tobytes(), {0: np.float32, 2: np.int32, 9: np.int8}[T.Type()]).reshape(T.ShapeAsNumpy() if T.ShapeLength() else [1])
        return a, (q.ScaleAsNumpy() if q and q.ScaleLength() else None)
    p = Pack(); layers = []; names = [r[2] for r in csv.reader(open(labels))][1:]
    mel = None
    for i in range(g.OperatorsLength()):
        o = g.Operators(i); c = m.OperatorCodes(o.OpcodeIndex()); code = max(c.BuiltinCode(), c.DeprecatedBuiltinCode()); ins = o.InputsAsNumpy()
        if code == tflite.BuiltinOperator.FULLY_CONNECTED and mel is None:
            mel, _ = ten(ins[1]); bias, _ = ten(ins[2]); st, ct, w = [], [], []
            for r in mel:
                nz = np.nonzero(r)[0]
                if not len(nz): st.append(0); ct.append(0); continue
                st.append(int(nz[0])); ct.append(int(nz[-1] - nz[0] + 1)); w += list(r[nz[0]:nz[-1] + 1])
            p.f32('mel', w); offset = float(bias[0])
        elif code in (tflite.BuiltinOperator.CONV_2D, tflite.BuiltinOperator.DEPTHWISE_CONV_2D):
            dw = code == tflite.BuiltinOperator.DEPTHWISE_CONV_2D
            W, s = ten(ins[1]); B, bs = ten(ins[2]); n = f'l{len(layers)}'
            opt = tflite.DepthwiseConv2DOptions() if dw else tflite.Conv2DOptions(); t = o.BuiltinOptions(); opt.Init(t.Bytes, t.Pos)
            assert opt.Padding() == 0 and opt.FusedActivationFunction() in (1, 3), (opt.Padding(), opt.FusedActivationFunction())
            if dw: W = W[0].transpose(2, 0, 1)
            p.i8(n + '.w', W, s); p.f32(n + '.b', B * bs)
            layers.append(dict(dw=dw, stride=opt.StrideW(), n=int(W.shape[0]), k=int(W.shape[1]), cap=6 if opt.FusedActivationFunction() == 3 else 0))
        elif code == tflite.BuiltinOperator.FULLY_CONNECTED:
            W, s = ten(ins[1]); B, bs = ten(ins[2])
            p.i8('fc.w', W[KEEP], np.repeat(s, len(KEEP))); p.f32('fc.b', (B * bs)[KEEP])
    p.save(f'{out}/tags.bin', dict(sr=16000, win=400, hop=160, fft=512, start=st, count=ct, offset=offset, layers=layers, labels=[names[k] for k in KEEP]))

if __name__ == '__main__':
    a = argparse.ArgumentParser()
    for k in ('beat', 'madmom', 'tags', 'labels', 'out'): a.add_argument('--' + k)
    a = a.parse_args(); beat(a.beat, a.madmom, a.out); tags(a.tags, a.labels, a.out)
