"""Plays test songs in every kind of music a party might throw at the show, with
the beats, bars and sections written down exactly. Lab equipment, not part of the app.

  python3 tracks.py OUT_DIR [name ...]      needs fluidsynth, FluidR3_GM.sf2, numpy, scipy, soundfile
  SAMPLES=<sonic-pi>/etc/samples            real tabla, 808 and break samples
"""
import json, os, subprocess, struct, sys, zlib
import numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt, resample_poly, lfilter

SR, SF2, SMP = 44100, '/usr/share/sounds/sf2/FluidR3_GM.sf2', os.environ.get('SAMPLES', '')
CH = {'M': [0, 4, 7], 'm': [0, 3, 7], '7': [0, 4, 7, 10], 'm7': [0, 3, 7, 10], 'M7': [0, 4, 7, 11], 's': [0, 5, 7], 'd': [0, 7, 12]}
SCALE = {'maj': [0, 2, 4, 5, 7, 9, 11], 'min': [0, 2, 3, 5, 7, 8, 10], 'phr': [0, 1, 4, 5, 7, 8, 10], 'pent': [0, 3, 5, 7, 10], 'maj5': [0, 2, 4, 7, 9], 'khamaj': [0, 2, 4, 5, 7, 9, 10]}

# name: bpm, beats per bar, steps per beat, swing, drift, human ms, scale, key, chords, sections, layers
# sections: (name, bars, layers). layer letters are keys of the layers dict.
def song(bpm, bar=4, div=4, swing=0.0, drift=0.0, hum=6, scale='min', key=57, prog='0m 8M 3M 10M', secs=(), layers=None, accel=0.0, label='', pulse=1.0):
    return dict(bpm=bpm, bar=bar, div=div, swing=swing, drift=drift, hum=hum, scale=scale, key=key, prog=prog.split(), secs=secs, layers=layers, accel=accel, label=label, pulse=pulse)

