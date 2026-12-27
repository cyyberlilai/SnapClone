// film.js — SnapClone Dark Tech Keynote (20.0 s, 1920x1080 @ 24 fps)
import * as E from './engine.js';
import { T, DUR, buildEvents } from './timeline.js';

const { W, H, PAL, clamp, lerp, seg, ss, eo, ei, eio, back, spring, mulberry, hash, TAU } = E;

// Configure SnapClone's single luminous brand accent (Amber-Gold)
export const ACCENT = '#F59E0B';
export const ACCENT_HI = '#FDE047';
E.setAccent(ACCENT);

const uiFont = (px, wt = 600) => `${wt} ${px}px 'Inter', 'NotoSansSC', sans-serif`;
const monoFont = (px, wt = 500) => `${wt} ${px}px 'JBMono', 'Inter', monospace`;
const dispFont = (px, wt = 600) => `${wt} ${px}px 'InterTight', 'Inter', sans-serif`;

// ───────────────────────── SnapClone Brand Mark ─────────────────────────
// Authentic geometry matching static/favicon.svg
export function drawSnapCloneMark(g, cx, cy, size, o = {}) {
  const { glowAmt = 0.32 } = o;
  g.save();
  g.translate(cx, cy);
  const s = size / 100;
  g.scale(s, s);
  g.translate(-50, -50);

  // Camera body path
  const body = new Path2D();
  body.moveTo(20, 35);
  body.lineTo(35, 35);
  body.lineTo(40, 20);
  body.lineTo(60, 20);
  body.lineTo(65, 35);
  body.lineTo(80, 35);
  body.arcTo(85, 35, 85, 40, 5);
  body.lineTo(85, 75);
  body.arcTo(85, 80, 80, 80, 5);
  body.lineTo(20, 80);
  body.arcTo(15, 80, 15, 75, 5);
  body.lineTo(15, 40);
  body.arcTo(15, 35, 20, 35, 5);
  body.closePath();

  const grad = g.createLinearGradient(15, 20, 85, 80);
  grad.addColorStop(0, ACCENT_HI);
  grad.addColorStop(1, ACCENT);

  if (glowAmt > 0) {
    g.shadowColor = E.rgba(ACCENT, glowAmt);
    g.shadowBlur = 32;
  }
  g.fillStyle = grad;
  g.fill(body);
  g.shadowColor = 'transparent';

  // Inner top rim highlight
  g.strokeStyle = 'rgba(255,255,255,0.28)';
  g.lineWidth = 1.6;
  g.stroke(body);

  // Download arrow
  g.strokeStyle = '#18181B';
  g.lineWidth = 8;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(50, 43); g.lineTo(50, 67);
  g.moveTo(38, 55); g.lineTo(50, 67); g.lineTo(62, 55);
  g.stroke();

  // Shutter dot
  g.fillStyle = '#18181B';
  g.beginPath();
  g.arc(75, 48, 4.2, 0, TAU);
  g.fill();

  g.restore();
}

// ───────────────────────── Reusable Headline Helper ─────────────────────────
function drawHeadline(g, text, sub, t, tIn, tOut) {
  const aIn = eo(seg(t, tIn, tIn + 0.28));
  const aOut = 1 - ei(seg(t, tOut - 0.22, tOut));
  const a = clamp(Math.min(aIn, aOut));
  if (a <= 0.005) return;
  const dy = (1 - aIn) * 18 - (1 - aOut) * 10;

  g.save();
  g.globalAlpha = a;
  g.textAlign = 'center';
  g.textBaseline = 'middle';

  // Small mono overline
  if (sub) {
    g.font = monoFont(17, 600);
    g.fillStyle = PAL.dim;
    g.fillText(sub, W / 2, 108 + dy);
  }

  // Primary Chinese headline (1 crisp line)
  g.font = uiFont(56, 700);
  g.fillStyle = PAL.text;
  g.fillText(text, W / 2, 162 + dy);
  g.restore();
}

function drawPill(g, x, y, w, h, label, o = {}) {
  const { active = false, fill = PAL.surf2, textColor = PAL.text, px = 16, mono = false, glow = false } = o;
  g.save();
  if (active && glow) {
    g.shadowColor = E.rgba(ACCENT, 0.35);
    g.shadowBlur = 22;
  }
  g.fillStyle = active ? ACCENT : fill;
  E.rr(g, x, y, w, h, h / 2);
  g.fill();
  g.shadowColor = 'transparent';

  g.strokeStyle = active ? 'rgba(255,255,255,0.28)' : PAL.line;
  g.lineWidth = 1;
  E.rr(g, x + 0.5, y + 0.5, w - 1, h - 1, h / 2);
  g.stroke();

  g.fillStyle = active ? '#111318' : textColor;
  g.font = mono ? monoFont(px, 600) : uiFont(px, active ? 700 : 600);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(label, x + w / 2, y + h / 2 + 1);
  g.restore();
}

