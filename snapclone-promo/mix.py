#!/usr/bin/env python3
"""mix.py — Original D-Dorian tuned-percussion score + precision UI foley for SnapClone (20.0 s @ 120 BPM)."""

import json
import os
import sys
import numpy as np
import soundfile as sf

LIB = os.environ.get("LIB", "/Users/lilai/lemo-opuscar")
sys.path.insert(0, LIB)

from core.audio import sampler as S
from core.audio import sfx as F

SR = 48000
HERE = os.path.dirname(os.path.abspath(__file__))


def sine_note(freq, dur, att=0.005, dec=0.18, harmonics=(1.0, 0.22, 0.08)):
    t = np.arange(int(round(dur * SR))) / SR
    sig = np.zeros_like(t)
    for k, amp in enumerate(harmonics, start=1):
        sig += amp * np.sin(2 * np.pi * freq * k * t)
    env = np.minimum(1.0, t / max(att, 1e-4)) * np.exp(-t / max(dec, 1e-4))
    return (sig * env).astype(np.float32)


def shimmer_sweep(dur=1.1, f0=900, f1=3400):
    t = np.arange(int(round(dur * SR))) / SR
    n = F.noise(dur)
    # Filtered airy sheen + soft harmonic ring
    air = F.bp(n, f0, f1, o=2)
    env = np.sin(np.pi * np.clip(t / dur, 0, 1)) ** 1.4
    ring = 0.25 * np.sin(2 * np.pi * 1174.66 * t) + 0.18 * np.sin(2 * np.pi * 1760.0 * t)
    return F.norm((air * 0.75 + ring * 0.25) * env, 0.35).astype(np.float32)


def press_doom():
    """Felt mallet impact + 58->40 Hz sine drop for the decisive '解析' press."""
    d = 0.42
    t = np.arange(int(round(d * SR))) / SR
    f = 58.0 - 18.0 * (t / d) ** 0.7
    phase = 2 * np.pi * np.cumsum(f) / SR
    sub = np.sin(phase) * np.exp(-t / 0.13)
    # Crisp transient click
    atk = F.bp(F.noise(0.03), 1200, 4200, o=2) * np.exp(-np.arange(int(0.03 * SR)) / (SR * 0.006))
    out = sub * 0.78
    out[: len(atk)] += atk * 0.45
    return F.norm(out, 0.9).astype(np.float32)


def soft_shaker(dur=0.055):
    n = F.bp(F.noise(dur), 5500, 11000, o=2)
    t = np.arange(len(n)) / SR
    env = np.exp(-t / 0.015) * np.minimum(1.0, t / 0.003)
    return F.norm(n * env, 0.22).astype(np.float32)