DHOL = {'k': 's dhol x--x--x-x--x--x- 1', 'h': 's tili --x--x---x-x-x-x .5'}
SONGS = {
 'bollywood_dance': song(126, hum=7, scale='phr', key=57, prog='0M 0M 1M 0M', label='bollywood',
   secs=[('intro', 4, 'sdt'), ('verse', 8, 'kshbvt'), ('chorus', 8, 'kshbcvdtp'), ('break', 4, 'av'), ('chorus', 12, 'kshbcvdtp')],
   layers={'k': 'd 36 x---x---x---x--- 118', 's': 'd 39 ----x-------x--- 105', 'h': 'd 42 --x---x---x---x- 85', 'b': 'b 38 r--r--r-r--r--r- 105', 'c': 'c 61 x--x--x--------- 92 0', 'd': 's dhol x-xx--x-x-xx-xx- .8', 't': 's na -x-x-xxx-x-x-xxx .35', 'p': 'c 48 x--------------- 85 1 16', 'v': 'v 1', 'a': 'a 104 x-xxx-xxx-xxx-xx 88 1'}),
 'bollywood_romance': song(74, drift=0.02, hum=12, scale='maj', key=60, prog='0M 9m 5M 7M', label='bollywood',
   secs=[('intro', 4, 'ap'), ('verse', 8, 'apv'), ('chorus', 8, 'apvtbkm'), ('verse', 4, 'apv'), ('chorus', 6, 'apvtbkmh')],
   layers={'a': 'a 24 x-x-x-x-x-x-x-x- 78 0', 'p': 'c 48 x--------------- 66 0 16', 'v': 'v 1', 't': 's tabla x-ntk-nxx-ntk-nt .6', 'b': 'b 33 r-------5------- 88', 'k': 'd 36 x-------x-x----- 84', 'm': 'm 73 1 78', 'h': 'd 54 ----x-------x--- 60'}),
 'bollywood_90s': song(97, drift=0.012, hum=9, scale='min', key=57, prog='0m 10M 8M 7M', label='bollywood',
   secs=[('intro', 4, 'pmt'), ('verse', 8, 'tbvh'), ('chorus', 8, 'tbvhpc'), ('interlude', 4, 'tbpm'), ('chorus', 6, 'tbvhpc')],
   layers={'t': 's dholak x-tnk-t-x-tnk-tt .9', 'b': 'b 33 r---r-r-5---5-r- 98', 'h': 'd 70 x-x-x-x-x-x-x-x- 62', 'p': 'c 48 x-------x------- 86 1 8', 'm': 'm 40 1 92', 'c': 'c 25 --x---x---x---x- 78 0', 'v': 'v 1'}),
 'bhangra': song(98, swing=0.32, hum=8, scale='min', key=60, prog='0m 0m 10M 0m', label='indian',
   secs=[('intro', 4, 'dm'), ('verse', 8, 'dhvb'), ('chorus', 8, 'dhvbkcm'), ('break', 4, 'mv'), ('chorus', 8, 'dhvbkcm')],
   layers={'d': 's dhol x--xx-x-x--xx-x- 1.1', 'h': 's tili -xx-xxxx-xx-xxxx .5', 'k': 'd 36 x---x---x---x--- 104', 'c': 'd 39 ----x-------x--- 100', 'b': 'b 38 r---r---r---r-r- 96', 'm': 'a 105 xx-xx-xxxx-xx-xx 96 2', 'v': 'v 1'}),
 'garba': song(100, div=6, bar=4, hum=8, scale='maj', key=62, prog='0M 5M 7M 0M', label='indian', pulse=1,
   secs=[('intro', 4, 'dk'), ('verse', 8, 'dkvc'), ('chorus', 8, 'dkvcbmp'), ('verse', 4, 'dkvc'), ('chorus', 8, 'dkvcbmp')],
   layers={'d': 's dhol x---x-x---x-x---x-x---x- 1', 'k': 's na --x-x---x-x---x-x---x-x- .5', 'c': 'd 39 x-----x-----x-----x----- 82', 'b': 'b 33 r---5-r---5-r---5-r---5- 92', 'm': 'm 71 1 88', 'p': 'c 21 x-----------x----------- 74 0 12', 'v': 'v 1'}),
 'sufi_qawwali': song(98, accel=0.22, drift=0.01, hum=11, scale='khamaj', key=60, prog='0M 0M 10M 5M', label='indian',
   secs=[('alaap', 4, 'pv'), ('verse', 8, 'ptcv'), ('chorus', 12, 'ptcvm'), ('peak', 10, 'ptcvmh')],
   layers={'p': 'c 20 x-------x------- 78 0 8', 't': 's dholak x-tnk-t-x-tnk-tt 1', 'c': 'd 39 x---x---x---x--- 88', 'v': 'v 1', 'm': 'm 21 1 86', 'h': 'd 54 x-x-x-x-x-x-x-x- 66'}),
 'ghazal': song(92, bar=3, div=4, drift=0.03, hum=14, scale='khamaj', key=57, prog='0m 5m 10M 0m', label='indian',
   secs=[('intro', 8, 'pm'), ('verse', 16, 'ptv'), ('interlude', 8, 'ptm'), ('verse', 12, 'ptvm')],
   layers={'p': 'c 20 x----------- 64 0 12', 't': 's dadra x-n-n-k-n-n- .9', 'v': 'v 1', 'm': 'm 15 1 82'}),
 'punjabi_trap': song(88, hum=5, scale='phr', key=55, prog='0m 0m 1M 0m', label='hiphop',
   secs=[('intro', 4, 'm'), ('verse', 8, 'kshv'), ('chorus', 8, 'kshvmb'), ('verse', 8, 'kshv'), ('chorus', 8, 'kshvmbd')],
   layers={'k': 's 808 x-----x---x----- 1.1', 's': 'd 39 ----x-------x--- 108', 'h': 'd 42 x-x-x-xxx-x-xxxx 72', 'v': 'v 1', 'm': 'a 105 x-x--x-xx-x--x-x 84 1', 'b': 'b 39 r-----r---r----- 100', 'd': 's dhol x--x--x-x--x--x- .7'}),
 'tamil_kuthu': song(140, div=6, hum=8, scale='maj5', key=62, prog='0M 0M 9m 7M', label='indian',
   secs=[('intro', 4, 'dt'), ('verse', 12, 'dtkv'), ('chorus', 12, 'dtkvbcm'), ('break', 4, 'dt'), ('chorus', 8, 'dtkvbcm')],
   layers={'d': 's dhol x---x-x-x---x---x-x-x--- .9', 't': 'd 38 x-xx-xx-xx-xx-xx-xx-xx-x 74', 'k': 'd 36 x-----x-----x-----x----- 110', 'b': 'b 33 r-----r---5-r-----r---5- 96', 'c': 'c 61 x-----------x---x------- 88 0', 'm': 'm 68 1 92', 'v': 'v 1'}),
 'pop': song(118, hum=6, scale='maj', key=60, prog='0M 7M 9m 5M', label='pop',
   secs=[('intro', 4, 'c'), ('verse', 8, 'kshbv'), ('chorus', 8, 'kshbcvpo'), ('verse', 8, 'kshbv'), ('chorus', 8, 'kshbcvpo')],
   layers={'k': 'd 36 x-----x-x------- 112', 's': 'd 40 ----x-------x--- 108', 'h': 'd 42 x-x-x-x-x-x-x-x- 74', 'o': 'd 46 --x---x---x---x- 70', 'b': 'b 38 r-r-r-r-r-r-r-r- 98', 'c': 'c 4 x--x--x---x--x-- 80 0', 'p': 'c 89 x--------------- 74 1 16', 'v': 'v 1'}),
 'pop_ballad': song(68, drift=0.035, hum=16, scale='maj', key=58, prog='0M 7M 9m 5M', label='ballad',
   secs=[('intro', 4, 'a'), ('verse', 8, 'av'), ('chorus', 8, 'avpbks'), ('verse', 4, 'av'), ('chorus', 6, 'avpbksh')],
   layers={'a': 'a 0 x-x-x-x-x-x-x-x- 80 0', 'v': 'v 1', 'p': 'c 48 x--------------- 74 1 16', 'b': 'b 33 r-------r------- 90', 'k': 'd 36 x-------x-x----- 92', 's': 'd 40 ----x-------x--- 88', 'h': 'd 51 x---x---x---x--- 62'}),
 'english_romance_128': song(62, div=6, drift=0.015, hum=10, scale='maj', key=56, prog='0M 9m 5M 7M', label='ballad',
   secs=[('intro', 4, 'a'), ('verse', 8, 'av'), ('chorus', 8, 'avpbksh'), ('verse', 4, 'avb'), ('chorus', 6, 'avpbksh')],
   layers={'a': 'a 25 x-x-x-x-x-x-x-x-x-x-x-x- 78 0', 'v': 'v 1', 'p': 'c 48 x----------------------- 72 1 24', 'b': 'b 33 r-----r---r-5-----5----- 90', 'k': 'd 36 x---------x-x----------- 90', 's': 'd 40 ------x-----------x----- 88', 'h': 'd 42 x-x-x-x-x-x-x-x-x-x-x-x- 58'}),
 'rnb_slow_jam': song(70, swing=0.18, hum=10, scale='min', key=54, prog='0m7 5m7 10M7 3M7', label='rnb',
   secs=[('intro', 4, 'cn'), ('verse', 8, 'cnkbv'), ('chorus', 8, 'cnkbvhsp'), ('verse', 8, 'cnkbvh')],
   layers={'c': 'c 4 x-----x---x----- 76 0 6', 'n': 's snap ----x-------x--- .8', 'k': 's 808 x------x--x----- .9', 'b': 'b 39 r------r--r----- 92', 'v': 'v 1', 'h': 'd 42 x-xxx-x-x-xxx-xx 56', 's': 'd 39 ----x-------x--- 84', 'p': 'c 89 x--------------- 66 1 16'}),
 'hiphop_boombap': song(92, swing=0.24, hum=9, scale='min', key=57, prog='0m7 0m7 5m7 7m7', label='hiphop',
   secs=[('intro', 4, 'c'), ('verse', 12, 'kshbcr'), ('chorus', 8, 'kshbcvm'), ('verse', 8, 'kshbcr')],
   layers={'k': 'd 36 x--x---x--x----- 116', 's': 'd 38 ----x-------x--- 112', 'h': 'd 42 x-x-x-x-x-x-x-x- 74', 'b': 'b 33 r--r---5--r----- 100', 'c': 'c 5 x-----x--------- 78 0 6', 'm': 'm 56 1 80', 'v': 'v 1', 'r': 'v 0.7 rap'}),
 'trap': song(140, hum=3, scale='min', key=53, prog='0m 0m 8M 7M', label='hiphop', pulse=0.5,
   secs=[('intro', 4, 'm'), ('verse', 12, 'kshmr'), ('chorus', 12, 'kshmvp'), ('verse', 8, 'kshmr')],
   layers={'k': 's 808 x-----x-----x--- 1.1', 's': 'd 39 --------x------- 110', 'h': 'd 42 x-x-x-xxx-x-xxx- 70', 'm': 'a 11 x---x---x-x-x--- 76 1', 'r': 'v 0.7 rap', 'v': 'v 1', 'p': 'c 89 x--------------- 64 1 16'}),
 'rock': song(132, hum=8, drift=0.008, scale='min', key=52, prog='0d 8d 3d 10d', label='rock',
   secs=[('intro', 4, 'g'), ('verse', 8, 'kshbv'), ('chorus', 8, 'ksogbvl'), ('verse', 8, 'kshbv'), ('chorus', 8, 'ksogbvl')],
   layers={'k': 'd 36 x-------x-x----- 118', 's': 'd 38 ----x-------x--- 118', 'h': 'd 42 x-x-x-x-x-x-x-x- 84', 'o': 'd 49 x---x---x---x--- 78', 'g': 'c 30 x-xxx-xxx-xxx-xx 92 -1', 'b': 'b 34 r-r-r-r-r-r-r-r- 104', 'l': 'm 29 1 82', 'v': 'v 1'}),
 'metal': song(172, hum=5, scale='phr', key=52, prog='0d 1d 0d 10d', label='rock',
   secs=[('intro', 4, 'g'), ('verse', 12, 'Kshgb'), ('chorus', 12, 'Ksogbl'), ('breakdown', 8, 'xog'), ('chorus', 8, 'Ksogbl')],
   layers={'K': 'd 36 x-x-x-x-x-x-x-x- 112', 'x': 'd 36 x-----x--x------ 118', 's': 'd 38 ----x-------x--- 120', 'h': 'd 42 x-x-x-x-x-x-x-x- 76', 'o': 'd 49 x---x---x---x--- 84', 'g': 'c 30 xxxxxxxxxxxxxxxx 92 -1', 'b': 'b 34 r-r-r-r-r-r-r-r- 100', 'l': 'm 30 1 88'}),
 'acoustic_folk': song(104, drift=0.02, hum=13, scale='maj', key=55, prog='0M 5M 0M 7M', label='folk',
   secs=[('intro', 4, 'g'), ('verse', 12, 'gv'), ('chorus', 8, 'gvbt'), ('verse', 8, 'gv')],
   layers={'g': 'c 25 x---x-xx-xx-x-x- 88 0 3', 'v': 'v 1', 'b': 'b 32 r-------5------- 84', 't': 'd 54 ----x-------x--- 70'}),
 'reggaeton': song(94, hum=5, scale='min', key=57, prog='0m 8M 3M 10M', label='latin',
   secs=[('intro', 4, 'cm'), ('verse', 8, 'ksbvh'), ('chorus', 8, 'ksbvhcm'), ('break', 4, 'cv'), ('chorus', 8, 'ksbvhcm')],
   layers={'k': 'd 36 x---x---x---x--- 116', 's': 'd 40 ---x--x----x--x- 104', 'h': 'd 42 x-x-x-x-x-x-x-x- 66', 'b': 'b 39 r--r--r-r--r--r- 102', 'c': 'c 80 x--x--x-x--x--x- 72 1', 'm': 'm 11 1 78', 'v': 'v 1'}),
 'salsa': song(96, hum=9, div=4, scale='min', key=57, prog='0m 5m 7M 0m', label='latin',
   secs=[('intro', 4, 'pc'), ('verse', 8, 'pcgbtv'), ('chorus', 12, 'pcgbtvhw'), ('mambo', 8, 'pcgbthw')],
   layers={'c': 'd 75 x--x--x---x-x--- 100', 'g': 'd 64 --xx--xx--xx--xx 88', 't': 'd 65 x-x-x-xxx-x-x-xx 70', 'w': 'd 56 x-x-x-x-x-x-x-x- 78', 'b': 'b 32 ---r--5----r--5- 100', 'p': 'a 0 x-xx-xx-x-xx-xx- 88 1', 'h': 'c 61 ------x--x------ 90 1', 'v': 'v 1'}),
 'afrobeats': song(106, swing=0.1, hum=8, scale='min', key=55, prog='0m 5m 10M 0m', label='african',
   secs=[('intro', 4, 'cm'), ('verse', 8, 'kshbvm'), ('chorus', 12, 'kshbvmcg'), ('verse', 8, 'kshbvm')],
   layers={'k': 'd 36 x--x--x-x--x--x- 104', 's': 'd 37 ---x--x----x-x-- 98', 'h': 'd 70 xxxxxxxxxxxxxxxx 64', 'b': 'b 38 r--r----5-r----- 100', 'c': 'c 4 --x--x----x--x-- 74 0', 'm': 'a 12 x-x--x-xx--x-x-- 78 1', 'g': 'd 63 --x--x-x--x--x-x 82', 'v': 'v 1'}),
 'amapiano': song(113, hum=6, scale='min', key=53, prog='0m7 5m7 3M7 10M', label='african',
   secs=[('intro', 8, 'hc'), ('groove', 12, 'khscb'), ('chorus', 12, 'khscbvl')],
   layers={'k': 'd 36 x---x---x---x--- 92', 'h': 'd 70 xxxxxxxxxxxxxxxx 74', 's': 'd 37 ------x-----x--- 92', 'c': 'c 4 ---x------x----- 78 0 6', 'b': 's log --x--x--x-x--x-- 1', 'v': 'v 1', 'l': 'm 11 1 70'}),
 'house': song(124, hum=3, scale='min', key=57, prog='0m7 0m7 5m7 10M', label='edm',
   secs=[('intro', 8, 'kh'), ('groove', 8, 'khsbc'), ('break', 8, 'cpv'), ('drop', 16, 'khsbcpv')],
   layers={'k': 'd 36 x---x---x---x--- 120', 'h': 'd 46 --x---x---x---x- 84', 's': 'd 39 ----x-------x--- 102', 'b': 'b 38 --r---r---r-r-r- 104', 'c': 'c 16 --x--x----x--x-- 80 0', 'p': 'c 89 x--------------- 72 1 16', 'v': 'v 0.8'}),
 'trance': song(138, hum=2, scale='min', key=57, prog='0m 8M 3M 10M', label='edm',
   secs=[('intro', 8, 'kh'), ('groove', 8, 'khsb'), ('break', 12, 'pa'), ('drop', 16, 'khsbpa')],
   layers={'k': 'd 36 x---x---x---x--- 122', 'h': 'd 46 --x---x---x---x- 88', 's': 'd 39 ----x-------x--- 96', 'b': 'b 38 --rr--rr--rr--rr 104', 'p': 'c 90 x--------------- 80 1 16', 'a': 'a 81 xxxxxxxxxxxxxxxx 80 1'}),
 'drum_and_bass': song(174, hum=4, scale='min', key=53, prog='0m7 0m7 8M7 5m7', label='edm',
   secs=[('intro', 8, 'hp'), ('drop', 16, 'kshb'), ('break', 8, 'pv'), ('drop', 16, 'kshbv')],
   layers={'k': 'd 36 x---------x----- 120', 's': 'd 38 ----x-------x--- 118', 'h': 'd 42 x-x-x-x-x-x-x-x- 78', 'b': 'b 39 r-----r-----r-5- 106', 'p': 'c 89 x--------------- 80 1 16', 'v': 'v 0.7'}),
 'dubstep': song(140, hum=3, scale='min', key=53, prog='0m 0m 8M 10M', label='edm', pulse=0.5,
   secs=[('intro', 8, 'pa'), ('drop', 16, 'kshb'), ('break', 8, 'pav'), ('drop', 12, 'kshba')],
   layers={'k': 'd 36 x---------x----- 122', 's': 'd 38 --------x------- 122', 'h': 'd 42 --x---x---x---x- 72', 'b': 'b 87 rrr-r-r-rr--r-r- 108', 'p': 'c 89 x--------------- 80 1 16', 'a': 'a 80 x-x-x-x-x-x-x-x- 72 1', 'v': 'v 0.8'}),
 'disco': song(118, hum=7, scale='min', key=57, prog='0m7 5m7 10M 3M7', label='disco',
   secs=[('intro', 4, 'kh'), ('verse', 8, 'khsbgv'), ('chorus', 12, 'khsbgvpc'), ('verse', 8, 'khsbgv')],
   layers={'k': 'd 36 x---x---x---x--- 112', 'h': 'd 46 --x---x---x---x- 82', 's': 'd 40 ----x-------x--- 104', 'b': 'b 33 r-8-r-8-r-8-r-8- 104', 'g': 'c 27 -xx-x-xx-xx-x-xx 78 1', 'p': 'c 48 x-------x-x----- 86 1 6', 'c': 'c 61 ------x---x----- 84 0', 'v': 'v 1'}),
 'funk': song(104, hum=8, swing=0.08, scale='min', key=52, prog='07 07 57 07', label='funk',
   secs=[('intro', 4, 'gk'), ('verse', 12, 'kshbgv'), ('chorus', 12, 'kshbgvc'), ('break', 4, 'ksh')],
   layers={'k': 'd 36 x-x----x--x--x-- 112', 's': 'd 38 ----x--x-x--x--x 104', 'h': 'd 42 xxxxxxxxxxxxxxxx 72', 'b': 'b 36 r--r-8--r-5r--8- 106', 'g': 'c 28 --x-xx-x--x-xx-x 84 1', 'c': 'c 61 x-----------x-x- 92 0', 'v': 'v 1'}),
 'reggae': song(76, hum=10, swing=0.12, scale='maj', key=57, prog='0M 5M 0M 7M', label='reggae',
   secs=[('intro', 4, 'gc'), ('verse', 8, 'kshbgv'), ('chorus', 8, 'kshbgvc'), ('dub', 6, 'kshb')],
   layers={'k': 'd 36 --------x------- 112', 's': 'd 37 --------x------- 104', 'h': 'd 42 x-x-x-x-x-x-x-x- 78', 'b': 'b 33 r--r--5---r-5--- 108', 'g': 'c 27 ----x-------x--- 88 1', 'c': 'c 16 --x---x---x---x- 74 0', 'v': 'v 1'}),
 'jazz_swing': song(152, div=6, hum=12, drift=0.012, scale='min', key=58, prog='0m7 57 10M7 3M7', label='jazz',
   secs=[('intro', 4, 'rw'), ('head', 12, 'rwcmp'), ('solo', 16, 'rwcmp'), ('head', 8, 'rwcmp')],
   layers={'r': 'd 51 x-----x---x-x-----x---x- 88', 'p': 'd 44 ------x-----------x----- 72', 'w': 'b 32 r-----3-----5-----8----- 98', 'c': 'c 0 ----------x-------x----- 74 0 6', 'm': 'm 66 1 90'}),
 'waltz': song(168, bar=3, hum=11, drift=0.02, scale='maj', key=60, prog='0M 0M 7M 7M 0M 9m 7M 0M', label='classical',
   secs=[('intro', 8, 'bc'), ('theme', 32, 'bcm'), ('trio', 24, 'bcmp'), ('theme', 24, 'bcm')],
   layers={'b': 'b 43 r----------- 92', 'c': 'c 48 ----x---x--- 74 0 3', 'm': 'm 40 1 90', 'p': 'c 60 x----------- 66 1 10'}),
 'lofi': song(80, hum=11, swing=0.22, scale='maj', key=56, prog='5M7 47 9m7 0M7', label='downtempo',
   secs=[('intro', 4, 'c'), ('groove', 12, 'ckshb'), ('melody', 12, 'ckshbm')],
   layers={'c': 'c 4 x-----x--x------ 74 0 6', 'k': 'd 36 x------x--x----- 96', 's': 'd 37 ----x-------x--- 92', 'h': 'd 42 x-x-x-x-x-x-x-x- 52', 'b': 'b 32 r------r--r----- 88', 'm': 'm 26 1 74'}),
 'arabic_pop': song(100, hum=7, scale='phr', key=57, prog='0m 0m 1M 0m', label='mideast',
   secs=[('intro', 4, 'mt'), ('verse', 8, 'tkbv'), ('chorus', 12, 'tkbvps'), ('verse', 8, 'tkbv')],
   layers={'t': 's maqsum x-n---n-x---n--- 1.1', 'k': 'd 36 x---x---x---x--- 92', 'b': 'b 38 r-----r-r---5--- 98', 'p': 'c 48 x-xx----x-x----- 84 1', 's': 'd 54 xxxxxxxxxxxxxxxx 56', 'm': 'm 15 1 90', 'v': 'v 1'}),
 'kpop': song(128, hum=3, scale='min', key=59, prog='8M 10M 0m 3M', label='pop',
   secs=[('intro', 4, 'a'), ('verse', 8, 'ksbr'), ('build', 4, 'pvu'), ('chorus', 12, 'kshbcvpa'), ('verse', 8, 'ksbr')],
   layers={'k': 'd 36 x---x---x---x--- 114', 's': 'd 39 ----x-------x--- 108', 'h': 'd 42 xxxxxxxxxxxxxxxx 64', 'u': 'd 38 x-x-x-x-xxxxxxxx 82', 'b': 'b 87 r-rr-r-rr-rr-r-r 98', 'c': 'c 81 x--x--x---x--x-- 80 1', 'p': 'c 89 x--------------- 74 1 16', 'a': 'a 80 x-xxx-xxx-xxx-xx 70 2', 'r': 'v 0.7 rap', 'v': 'v 1'}),
 'country': song(112, div=4, hum=9, scale='maj', key=55, prog='0M 5M 7M 0M', label='country',
   secs=[('intro', 4, 'gb'), ('verse', 8, 'kshgbv'), ('chorus', 12, 'kshgbvf'), ('solo', 8, 'kshgbf')],
   layers={'k': 'd 36 x-------x------- 106', 's': 'd 38 --x-xx--x-x-xx-- 74', 'h': 'd 42 --x---x---x---x- 66', 'g': 'a 105 xxxxxxxxxxxxxxxx 82 1', 'b': 'b 32 r-------5------- 98', 'f': 'm 110 1 86', 'v': 'v 1'}),
}