// ───────────────────────── SHOT 1: Giant 1000+ Hook ─────────────────────────
function drawShot1(g, t) {
  const exitP = seg(t, 2.22, 2.50);
  const scaleOut = 1 - ei(exitP) * 0.42;
  const alphaOut = 1 - ei(exitP);
  const push = lerp(1.0, 1.04, ss(seg(t, 0, 2.22)));

  const cam = E.camera({ x: W / 2, y: H / 2, zoom: push * scaleOut });
  E.bg(g, { lift: 0.9, cool: 0.85 });
  E.grid(g, { ox: W / 2, oy: H / 2, scale: cam.zoom, alpha: 0.85 });

  // Soft amber glow behind locked number
  const glowP = eo(seg(t, 0.54, 1.0));
  if (glowP > 0) {
    E.glow(g, W / 2, H / 2 - 12, 420, ACCENT, 0.14 * glowP * alphaOut);
  }

  cam.apply(g, 0);
  g.save();
  g.globalAlpha = alphaOut;

  // Giant scrambled metric: "1000+"
  E.scramble(g, '1000+', W / 2, H / 2 + 78, t, T.numLocks, {
    px: 268,
    wt: 700,
    fam: 'disp',
    align: 'center',
    tracking: -0.045,
    colorOf: (i) => (i === 4 ? ACCENT : PAL.text),
    start: 0.0,
    fps: 24,
  });

  // Minimal mono label beneath once locked
  const subA = eo(seg(t, 0.72, 1.05));
  if (subA > 0) {
    g.globalAlpha = subA * alphaOut;
    g.font = monoFont(22, 500);
    g.fillStyle = PAL.dim;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('PLATFORMS  ·  ONE LINK', W / 2, H / 2 + 168);
  }

  g.restore();
  g.setTransform(1, 0, 0, 1, 0, 0);
  E.vignette(g, 0.55);
}

// ───────────────────────── SHOT 2: Single-Link Paste & 4K Parse ─────────────────────────
const SAMPLE_URL = 'https://youtube.com/watch?v=4K_HDR_tokyo';