def build_score(dur):
    """Original D-Dorian minimalist tuned-percussion score (120 BPM, 1 beat = 0.5 s)."""
    S.seed(2026)
    evs = []
    B = 0.50  # 1 beat = 0.50 s

    # Bar 1 (0.0 - 2.0 s): Hook 1000+ — dry marimba 8th/16th pulse + D5 lock chime
    hook_pat = [
        (0.00, "D4", 0.35, 0.65, -0.15),
        (0.25, "A4", 0.30, 0.55, 0.15),
        (0.50, "F4", 0.35, 0.60, -0.10),
        (0.75, "A4", 0.30, 0.52, 0.12),
        (1.00, "D4", 0.40, 0.66, -0.15),
        (1.50, "G4", 0.40, 0.58, 0.10),
        (2.00, "A4", 0.45, 0.64, 0.0),
    ]
    for t, p, d, v, pan in hook_pat:
        evs.append((t, "marimba", p, d, v, pan, 0.82))
    # Vibraphone lock on 1000+ complete (0.66 s)
    evs.append((0.66, "vibraphone", "D5", 1.4, 0.72, 0.0, 0.65))
    evs.append((0.66, "glockenspiel", "A5", 1.2, 0.42, 0.15, 0.38))

    # Shot 2 pre-freeze (2.5 - 4.10 s): additive marimba ostinato
    s2_pre = [
        (2.50, "D4", 0.35, 0.68, -0.18),
        (2.75, "A4", 0.28, 0.52, 0.18),
        (3.00, "F4", 0.35, 0.62, -0.12),
        (3.25, "C5", 0.28, 0.50, 0.14),
        (3.50, "G4", 0.35, 0.64, -0.15),
        (3.75, "A4", 0.28, 0.55, 0.15),
        (4.00, "D4", 0.14, 0.60, 0.0),  # cuts cleanly before 4.15 silence
    ]
    for t, p, d, v, pan in s2_pre:
        evs.append((t, "marimba", p, d, v, pan, 0.80))

    # Shot 2 post-click (4.50 - 6.50 s): Beat 9 arrival — D minor 9 bloom + groove
    for p, pan in [("D4", -0.25), ("A4", 0.25), ("F5", -0.1), ("E5", 0.15)]:
        evs.append((4.50, "vibraphone", p, 1.8, 0.70, pan, 0.55))
    for i, p in enumerate(["D4", "A4", "F4", "C5", "G4", "A4", "D5", "A4"]):
        evs.append((4.50 + i * 0.25, "marimba", p, 0.32, 0.64 if i % 2 == 0 else 0.48, -0.18 if i % 2 == 0 else 0.18, 0.78))

    # Shot 3 (6.50 - 10.50 s): Subtitle Extractor — bowed vibraphone pad + celesta (soft glockenspiel) arpeggio
    for p, pan in [("D4", -0.3), ("A4", 0.3), ("C5", -0.12), ("E5", 0.18)]:
        evs.append((6.50, "vibraphone_bowed", p, 3.6, 0.58, pan, 0.34))
    sub_arp = ["D5", "F5", "A5", "C6", "A5", "G5", "F5", "E5"]
    for i, p in enumerate(sub_arp):
        evs.append((7.00 + i * 0.375, "glockenspiel", p, 0.9, 0.34, -0.25 + (i / 7) * 0.5, 0.32))
    # Subtle marimba quarter pulse underneath
    for i, p in enumerate(["D4", "G4", "F4", "A4", "D4", "G4", "C5", "A4"]):
        evs.append((6.50 + i * 0.50, "marimba", p, 0.38, 0.54, -0.1 if i % 2 == 0 else 0.1, 0.68))
    # SRT lock confirmation chord at 8.75 s
    evs.append((8.75, "vibraphone", "D5", 1.4, 0.68, -0.12, 0.55))
    evs.append((8.75, "vibraphone", "A5", 1.4, 0.60, 0.12, 0.50))

    # Shot 4 (10.50 - 15.0 s): Batch ZIP — rhythmic subdivision doubles (16th-note marimba) + grid snap chord + ZIP lock
    batch_notes = ["D4", "F4", "G4", "A4", "C5", "D5", "A4", "G4", "F4", "A4", "C5", "E5"]
    for i in range(16):
        t = 10.50 + i * 0.125
        p = batch_notes[i % len(batch_notes)]
        evs.append((t, "marimba", p, 0.22, 0.56 + (i / 16) * 0.22, -0.35 + (i % 4) * 0.23, 0.76))

    # Beat 25 (12.50 s): Snap Grid — shimmering in-key vibraphone + glockenspiel cascade
    snap_chord = ["D4", "A4", "D5", "F5", "A5", "C6"]
    for k, p in enumerate(snap_chord):
        evs.append((12.50 + k * 0.035, "vibraphone", p, 1.3, 0.68, -0.35 + k * 0.14, 0.50))
        if k >= 2:
            evs.append((12.54 + k * 0.035, "glockenspiel", p, 0.9, 0.38, -0.2 + k * 0.1, 0.28))

    # Beat 27 (13.50 s): ZIP package lock — full resonant D9 chord
    for p, pan in [("D4", -0.28), ("A4", 0.28), ("E5", -0.14), ("F5", 0.14)]:
        evs.append((13.50, "vibraphone", p, 1.45, 0.76, pan, 0.58))
    evs.append((13.50, "marimba", "D3", 0.9, 0.82, 0.0, 0.85))
    evs.append((13.75, "glockenspiel", "D6", 1.1, 0.42, 0.0, 0.34))

    # Shot 5 (15.40 - 20.0 s): End Card — open sustained vibraphone + bowed pad + celesta sparkle
    for p, pan in [("D4", -0.30), ("A4", 0.30), ("E5", -0.15), ("F5", 0.15)]:
        evs.append((15.40, "vibraphone_bowed", p, 4.1, 0.62, pan, 0.36))
    for k, p in enumerate(["D4", "A4", "E5", "A5"]):
        evs.append((15.55 + k * 0.12, "vibraphone", p, 3.8, 0.64, -0.25 + k * 0.16, 0.48))
    evs.append((16.25, "glockenspiel", "D6", 2.8, 0.36, 0.12, 0.28))
    evs.append((16.50, "glockenspiel", "A5", 2.5, 0.32, -0.12, 0.25))

    music = S.render(evs, dur=dur, master=False)
    music = S.room(music, size=0.38, mix=0.16, predelay=0.014, damp=0.55)
    return music