def vlq(n):
    o = [n & 127]; n >>= 7
    while n: o.append(128 | n & 127); n >>= 7
    return bytes(o[::-1])
def midi(path, notes, progs):
    # one tick per millisecond
    ev = [(0, 0, bytes([0xC0 | c, p])) for c, p in progs.items()]
    for t, d, c, p, v in notes: a = max(0, int(t * 1000)); ev += [(a, 2, bytes([0x90 | c, p, v])), (a + max(20, int(d * 1000)), 1, bytes([0x80 | c, p, 0]))]
    ev.sort(key=lambda e: e[:2]); b, last = bytearray(b'\x00\xff\x51\x03' + (1000000).to_bytes(3, 'big')), 0
    for t, _, m in ev: b += vlq(t - last) + m; last = t
    b += b'\x00\xff\x2f\x00'
    open(path, 'wb').write(b'MThd' + struct.pack('>IHHH', 6, 0, 1, 1000) + b'MTrk' + struct.pack('>I', len(b)) + bytes(b))

_c = {}
def smp(n, rate=1.0, gain=1.0):
    k = (n, rate)
    if k not in _c:
        a, sr = sf.read(f'{SMP}/{n}.flac'); a = a.mean(1) if a.ndim > 1 else a
        i = np.arange(0, len(a) - 1, rate * sr / SR); a = np.interp(i, np.arange(len(a)), a); _c[k] = a / (np.abs(a).max() + 1e-9)
    return _c[k] * gain