function drawShot2(g, t) {
  const enterP = seg(t, T.s2Start, T.s2Start + 0.42);
  const freezePush = seg(t, T.freezeStart, T.freezeEnd);
  const clickKick = seg(t, T.clickAt, T.clickAt + 0.35);
  const exitP = seg(t, T.s2End - 0.28, T.s2End);

  const zoom =
    lerp(1.16, 1.0, eo(enterP)) +
    ss(freezePush) * 0.045 -
    eo(clickKick) * 0.045 +
    ei(exitP) * 0.08;

  const cam = E.camera({ x: W / 2, y: H / 2, zoom });
  E.bg(g, { lift: 0.85, cool: 0.75 });
  E.grid(g, { ox: W / 2, oy: H / 2, scale: cam.zoom, alpha: 0.8 });

  const stageAlpha = 1 - ei(exitP);
  cam.apply(g, 0);
  g.save();
  g.globalAlpha = stageAlpha;

  // Main SnapClone Web Workspace Card
  const cw = 1140;
  const resultOpen = eo(seg(t, T.clickAt + 0.04, T.resultReady + 0.12));
  const ch = lerp(176, 512, resultOpen);
  const cx = W / 2 - cw / 2;
  const cy = lerp(455, 290, resultOpen);

  // Subtle amber aura after click
  if (resultOpen > 0) {
    E.glow(g, W / 2, cy + ch * 0.5, 520, ACCENT, 0.08 * resultOpen);
  }

  // Outer panel
  const popS = lerp(0.92, 1.0, back(enterP, 1.25));
  g.save();
  g.translate(W / 2, cy + ch / 2);
  g.scale(popS, popS);
  g.translate(-W / 2, -(cy + ch / 2));

  E.panel(g, cx, cy, cw, ch, { r: 22, fill: PAL.surf, shadow: 1 });

  // Mini header strip inside card (no OS traffic lights — clean brand glyph + domain)
  drawSnapCloneMark(g, cx + 38, cy + 34, 28, { glowAmt: 0.15 });
  g.font = uiFont(17, 700);
  g.fillStyle = PAL.text;
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillText('SnapClone', cx + 62, cy + 34);

  g.font = monoFont(14, 500);
  g.fillStyle = PAL.mute;
  g.fillText('snapclone.framesecond.uk', cx + 174, cy + 35);

  // Mode pills on right of card header (neutral active state so accent stays reserved for CTA)
  drawPill(g, cx + cw - 270, cy + 18, 118, 32, '原画视频', { active: false, fill: PAL.surf3, textColor: PAL.text, px: 14 });
  drawPill(g, cx + cw - 142, cy + 18, 118, 32, '提取字幕', { active: false, fill: PAL.surf2, textColor: PAL.dim, px: 14 });

  // Input bar row
  const ix = cx + 28, iy = cy + 78, iw = cw - 56, ih = 68;
  E.panel(g, ix, iy, iw, ih, { r: 14, fill: PAL.surf2, shadow: 0.2 });

  // Typed URL text + blinking caret
  const typeP = clamp(seg(t, T.typeStart, T.typeEnd));
  const chars = Math.floor(typeP * SAMPLE_URL.length);
  const shownUrl = SAMPLE_URL.slice(0, chars);

  g.font = monoFont(22, 500);
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  if (chars === 0) {
    g.fillStyle = PAL.mute;
    g.fillText('粘贴视频或音频链接...', ix + 24, iy + ih / 2 + 1);
  } else {
    g.fillStyle = PAL.text;
    g.fillText(shownUrl, ix + 24, iy + ih / 2 + 1);
  }

  // Caret (blinks before freeze, stays solid during typing/wind-up)
  const textW = chars > 0 ? g.measureText(shownUrl).width : 0;
  if (t < T.freezeStart) {
    const blinkOn = chars > 0 || Math.floor(t * 2) % 2 === 0;
    E.caret(g, ix + 28 + textW, iy + ih / 2, 28, { on: blinkOn, glow: 0.7 });
  }

  // Amber CTA button "解析" with anticipation & press squash
  const bx = ix + iw - 156, by = iy + 10, bw = 144, bh = 48;
  let btnScale = 1.0;
  let btnGlow = 0.25;
  if (t >= T.freezeStart && t < T.clickAt) {
    // 8-frame anticipation wind-up
    const wP = ei(seg(t, T.freezeStart, T.clickAt));
    btnScale = lerp(1.0, 1.07, wP);
    btnGlow = lerp(0.25, 0.75, wP);
  } else if (t >= T.clickAt && t < T.clickAt + 0.10) {
    // 2-frame contact press
    btnScale = 0.91;
    btnGlow = 0.9;
  } else if (t >= T.clickAt + 0.10 && t < T.clickAt + 0.45) {
    btnScale = lerp(0.91, 1.0, spring(seg(t, T.clickAt + 0.10, T.clickAt + 0.45), 14, 0.55));
  }

  g.save();
  g.translate(bx + bw / 2, by + bh / 2);
  g.scale(btnScale, btnScale);
  g.translate(-(bx + bw / 2), -(by + bh / 2));
  const parseActive = t < T.resultReady;
  drawPill(g, bx, by, bw, bh, parseActive ? '解析' : '已解析', {
    active: parseActive,
    fill: PAL.surf3,
    textColor: PAL.dim,
    px: 20,
    glow: parseActive,
  });
  g.restore();

  // Animated pointer / cursor clicking the button during wind-up -> click
  if (t >= T.freezeStart - 0.15 && t < T.clickAt + 0.5) {
    const moveP = eo(seg(t, T.freezeStart - 0.15, T.freezeStart + 0.18));
    const curX = lerp(ix + 28 + textW + 40, bx + bw / 2 + 10, moveP);
    const curY = lerp(iy + ih / 2 + 24, by + bh / 2 + 6, moveP);
    const fadeCur = 1 - ei(seg(t, T.clickAt + 0.2, T.clickAt + 0.5));
    g.save();
    g.globalAlpha *= fadeCur;
    // Crisp dark-keynote cursor chevron
    g.translate(curX, curY);
    if (t >= T.clickAt && t < T.clickAt + 0.10) g.scale(0.86, 0.86);
    g.beginPath();
    g.moveTo(0, 0); g.lineTo(0, 26); g.lineTo(7, 20); g.lineTo(13, 30); g.lineTo(17, 28); g.lineTo(11, 18); g.lineTo(20, 18);
    g.closePath();
    g.fillStyle = PAL.text;
    g.shadowColor = 'rgba(0,0,0,0.6)';
    g.shadowBlur = 10;
    g.fill();
    g.strokeStyle = '#0A0B0F';
    g.lineWidth = 1.5;
    g.stroke();
    g.restore();
  }

  // Click shockwave ring
  if (t >= T.clickAt && t < T.clickAt + 0.55) {
    const rp = eo(seg(t, T.clickAt, T.clickAt + 0.55));
    g.save();
    g.strokeStyle = E.rgba(ACCENT, (1 - rp) * 0.7);
    g.lineWidth = 2.5 * (1 - rp) + 0.5;
    g.beginPath();
    g.arc(bx + bw / 2, by + bh / 2, 16 + rp * 110, 0, TAU);
    g.stroke();
    g.restore();
  }

  // Result Area (snaps open below input bar on Beat 9)
  if (resultOpen > 0.02) {
    g.save();
    g.beginPath();
    E.rr(g, cx + 2, cy + 160, cw - 4, ch - 164, 18);
    g.clip();
    g.globalAlpha *= clamp(resultOpen * 1.4);

    const rx = cx + 28, ry = cy + 178, rw = cw - 56, rh = 302;
    E.panel(g, rx, ry, rw, rh, { r: 16, fill: PAL.surf2, shadow: 0.3 });

    // Procedural 16:9 thumbnail (left)
    const tx = rx + 24, ty = ry + 26, tw = 440, th = 248;
    E.photo(g, tx, ty, tw, th, 7, { r: 12 });
    // Duration badge on thumbnail
    drawPill(g, tx + tw - 86, ty + th - 38, 72, 26, '04:18', { fill: 'rgba(10,11,15,0.82)', textColor: PAL.text, px: 13, mono: true });
    // 4K HDR tag on top-left of thumbnail (cool dark translucent pill)
    drawPill(g, tx + 14, ty + 14, 96, 28, '4K HDR', { fill: 'rgba(10,11,15,0.82)', textColor: PAL.text, px: 13, mono: true });

    // Metadata & Download controls (right)
    const mx = tx + tw + 34, my = ry + 34;
    g.font = monoFont(14, 600);
    g.fillStyle = ACCENT;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText('YOUTUBE  ·  ORIGINAL STREAM', mx, my + 8);

    g.font = uiFont(30, 700);
    g.fillStyle = PAL.text;
    g.fillText('东京雨夜漫步 4K 原画流', mx, my + 52);

    // Format badges
    drawPill(g, mx, my + 86, 152, 34, '2160P · 60fps', { fill: PAL.surf3, textColor: PAL.text, px: 14, mono: true });
    drawPill(g, mx + 164, my + 86, 180, 34, 'FFmpeg 无损合流', { fill: PAL.surf3, textColor: PAL.text, px: 14 });
    drawPill(g, mx + 356, my + 86, 98, 34, 'MP4', { fill: PAL.surf3, textColor: PAL.dim, px: 14, mono: true });

    // Merge progress bar -> completed
    const mergeP = eo(seg(t, T.clickAt + 0.25, T.resultReady + 0.55));
    const py = my + 148, pw = 516;
    g.fillStyle = 'rgba(255,255,255,0.07)';
    E.rr(g, mx, py, pw, 8, 4);
    g.fill();
    g.fillStyle = ACCENT;
    E.rr(g, mx, py, Math.max(8, pw * mergeP), 8, 4);
    g.fill();

    // Status + Download CTA
    const ready = mergeP > 0.96;
    g.font = monoFont(15, 500);
    g.fillStyle = ready ? ACCENT : PAL.dim;
    g.fillText(ready ? '✓ 已就绪 · 音画无损封装' : `MERGING  ${Math.round(mergeP * 100)}%`, mx, py + 28);

    drawPill(g, mx, py + 52, 210, 48, '下载原画视频', { active: true, px: 18, glow: ready });
    drawPill(g, mx + 224, py + 52, 146, 48, '下载封面', { fill: PAL.surf3, textColor: PAL.text, px: 17 });

    g.restore();
  }

  g.restore(); // popS
  g.restore(); // stageAlpha
  g.setTransform(1, 0, 0, 1, 0, 0);

  // Screen-space crisp headline
  drawHeadline(g, '一链解析原画', '01  ·  ORIGINAL MEDIA', t, T.s2Start + 0.08, T.s2End - 0.04);
  E.vignette(g, 0.55);
}

