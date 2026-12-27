// timeline.js — Single source of truth for SnapClone Dark Tech Keynote (20.0 s @ 120 BPM)
export const BPM = 120;
export const BEAT = 60 / BPM; // 0.50 s
export const BAR = BEAT * 4;  // 2.00 s
export const FPS = 24;
export const DUR = 20.0;      // 10 bars = 40 beats = 480 frames

export const beat = (b) => b * BEAT;

export const T = {
  // Shot 1: Giant 1000+ Hook (0.0 - 2.5 s)
  hookStart: 0.0,
  numLocks: [0.18, 0.30, 0.42, 0.54, 0.66], // '1','0','0','0','+'
  hookEnd: 2.5,

  // Shot 2: Single-link Paste & 4K Lossless Parse (2.5 - 6.5 s)
  s2Start: 2.5,
  typeStart: 2.85,
  typeEnd: 4.05,
  freezeStart: 4.15, // Digital zero silence #1
  freezeEnd: 4.50,
  clickAt: 4.50,     // Beat 9 — decisive amber press
  resultReady: 4.85,
  s2End: 6.5,

  // Shot 3: Subtitle Extraction & Export (6.5 - 10.5 s)
  s3Start: 6.5,
  subSweepStart: 7.05,
  subSweepEnd: 8.35,
  srtLockAt: 8.75,
  s3End: 10.5,

  // Shot 4: Batch Multi-line -> Type Streams -> Snap Grid -> ZIP (10.5 - 15.0 s)
  s4Start: 10.5,
  spawnStart: 10.80,
  spawnStep: 0.125, // 16th-note bursts (12 items: 10.80 .. 12.175)
  spawnCount: 12,
  snapAt: 12.50,    // Beat 25 — Type Streams -> 4x3 Snap Grid
  zipAt: 13.50,     // Beat 27 — Grid -> SnapClone_Batch.zip
  s4End: 15.0,

  // Shot 5: Breath -> Light-Sweep End Card (15.0 - 20.0 s)
  breathStart: 15.0, // Near-silence breath (-60 dB)
  breathEnd: 15.4,
  endSweepStart: 15.4,
  endSweepEnd: 16.65,
  endAt: DUR,
};

export function buildEvents() {
  const ev = [];
  // Shot 1 digit scramble locks
  T.numLocks.forEach((t, i) => ev.push({ t, type: 'digit_lock', i }));
  ev.push({ t: 0.05, type: 'scramble_start' });

  // Shot 2 UI expand + typing + freeze + press + result
  ev.push({ t: T.s2Start, type: 'ui_expand' });
  const keyCount = 10;
  for (let i = 0; i < keyCount; i++) {
    ev.push({ t: T.typeStart + (i / keyCount) * (T.typeEnd - T.typeStart), type: 'key', i });
  }
  ev.push({ t: T.freezeStart, type: 'silence_start' });
  ev.push({ t: T.clickAt, type: 'press_click' });
  ev.push({ t: T.resultReady, type: 'confirm_chime' });

  // Shot 3 J-cut shimmer + expand + light sweep + SRT lock
  ev.push({ t: T.s3Start - 0.12, type: 'jcut_shimmer' });
  ev.push({ t: T.s3Start, type: 'ui_expand' });
  ev.push({ t: T.subSweepStart, type: 'light_sweep' });
  ev.push({ t: T.srtLockAt, type: 'glass_tap' });

  // Shot 4 collapse + 12 batch spawns + snap streams + ZIP lock
  ev.push({ t: T.s4Start, type: 'ui_expand' });
  for (let i = 0; i < T.spawnCount; i++) {
    ev.push({ t: T.spawnStart + i * T.spawnStep, type: 'batch_plop', i });
  }
  ev.push({ t: T.snapAt, type: 'grid_snap' });
  ev.push({ t: T.zipAt, type: 'zip_lock' });

  // Shot 5 put-away + breath + light sweep end card
  ev.push({ t: T.breathStart, type: 'put_away' });
  ev.push({ t: T.endSweepStart, type: 'end_sweep' });

  ev.sort((a, b) => a.t - b.t);
  return ev;
}