def main():
    ev_path = os.path.join(HERE, "events.json")
    with open(ev_path, "r", encoding="utf-8") as fh:
        data = json.load(fh)
    dur = float(data["dur"])
    events = data["ev"]
    n = int(round(dur * SR))

    # 1. Sampled music layer
    music = build_score(dur)

    # 2. Sub-bass pulse & subtle shaker layer (balanced low end, 2nd/3rd harmonics)
    pulse = np.zeros((n, 2), np.float32)
    # D2 (73.42 Hz) / A1 (55 Hz) warm sub hits on key downbeats (never during silences)
    pulse_times = [
        (0.0, 73.42, 0.35, 0.22), (1.0, 73.42, 0.35, 0.20), (2.0, 73.42, 0.35, 0.22),
        (2.5, 73.42, 0.35, 0.24), (3.5, 73.42, 0.35, 0.22),
        (4.5, 73.42, 0.55, 0.34), (5.5, 73.42, 0.35, 0.24),
        (6.5, 73.42, 0.45, 0.24), (8.5, 73.42, 0.45, 0.24),
        (10.5, 73.42, 0.30, 0.26), (11.0, 73.42, 0.25, 0.24), (11.5, 73.42, 0.25, 0.26),
        (12.0, 73.42, 0.25, 0.28), (12.5, 73.42, 0.55, 0.34), (13.5, 73.42, 0.65, 0.36),
        (15.5, 73.42, 0.90, 0.24),
    ]
    for t0, f0, d0, g0 in pulse_times:
        F.add(pulse, sine_note(f0, d0, att=0.008, dec=d0 * 0.48), t0, gain=g0, pan=0.0)

    # Soft off-beat shaker during groove sections (2.5-4.0, 4.5-6.25, 10.5-13.25)
    for t0 in np.arange(2.75, 4.0, 0.5):
        F.add(pulse, soft_shaker(), t0, gain=0.14, pan=0.15)
    for t0 in np.arange(4.75, 6.5, 0.5):
        F.add(pulse, soft_shaker(), t0, gain=0.16, pan=-0.15)
    for t0 in np.arange(10.75, 13.5, 0.25):
        F.add(pulse, soft_shaker(0.04), t0, gain=0.15, pan=0.18 if int(t0 * 4) % 2 else -0.18)

    # 3. Precision UI Foley layer locked to window.EV
    foley = np.zeros((n, 2), np.float32)
    plop_scale = [587.33, 659.25, 698.46, 783.99, 880.00, 1046.50, 1174.66]  # D Dorian
    for e in events:
        t = float(e["t"])
        kind = e["type"]
        if kind == "digit_lock":
            idx = int(e.get("i", 0))
            F.add(foley, F.click(pitch=1.1 + idx * 0.14, v=0.65), t, gain=0.30, pan=-0.2 + idx * 0.1)
        elif kind == "ui_expand":
            F.add(foley, F.whoosh(d=0.26, v=0.65), max(0.0, t - 0.04), gain=0.26, pan=0.0)
        elif kind == "key":
            idx = int(e.get("i", 0))
            F.add(foley, F.click(pitch=1.35 + (idx % 3) * 0.12, v=0.55), t, gain=0.22, pan=-0.12 + (idx % 5) * 0.06)
        elif kind == "press_click":
            F.add(foley, press_doom(), t, gain=0.72, pan=0.0)
        elif kind == "confirm_chime":
            F.add(foley, sine_note(1174.66, 0.45, att=0.004, dec=0.14, harmonics=(1.0, 0.15)), t, gain=0.26, pan=0.1)
        elif kind == "jcut_shimmer":
            F.add(foley, shimmer_sweep(0.42, 1400, 4200), t, gain=0.24, pan=0.0)
        elif kind == "light_sweep":
            F.add(foley, shimmer_sweep(1.25, 1100, 3800), t, gain=0.30, pan=0.0)
        elif kind == "glass_tap":
            F.add(foley, F.click(pitch=1.6, v=0.7), t, gain=0.28, pan=0.12)
            F.add(foley, sine_note(1760.0, 0.35, att=0.003, dec=0.11, harmonics=(1.0, 0.1)), t, gain=0.22, pan=0.12)
        elif kind == "batch_plop":
            idx = int(e.get("i", 0))
            f0 = plop_scale[idx % len(plop_scale)]
            F.add(foley, sine_note(f0, 0.14, att=0.003, dec=0.045, harmonics=(1.0, 0.2)), t, gain=0.22, pan=-0.35 + (idx % 4) * 0.23)
            F.add(foley, F.pop(v=0.45), t, gain=0.16, pan=-0.35 + (idx % 4) * 0.23)
        elif kind == "grid_snap":
            F.add(foley, F.whoosh(d=0.30, v=0.75), t, gain=0.30, pan=0.0)
            for k in range(6):
                F.add(foley, F.click(pitch=1.2 + k * 0.15, v=0.55), t + 0.08 + k * 0.035, gain=0.20, pan=-0.3 + k * 0.12)
        elif kind == "zip_lock":
            F.add(foley, press_doom(), t, gain=0.62, pan=0.0)
        elif kind == "put_away":
            F.add(foley, F.whoosh(d=0.22, v=0.55), t, gain=0.22, pan=0.0)
        elif kind == "end_sweep":
            F.add(foley, shimmer_sweep(1.30, 1000, 3600), t, gain=0.32, pan=0.0)

    # 4. Quiet room ambience bed (-54 dB)
    room_n = F.lp(F.noise(dur), 600, o=2)
    room_bed = np.stack([room_n, np.roll(room_n, 137)], 1).astype(np.float32) * 0.0018

    # Combine stems
    mix = music * 0.82 + pulse * 0.80 + foley * 0.90 + room_bed

    # 5. Enforce the two true silences cleanly (with 8 ms anti-click ramps)
    def carve(buf, t0, t1, floor=0.0):
        i0 = max(0, int(round(t0 * SR)))
        i1 = min(len(buf), int(round(t1 * SR)))
        ramp = int(0.008 * SR)
        if i1 <= i0:
            return
        env = np.full(i1 - i0, floor, dtype=np.float32)
        if len(env) > 2 * ramp:
            env[:ramp] = np.linspace(1.0, floor, ramp, dtype=np.float32)
            env[-ramp:] = np.linspace(floor, 1.0, ramp, dtype=np.float32)
        buf[i0:i1] *= env[:, None]

    # Silence #1: digital zero (4.15 - 4.495 s) right before Beat 9 press click at 4.50 s
    carve(mix, 4.15, 4.492, floor=0.0)
    # Silence #2: near-silence breath (-60 dB = 0.001) at 15.04 - 15.39 s before end light sweep
    carve(mix, 15.04, 15.39, floor=0.001)

    # Gentle tail fade-out on final 0.35 s
    tail = int(0.35 * SR)
    mix[-tail:] *= np.linspace(1.0, 0.0, tail, dtype=np.float32)[:, None]

    # Soft bus compression + look-ahead limit
    for c in range(2):
        mix[:, c] = F.limit(F.compress(mix[:, c], thr=0.45, ratio=2.2, att=0.008, rel=0.12), ceil=0.92)

    out_path = os.path.join(HERE, "out", "mix.wav")
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    sf.write(out_path, mix, SR, subtype="PCM_24")
    print(f"Wrote {out_path} ({dur:.2f}s, peak={np.abs(mix).max():.3f})")


if __name__ == "__main__":
    main()