// ───────────────────────── SHOT 3: Subtitle Extractor + Light Reveal ─────────────────────────
const SUB_CUES = [
  { tc: '00:01', txt: '自动识别平台，支持千余主流站点。' },
  { tc: '00:04', txt: '保留原始画质与音画同步无损合流。' },
  { tc: '00:08', txt: '一键导出多格式文字稿与时间轴字幕。' },
];

function drawShot3(g, t) {
  const enterP = seg(t, T.s3Start, T.s3Start + 0.40);
  const trackP = ss(seg(t, T.s3Start + 0.3, T.s3End - 0.3));
  const exitP = seg(t, T.s3End - 0.28, T.s3End);

  // Slow lateral camera track left -> right
  const panX = lerp(-28, 28, trackP);
  const zoom = lerp(1.06, 1.0, eo(enterP)) + ei(exitP) * 0.06;
  const cam = E.camera({ x: W / 2 + panX, y: H / 2, zoom });

  E.bg(g, { lift: 0.85, cool: 0.8 });
  E.grid(g, { ox: W / 2 - panX, oy: H / 2, scale: cam.zoom, alpha: 0.8 });

  const stageAlpha = 1 - ei(exitP);
  cam.apply(g, 0);
  g.save();
  g.globalAlpha = stageAlpha;

  // Render the Subtitle Extractor panel onto an offscreen canvas so lightReveal sweeps cleanly across it
  const cw = 1140, ch = 530;
  const cx = W / 2 - cw / 2, cy = 278;

  const [offC, og] = E.buf('subPanel', cw + 40, ch + 40);
  og.clearRect(0, 0, offC.width, offC.height);
  const ox = 20, oy = 20;

  E.panel(og, ox, oy, cw, ch, { r: 22, fill: PAL.surf, shadow: 0.6 });

  // Card header
  drawSnapCloneMark(og, ox + 38, oy + 34, 28, { glowAmt: 0.12 });
  og.font = uiFont(17, 700);
  og.fillStyle = PAL.text;
  og.textAlign = 'left';
  og.textBaseline = 'middle';
  og.fillText('SnapClone', ox + 62, oy + 34);

  // Mode pills — "提取字幕" active in neutral raised surface so amber stays focused on export CTA
  drawPill(og, ox + cw - 270, oy + 18, 118, 32, '原画视频', { active: false, fill: PAL.surf2, textColor: PAL.dim, px: 14 });
  drawPill(og, ox + cw - 142, oy + 18, 118, 32, '提取字幕', { active: false, fill: PAL.surf3, textColor: PAL.text, px: 14 });

  // View mode segmented tabs
  drawPill(og, ox + 30, oy + 82, 112, 36, '时间戳', { active: false, fill: PAL.surf3, textColor: PAL.text, px: 15 });
  drawPill(og, ox + 152, oy + 82, 112, 36, '文字稿', { fill: PAL.surf2, textColor: PAL.dim, px: 15 });
  drawPill(og, ox + 274, oy + 82, 112, 36, '逐句', { fill: PAL.surf2, textColor: PAL.dim, px: 15 });

  // Track badge
  og.font = monoFont(14, 500);
  og.fillStyle = PAL.dim;
  og.textAlign = 'right';
  og.fillText('AI + OFFICIAL TRACKS  ·  ZH / EN', ox + cw - 34, oy + 100);

  // Subtitle Cue Rows
  SUB_CUES.forEach((cue, i) => {
    const ry = oy + 144 + i * 86;
    E.panel(og, ox + 30, ry, cw - 60, 70, { r: 14, fill: PAL.surf2, shadow: 0.15 });

    // Timecode pill
    drawPill(og, ox + 48, ry + 18, 86, 34, cue.tc, { fill: PAL.surf3, textColor: ACCENT, px: 15, mono: true });

    // Transcript line
    og.font = uiFont(24, 500);
    og.fillStyle = PAL.text;
    og.textAlign = 'left';
    og.textBaseline = 'middle';
    og.fillText(cue.txt, ox + 154, ry + 36);
  });

  // Bottom Export Bar
  const ey = oy + 426;
  const srtLocked = t >= T.srtLockAt;
  const srtBounce = srtLocked ? lerp(0.92, 1.0, spring(seg(t, T.srtLockAt, T.srtLockAt + 0.35), 14, 0.55)) : 1.0;

  og.font = monoFont(15, 600);
  og.fillStyle = PAL.dim;
  og.textAlign = 'left';
  og.fillText('EXPORT FORMAT', ox + 36, ey + 26);

  // SRT / VTT / TXT pills
  og.save();
  og.translate(ox + 230, ey + 26);
  og.scale(srtBounce, srtBounce);
  og.translate(-(ox + 230), -(ey + 26));
  drawPill(og, ox + 182, ey + 4, 96, 44, '.SRT', { active: false, fill: srtLocked ? PAL.surf3 : PAL.surf2, textColor: srtLocked ? ACCENT : PAL.text, px: 16, mono: true });
  og.restore();

  drawPill(og, ox + 290, ey + 4, 96, 44, '.VTT', { fill: PAL.surf2, textColor: PAL.dim, px: 16, mono: true });
  drawPill(og, ox + 398, ey + 4, 96, 44, '.TXT', { fill: PAL.surf2, textColor: PAL.dim, px: 16, mono: true });

  drawPill(og, ox + cw - 230, ey + 4, 200, 44, srtLocked ? '✓ 已导出 SRT' : '导出字幕文件', {
    active: srtLocked,
    fill: PAL.surf3,
    textColor: PAL.text,
    px: 17,
    glow: srtLocked,
  });

  // Apply light-sweep reveal across the rendered subtitle panel
  const sweepP = clamp(seg(t, T.subSweepStart, T.subSweepEnd));
  const expandS = lerp(0.93, 1.0, back(enterP, 1.2));
  g.save();
  g.translate(W / 2, cy + ch / 2);
  g.scale(expandS, expandS);
  g.translate(-W / 2, -(cy + ch / 2));

  if (t < T.subSweepEnd + 0.15) {
    E.lightReveal(g, offC, cx - 20, cy - 20, offC.width, offC.height, sweepP, {
      base: 0.24,
      soft: 340,
      band: 140,
      glint: 0.18, // <= 20% per STYLE.md
      angle: 0.42,
    });
  } else {
    g.drawImage(offC, cx - 20, cy - 20);
  }
  g.restore();

  g.restore(); // stageAlpha
  g.setTransform(1, 0, 0, 1, 0, 0);

  drawHeadline(g, '一键提取字幕', '02  ·  SUBTITLE & TRANSCRIPT', t, T.s3Start + 0.08, T.s3End - 0.04);
  E.vignette(g, 0.55);
}