def env(n, d): return np.exp(-np.arange(n) / SR * d)
def synth(kind, rng):
    n = int(SR * .3); t = np.arange(n) / SR
    if kind == 'dhol': return np.tanh(2.2 * np.sin(2 * np.pi * np.cumsum(72 + 80 * np.exp(-t * 45)) / SR) * env(n, 11)) * .9 + sosfilt(butter(2, [300, 2500], 'band', fs=SR, output='sos'), rng.standard_normal(n)) * env(n, 90) * .5
    if kind == 'tili': return sosfilt(butter(2, [900, 5200], 'band', fs=SR, output='sos'), rng.standard_normal(n)) * env(n, 65) * .8 + np.sin(2 * np.pi * 410 * t) * env(n, 40) * .4
    if kind == 'snap': return sosfilt(butter(2, [1600, 4200], 'band', fs=SR, output='sos'), rng.standard_normal(n)) * env(n, 55)
    if kind == 'log': f = rng.choice([49, 55, 65]); return np.tanh(3 * np.sin(2 * np.pi * np.cumsum(f + f * np.exp(-t * 30)) / SR) * env(n, 9)) * .8
    if kind == '808': n = int(SR * .7); t = np.arange(n) / SR; return np.tanh(2 * np.sin(2 * np.pi * np.cumsum(46 + 110 * np.exp(-t * 40)) / SR) * env(n, 4.5)) * .9 + rng.standard_normal(n) * env(n, 400) * .2
