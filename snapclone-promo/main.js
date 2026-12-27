// main.js — Page entry point exposing window.READY, window.DUR, window.EV, window.render, window.TEXTS
import { render, textsAt, EV, DUR } from './film.js';

const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');

window.DUR = DUR;
window.EV = EV;
window.TEXTS = textsAt;
window.render = (t) => render(ctx, t);

async function boot() {
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
    // Force-load every custom face before setting READY
    await Promise.all([
      document.fonts.load("600 48px 'Inter'"),
      document.fonts.load("700 56px 'NotoSansSC'"),
      document.fonts.load("500 24px 'NotoSansSC'"),
      document.fonts.load("700 200px 'InterTight'"),
      document.fonts.load("500 22px 'JBMono'"),
    ]).catch(() => {});
  }
  window.render(0);
  window.READY = true;
}

boot();