// ───────────────────────── SHOT 4: Signature Native Move (Type Streams -> Snap Grid -> ZIP) ─────────────────────────
const BATCH_ITEMS = [
  { site: 'YouTube',  kind: 'VIDEO', col: '#7E95FF', name: '4K_HDR_01.mp4' },
  { site: 'Bilibili', kind: 'VIDEO', col: '#7E95FF', name: 'BV1SmT96s.mp4' },
  { site: 'TikTok',   kind: 'VIDEO', col: '#7E95FF', name: 'coast_clip.mp4' },
  { site: 'X.com',    kind: 'VIDEO', col: '#7E95FF', name: 'launch_key.mp4' },
  { site: 'Bilibili', kind: 'AUDIO', col: '#C9D3E6', name: 'ost_192k.mp3' },
  { site: 'YouTube',  kind: 'AUDIO', col: '#C9D3E6', name: 'podcast_02.mp3' },
  { site: 'Threads',  kind: 'AUDIO', col: '#C9D3E6', name: 'voice_note.mp3' },
  { site: 'Vimeo',    kind: 'AUDIO', col: '#C9D3E6', name: 'score_mix.mp3' },
  { site: 'Instagram',kind: 'COVER', col: '#F2A65A', name: 'cover_01.jpg' },
  { site: 'YouTube',  kind: 'COVER', col: '#F2A65A', name: 'thumb_4k.jpg' },
  { site: 'Pinterest',kind: 'COVER', col: '#F2A65A', name: 'poster_hd.jpg' },
  { site: 'Reddit',   kind: 'COVER', col: '#F2A65A', name: 'frame_09.jpg' },
];