KIT = {  # letters used inside sample grids
 'tabla': {'x': ('tabla_ghe3', 1), 'n': ('tabla_na', 1), 't': ('tabla_te1', 1), 'k': ('tabla_ke1', 1)},
 'dadra': {'x': ('tabla_ghe5', 1), 'n': ('tabla_na_s', 1), 'k': ('tabla_ke2', 1)},
 'dholak': {'x': ('tabla_ghe4', 1.25), 't': ('tabla_tas1', 1), 'n': ('tabla_na', .85), 'k': ('tabla_ghe6', 1.4)},
 'maqsum': {'x': ('tabla_ghe1', 1.6), 'n': ('tabla_tas3', .9)}, 'na': {'x': ('tabla_na', 1.1)}}

FORMANT = [(730, 1090, 2440), (270, 2290, 3010), (530, 1840, 2480), (570, 840, 2410), (440, 1020, 2240)]
def sing(notes, n, rng, high):
    """A voice: glottal pulses with vibrato and glides through three moving resonances."""
    f0 = np.zeros(n); amp = np.zeros(n); vow = np.zeros(n, int)
    for i, (t, d, p, v) in enumerate(notes):
        a, b = int(t * SR), min(n, int((t + d) * SR))
        if b <= a: continue
        x = np.arange(b - a) / SR; hz = 440 * 2 ** ((p - 69) / 12)
        prev = f0[a - 1] if a and f0[a - 1] else hz * 2 ** (-rng.uniform(0, 1.5) / 12)
        f0[a:b] = (hz + (prev - hz) * np.exp(-x * rng.uniform(18, 45))) * (1 + .012 * np.sin(2 * np.pi * 5.6 * x) * np.clip(x * 3 - .4, 0, 1))
        amp[a:b] = v * np.minimum(1, x * 28) * np.minimum(1, (d - x) * 18).clip(0); vow[a:b] = rng.integers(5)
        k = int(.035 * SR)
        if rng.random() < .6 and a + k < n: amp[a:a + k] *= .3
    ph = np.cumsum(f0) / SR % 1; src = np.where(ph < .6, np.sin(np.pi * ph / .6) ** 2, 0); src = np.diff(src, prepend=0) * 8 + rng.standard_normal(n) * .012
    out = np.zeros(n)
    for v in range(5):
        m = np.convolve((vow == v).astype(float), np.ones(900) / 900, 'same')
        for k, (f, g, bw) in enumerate(zip(FORMANT[v], (1, .7, .35), (90, 120, 180))):
            f *= 1.15 if high else 1; r = np.exp(-np.pi * bw / SR); out += g * lfilter([1 - r], [1, -2 * r * np.cos(2 * np.pi * f / SR), r * r], src * amp * m)
    return out / (np.abs(out).max() + 1e-9)