// Deterministic scattered spawn positions around the canvas
const SPAWN_POS = BATCH_ITEMS.map((_, i) => {
  const rng = mulberry(4201 + i * 97);
  const angle = (i / 12) * TAU + (rng() - 0.5) * 0.45;
  const rx = 560 + rng() * 190;
  const ry = 230 + rng() * 110;
  return {
    x: W / 2 + Math.cos(angle) * rx,
    y: 575 + Math.sin(angle) * ry,
    rot: (rng() - 0.5) * 0.22,
  };
});

// Clean 4x3 grid target slots (row 0 = VIDEO, row 1 = AUDIO, row 2 = COVER)
const GRID_COLS = 4, GRID_W = 248, GRID_H = 104, GAP_X = 24, GAP_Y = 24;
const GRID_X0 = W / 2 - (GRID_COLS * GRID_W + (GRID_COLS - 1) * GAP_X) / 2;
const GRID_Y0 = 372;
const GRID_SLOTS = BATCH_ITEMS.map((_, i) => {
  const col = i % GRID_COLS;
  const row = Math.floor(i / GRID_COLS);
  return {
    x: GRID_X0 + col * (GRID_W + GAP_X) + GRID_W / 2,
    y: GRID_Y0 + row * (GRID_H + GAP_Y) + GRID_H / 2,
    rot: 0,
  };
});

function drawBatchTile(g, item, x, y, w, h, rot, alpha) {
  g.save();
  g.globalAlpha *= alpha;
  g.translate(x, y);
  g.rotate(rot);
  E.panel(g, -w / 2, -h / 2, w, h, { r: 14, fill: PAL.surf2, shadow: 0.35, cheap: true });

  // Category indicator dot (desaturated secondary code in motion)
  g.fillStyle = item.col;
  g.beginPath();
  g.arc(-w / 2 + 22, -h / 2 + 28, 5, 0, TAU);
  g.fill();

  g.font = monoFont(13, 600);
  g.fillStyle = item.col;
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillText(`${item.kind} · ${item.site}`, -w / 2 + 36, -h / 2 + 28);

  g.font = monoFont(17, 500);
  g.fillStyle = PAL.text;
  g.fillText(item.name, -w / 2 + 20, 14);
  g.restore();
}

function drawShot4(g, t) {
  const pullP = ss(seg(t, T.s4Start, T.snapAt));
  const snapKick = eo(seg(t, T.snapAt, T.snapAt + 0.32));
  const zipP = eo(seg(t, T.zipAt, T.zipAt + 0.42));
  const exitP = seg(t, T.s4End - 0.25, T.s4End);

  // Top-down plan pull-back in log space, then crisp beat snap
  const zoom =
    lerp(1.14, 0.96, pullP) +
    snapKick * 0.04 +
    zipP * 0.04;

  const cam = E.camera({ x: W / 2, y: H / 2, zoom });
  E.bg(g, { lift: 0.85, cool: 0.9 });
  E.grid(g, { ox: W / 2, oy: H / 2, scale: cam.zoom, alpha: 0.95 });

  cam.apply(g, 0);
  g.save();

  // Put-away squash on exit (into Shot 5 breath)
  if (exitP > 0) {
    const sy = Math.max(0.01, 1 - ei(exitP));
    const sx = lerp(1.0, 0.12, ei(exitP));
    g.translate(W / 2, 565);
    g.scale(sx, sy);
    g.translate(-W / 2, -565);
  }

  // Grid slot outlines illuminate right on Beat 25 (snapAt)
  const slotOutlineA = eo(seg(t, T.snapAt - 0.06, T.snapAt + 0.14)) * (1 - eo(seg(t, T.zipAt, T.zipAt + 0.25)));
  if (slotOutlineA > 0.01) {
    g.save();
    g.strokeStyle = E.rgba(ACCENT, 0.22 * slotOutlineA);
    g.lineWidth = 1.2;
    for (const s of GRID_SLOTS) {
      E.rr(g, s.x - GRID_W / 2, s.y - GRID_H / 2, GRID_W, GRID_H, 14);
      g.stroke();
    }
    g.restore();
  }

  // Draw the 12 batch tiles: Spawn -> Type Streams -> 4x3 Snap Grid -> Compress into ZIP
  const zipCenter = { x: W / 2, y: 565 };
  BATCH_ITEMS.forEach((item, i) => {
    const tSpawn = T.spawnStart + i * T.spawnStep;
    if (t < tSpawn) return;

    const spawnP = eo(seg(t, tSpawn, tSpawn + 0.22));
    const from = SPAWN_POS[i];
    const to = GRID_SLOTS[i];

    // Curved Type Stream flight on Beat 25
    const rowDelay = Math.floor(i / 4) * 0.04;
    const flyP = clamp(seg(t, T.snapAt + rowDelay, T.snapAt + rowDelay + 0.42));

    // Curved control point bends consistently by category row
    const bend = (Math.floor(i / 4) - 1) * 140;
    const ctrlX = (from.x + to.x) / 2 + bend * 0.4;
    const ctrlY = (from.y + to.y) / 2 - 110 + bend * 0.35;

    const quadPt = (u) => {
      const iu = 1 - u;
      return [
        iu * iu * from.x + 2 * iu * u * ctrlX + u * u * to.x,
        iu * iu * from.y + 2 * iu * u * ctrlY + u * u * to.y,
      ];
    };

    // Draw fading curved trail during flight
    if (flyP > 0.02 && flyP < 0.98) {
      const pts = [];
      const u0 = Math.max(0, flyP - 0.35);
      for (let k = 0; k <= 10; k++) {
        pts.push(quadPt(lerp(u0, flyP, k / 10)));
      }
      E.trail(g, pts, { color: item.col, width: 4.5 });
    }

    let x, y, rot, scale = lerp(0.84, 1.0, back(spawnP, 1.3));
    let alpha = spawnP;

    if (flyP <= 0) {
      x = from.x;
      y = from.y - (1 - spawnP) * 24;
      rot = from.rot;
    } else if (t < T.zipAt) {
      const e = back(flyP, 1.15);
      const [qx, qy] = quadPt(clamp(e, 0, 1.04));
      x = qx;
      y = qy;
      rot = lerp(from.rot, 0, eo(flyP));
    } else {
      // Compress smoothly into central ZIP package on Beat 27
      const zc = ei(seg(t, T.zipAt, T.zipAt + 0.32));
      x = lerp(to.x, zipCenter.x, zc);
      y = lerp(to.y, zipCenter.y, zc);
      rot = 0;
      scale = lerp(1.0, 0.35, zc);
      alpha = 1 - zc;
    }

    if (alpha > 0.01) {
      drawBatchTile(g, item, x, y, GRID_W * scale, GRID_H * scale, rot, alpha);
    }
  });

  // Central ZIP Package Card (pops in on Beat 27 as tiles compress)
  if (t >= T.zipAt + 0.14) {
    const zp = back(seg(t, T.zipAt + 0.14, T.zipAt + 0.52), 1.3);
    const zw = 640, zh = 240;
    const zx = W / 2 - zw / 2, zy = 565 - zh / 2;

    E.glow(g, W / 2, 565, 360, ACCENT, 0.16 * clamp(zp));

    g.save();
    g.translate(W / 2, 565);
    g.scale(zp, zp);
    g.translate(-W / 2, -565);

    E.panel(g, zx, zy, zw, zh, { r: 22, fill: PAL.surf, shadow: 1 });
    // Accent rim glow
    g.strokeStyle = E.rgba(ACCENT, 0.45);
    g.lineWidth = 1.5;
    E.rr(g, zx + 0.75, zy + 0.75, zw - 1.5, zh - 1.5, 22);
    g.stroke();

    // Amber ZIP icon badge
    drawPill(g, zx + 36, zy + 36, 92, 42, 'ZIP', { active: true, px: 20, mono: true, glow: true });

    g.font = monoFont(24, 600);
    g.fillStyle = PAL.text;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText('SnapClone_Batch.zip', zx + 148, zy + 57);

    // 12 / 12 progress bar
    const fillP = eo(seg(t, T.zipAt + 0.25, T.zipAt + 0.75));
    g.fillStyle = 'rgba(255,255,255,0.08)';
    E.rr(g, zx + 36, zy + 114, zw - 72, 10, 5);
    g.fill();
    g.fillStyle = ACCENT;
    E.rr(g, zx + 36, zy + 114, Math.max(10, (zw - 72) * fillP), 10, 5);
    g.fill();

    // Stats row
    g.font = monoFont(17, 500);
    g.fillStyle = PAL.dim;
    g.fillText('4 VIDEO  ·  4 AUDIO  ·  4 COVER', zx + 36, zy + 162);

    g.font = uiFont(18, 700);
    g.fillStyle = ACCENT;
    g.textAlign = 'right';
    g.fillText('✓ 12 / 12 打包完成', zx + zw - 36, zy + 162);

    g.restore();
  }

  g.restore();
  g.setTransform(1, 0, 0, 1, 0, 0);

  drawHeadline(g, '批量打包下载', '03  ·  MULTI-LINK BATCH ZIP', t, T.s4Start + 0.08, T.s4End - 0.04);
  E.vignette(g, 0.55);
}