def make(name, out):
    g = SONGS[name]; rng = np.random.default_rng(zlib.crc32(name.encode())); bar, div = g['bar'], g['div']; steps = bar * div
    bars = sum(s[1] for s in g['secs']); total = bars * bar
    # tempo curve: steady pull, human drift, and the push some songs have
    b = np.arange(total * 8 + 9) / 8; w = np.zeros_like(b)
    for _ in range(3): w += rng.uniform(.4, 1) * np.sin(b / rng.uniform(9, 40) * 2 * np.pi / 2 + rng.uniform(0, 6))
    bpm = g['bpm'] * (1 + g['drift'] * w / 2) * (1 + g['accel'] * np.clip(b / total, 0, 1) ** 1.5); tt = np.concatenate([[0], np.cumsum(60 / bpm[:-1] / 8)]) + .25
    at = lambda x: float(np.interp(x, b, tt))
    dur = at(total) + 1.5; n = int(dur * SR); notes, hits, voice, rapv = [], [], [], []; progs, chans = {}, {}
    def ch(k, p):
        if k not in chans: chans[k] = [i for i in range(16) if i != 9][len(progs)]; progs[chans[k]] = p
        return chans[k]
    J = lambda: rng.normal(0, g['hum'] / 1000)
    sc = SCALE[g['scale']]; motif = {}; B0 = 0
    for si, (sn, nb, on) in enumerate(g['secs']):
        lift = {'chorus': 1.0, 'drop': 1.0, 'peak': 1.0}.get(sn, .9)
        for bi in range(nb):
            B = B0 + bi; c = g['prog'][B % len(g['prog'])]; i = 0
            while c[i].isdigit() and (i == 0 or c[:i + 1] in ('10', '11')) and i + 1 < len(c): i += 1
            root, qual = int(c[:i]), CH[c[i:]]
            for L in on:
                f = g['layers'][L].split(); kind = f[0]
                sw = lambda s: s / div + (g['swing'] / div if (div == 4 and s % 2) else 0)
                if kind in 'ds':
                    grid = f[2]
                    for s, q in enumerate(grid):
                        if q == '-': continue
                        t = at(B * bar + sw(s)) + J(); acc = (1 if s % div == 0 else .86) * rng.uniform(.9, 1) * lift
                        if kind == 'd': notes.append((t, .12, 9, int(f[1]), int(np.clip(int(f[3]) * acc, 1, 127))))
                        elif f[1] in KIT: nm, r = KIT[f[1]][q]; hits.append((t, ('f', nm, r), float(f[3]) * acc))
                        else: hits.append((t, ('s', f[1]), float(f[3]) * acc))
                    if kind == 'd' and bi == nb - 1 and L == 's' and si + 1 < len(g['secs']) and rng.random() < .7:   # a fill into the next section
                        for s in range(steps - div, steps): notes.append((at(B * bar + sw(s)) + J(), .1, 9, [38, 45, 47, 50][s % 4], 100))
                elif kind == 'b':
                    c0 = ch(L, int(f[1])); idx = [s for s, q in enumerate(f[2]) if q != '-']
                    for j, s in enumerate(idx):
                        e = idx[j + 1] if j + 1 < len(idx) else steps; p = g['key'] + root + {'r': 0, '5': 7, '8': 12, '3': qual[1]}[f[2][s]]
                        while p > 50: p -= 12
                        notes.append((at(B * bar + sw(s)) + J(), (at(B * bar + sw(e)) - at(B * bar + sw(s))) * .85, c0, p, int(int(f[3]) * lift)))
                elif kind == 'c':
                    c0 = ch(L, int(f[1])); idx = [s for s, q in enumerate(f[2]) if q != '-']; hold = float(f[5]) if len(f) > 5 else 1.4
                    for s in idx:
                        for k, iv in enumerate(qual):
                            p = g['key'] + root + iv + 12 * int(f[4]); p = p - 12 if p > 84 else p
                            notes.append((at(B * bar + sw(s)) + J() * .6 + k * (.012 if f[1] in ('24', '25') else 0), hold * (at(B * bar + 1) - at(B * bar)) / div, c0, p, int(int(f[3]) * lift * rng.uniform(.88, 1))))
                elif kind == 'a':
                    c0 = ch(L, int(f[1])); tones = qual + [q + 12 for q in qual]; j = 0
                    for s, q in enumerate(f[2]):
                        if q == '-': continue
                        p = g['key'] + root + tones[[0, 2, 1, 3, 2, 4, 3, 1][j % 8] % len(tones)] + 12 * int(f[4]); j += 1
                        notes.append((at(B * bar + sw(s)) + J(), 1.6 * (at(B * bar + 1) - at(B * bar)) / div, c0, min(p, 100), int(int(f[3]) * lift * rng.uniform(.8, 1))))
                else:  # m or v: a two-bar phrase that repeats and answers itself
                    rap = kind == 'v' and len(f) > 2; key = (L, sn, B % 4 if not rap else B)
                    if key not in motif:
                        m, x, deg = [], rng.choice([0, 0, .5, 1]) if not rap else 0, int(rng.integers(0, 5))
                        while x < bar - .2:
                            d = rng.choice([.5, .5, 1, 1, 1.5, 2]) if not rap else rng.choice([.25, .25, .5])
                            if kind == 'v' and not rap: d *= rng.choice([1, 1, 1.5])
                            if rng.random() < .84: m.append((x, d, deg))
                            deg = int(np.clip(deg + rng.integers(-2, 3), -2, 9)); x += d
                        motif[key] = m
                    for x, d, deg in motif[key]:
                        if x >= bar: continue
                        p = g['key'] + sc[deg % len(sc)] + 12 * (deg // len(sc)); t = at(B * bar + x) + J() * 1.6 + (.02 if kind == 'v' else 0); L_ = at(B * bar + x + d) - at(B * bar + x)
                        if kind == 'v': (rapv if rap else voice).append((t, L_ * .93, (48 + deg if rap else p + (12 if p < 62 else 0)), float(f[1]) * rng.uniform(.8, 1)))
                        else: notes.append((t, L_ * .92, ch(L, int(f[1])), p + 12, int(int(f[3]) * rng.uniform(.85, 1))))
        B0 += nb
    mp = f'{out}/{name}.mid'; midi(mp, notes, progs); w = f'{out}/{name}.tmp.wav'
    subprocess.run(['fluidsynth', '-ni', '-q', '-r', str(SR), '-g', '0.55', '-F', w, SF2, mp], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    a, _ = sf.read(w); a = a.mean(1); x = np.zeros(n); x[:min(n, len(a))] = a[:n]; x /= np.sqrt((x ** 2).mean()) + 1e-9; os.remove(w); os.remove(mp)
    dr = np.zeros(n + SR)
    for t, k, v in hits:
        i = max(0, int(t * SR)); s = (smp(k[1], k[2]) if k[0] == 'f' else synth(k[1], rng)) * v; s = s[:n + SR - i]; dr[i:i + len(s)] += s
    if hits: x = x + dr[:n] * 5.2
    if voice: x = x + sing(voice, n, rng, True) * 5.5
    if rapv: x = x + sing(rapv, n, rng, False) * 6
    # master bus: glue, then loud, the way records are
    e = np.sqrt(np.convolve(x ** 2, np.ones(4410) / 4410, 'same')) + .3; x = np.tanh(x / e ** .45 * .42); x *= .92 / np.abs(x).max()
    os.makedirs(f'{out}/wav', exist_ok=True); os.makedirs(f'{out}/ref', exist_ok=True)
    sf.write(f'{out}/wav/{name}.wav', x.astype(np.float32), SR, subtype='PCM_16')
    secs, k = [], 0
    for sn, nb, on in g['secs']: secs.append(dict(name=sn, start=round(at(k * bar), 3), end=round(at((k + nb) * bar), 3))); k += nb
    json.dump(dict(genre=g['label'], bpm=g['bpm'], bar=bar, compound=div == 6, pulse=g['pulse'], beats=[[round(at(i), 3), i % bar + 1] for i in range(total)], sections=secs), open(f'{out}/ref/{name}.json', 'w'))
    print(name, f'{dur:.0f}s', flush=True)

if __name__ == '__main__':
    out = sys.argv[1]; names = sys.argv[2:] or list(SONGS); os.makedirs(out, exist_ok=True)
    for nm in names: make(nm, out)