// ───────────────────────── SHOT 5: Breath -> Light-Sweep Brand End Card ─────────────────────────
function drawShot5(g, t) {
  E.bg(g, { lift: 0.85, cool: 0.85 });
  E.grid(g, { ox: W / 2, oy: H / 2, scale: 1.0, alpha: 0.75 });

  // Brief near-silence breath (15.0 - 15.4 s): single luminous amber dot pulsing gently at center
  if (t < T.endSweepStart) {
    const bp = seg(t, T.breathStart, T.endSweepStart);
    const r = lerp(5, 3, ss(bp));
    E.glow(g, W / 2, H / 2, 110, ACCENT, 0.18 * (1 - bp * 0.4));
    g.fillStyle = ACCENT;
    g.beginPath();
    g.arc(W / 2, H / 2, r, 0, TAU);
    g.fill();
    E.vignette(g, 0.58);
    return;
  }

  const sweepP = clamp(seg(t, T.endSweepStart, T.endSweepEnd));
  const settleP = eo(seg(t, T.endSweepStart, T.endSweepEnd + 0.4));
  const rotY = lerp(-0.14, 0, settleP); // Subtle -8 deg -> 0 deg presentation turn

  // Render hero end card onto offscreen buffer (opaque card) -> perspective + light reveal
  const cw = 920, ch = 480;
  const [cardC, cg] = E.buf('endCard', cw, ch);
  cg.clearRect(0, 0, cw, ch);

  E.panel(cg, 16, 16, cw - 32, ch - 32, { r: 28, fill: PAL.surf, shadow: 0.8 });

  // SnapClone Brand Emblem
  drawSnapCloneMark(cg, cw / 2, 132, 118, { glowAmt: 0.35 });

  // Wordmark
  cg.font = dispFont(74, 700);
  cg.fillStyle = PAL.text;
  cg.textAlign = 'center';
  cg.textBaseline = 'middle';
  cg.fillText('SnapClone', cw / 2, 246);

  // URL Pill in amber-gold
  drawPill(cg, cw / 2 - 224, 298, 448, 56, 'snapclone.framesecond.uk', {
    active: true,
    px: 23,
    mono: true,
    glow: true,
  });

  // Ecosystem line
  cg.font = monoFont(18, 500);
  cg.fillStyle = PAL.dim;
  cg.fillText('WEB  ·  DESKTOP  ·  BROWSER EXTENSION', cw / 2, 404);

  // Perspective projection onto intermediate buffer, then screen-space lightReveal (avoids semi-transparent slice seams per STYLE.md §9)
  const [perspC, pg] = E.buf('endPersp', cw + 80, ch + 80);
  pg.clearRect(0, 0, perspC.width, perspC.height);
  if (Math.abs(rotY) > 0.002) {
    E.perspective(pg, cardC, perspC.width / 2, perspC.height / 2, cw, ch, rotY, { slices: 96, dist: 2.6 });
  } else {
    pg.drawImage(cardC, 40, 40);
  }

  // Soft amber stage halo behind card
  E.glow(g, W / 2, H / 2, 540, ACCENT, 0.13 * settleP);

  const dx = W / 2 - perspC.width / 2;
  const dy = H / 2 - perspC.height / 2;
  if (t < T.endSweepEnd + 0.15) {
    E.lightReveal(g, perspC, dx, dy, perspC.width, perspC.height, sweepP, {
      base: 0.08,
      soft: 360,
      band: 150,
      glint: 0.18, // <= 20%
      angle: 0.48,
    });
  } else {
    g.drawImage(perspC, dx, dy);
  }

  E.vignette(g, 0.56);
}

// ───────────────────────── Master Render & Exports ─────────────────────────
export function render(g, t) {
  const time = clamp(t, 0, DUR);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, W, H);

  if (time < T.s2Start) {
    drawShot1(g, time);
  } else if (time < T.s3Start) {
    drawShot2(g, time);
  } else if (time < T.s4Start) {
    drawShot3(g, time);
  } else if (time < T.breathStart) {
    drawShot4(g, time);
  } else {
    drawShot5(g, time);
  }
}

// Visible text registry for readcheck.mjs (full text reported from first visible frame)
export function textsAt(t) {
  const list = [];
  if (t >= 0.0 && t <= 2.25) {
    list.push({ id: 'hero_num', text: '1000+', x0: 560, y0: 360, x1: 1360, y1: 640 });
  }
  if (t >= 0.72 && t <= 2.25) {
    list.push({ id: 'hero_sub', text: 'PLATFORMS · ONE LINK', x0: 700, y0: 680, x1: 1220, y1: 730, pass: true });
  }
  if (t >= T.s2Start + 0.12 && t <= T.s2End - 0.12) {
    list.push({ id: 'h_s2', text: '一链解析原画', x0: 660, y0: 125, x1: 1260, y1: 200 });
  }
  if (t >= T.s3Start + 0.12 && t <= T.s3End - 0.12) {
    list.push({ id: 'h_s3', text: '一键提取字幕', x0: 660, y0: 125, x1: 1260, y1: 200 });
  }
  if (t >= T.s4Start + 0.12 && t <= T.s4End - 0.12) {
    list.push({ id: 'h_s4', text: '批量打包下载', x0: 660, y0: 125, x1: 1260, y1: 200 });
  }
  if (t >= T.endSweepStart + 0.15 && t <= DUR) {
    list.push({ id: 'end_brand', text: 'SnapClone', x0: 720, y0: 470, x1: 1200, y1: 565 });
    list.push({ id: 'end_url', text: 'snapclone.framesecond.uk', x0: 736, y0: 598, x1: 1184, y1: 654 });
    list.push({ id: 'end_eco', text: 'WEB · DESKTOP · BROWSER EXTENSION', x0: 680, y0: 690, x1: 1240, y1: 730, pass: true });
  }
  return list;
}

export const EV = buildEvents();
export { DUR };
