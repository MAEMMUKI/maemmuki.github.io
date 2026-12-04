// Muse IA — Canción de referencia: saca BPM, tonalidad, acordes aproximados y energía de un audio que sube mochi.
import { detectKey, chordOf } from "./theory.js";
const tick = () => new Promise((r) => setTimeout(r));
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (-2 * Math.PI) / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let j = 0; j < len / 2; j++) { const k = i + j + len / 2, tr = re[k] * cr - im[k] * ci, ti = re[k] * ci + im[k] * cr; re[k] = re[i + j] - tr; im[k] = im[i + j] - ti; re[i + j] += tr; im[i + j] += ti; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } }
  }
}
const fmt = (s) => Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");

export async function analyzeRef(buf, { from = 0, to = Infinity, prog } = {}) {
  const sr = buf.sampleRate, k = Math.max(1, Math.round(sr / 11025)), sr2 = sr / k;
  const a = Math.max(0, Math.floor(from * sr)), b = Math.min(buf.length, Math.floor(Math.min(to, from + 480) * sr));
  const n = Math.floor((b - a) / k), x = new Float32Array(n), chs = [...Array(buf.numberOfChannels)].map((_, i) => buf.getChannelData(i));
  for (let i = 0; i < n; i++) { let s = 0; for (const c of chs) s += c[a + i * k]; x[i] = s / chs.length; }
  const N = 4096, H = 1024, F = Math.max(0, Math.floor((n - N) / H)), win = new Float32Array(N).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
  const chroma = [], flux = new Float32Array(F), rms = new Float32Array(F), bass = [];
  let prev = null; const re = new Float32Array(N), im = new Float32Array(N);
  const binPc = [], lo = Math.ceil((55 * N) / sr2), hi = Math.floor((2000 * N) / sr2);
  for (let j = lo; j <= hi; j++) { const f = (j * sr2) / N; binPc[j] = ((Math.round(69 + 12 * Math.log2(f / 440)) % 12) + 12) % 12; }
  for (let f = 0; f < F; f++) {
    const o = f * H; let e = 0;
    for (let i = 0; i < N; i++) { re[i] = x[o + i] * win[i]; im[i] = 0; e += x[o + i] * x[o + i]; }
    rms[f] = Math.sqrt(e / N); fft(re, im);
    const mag = new Float32Array(hi + 1), c = Array(12).fill(0), bc = Array(12).fill(0);
    for (let j = 1; j <= hi; j++) mag[j] = Math.log1p(10 * Math.hypot(re[j], im[j]));
    for (let j = lo; j <= hi; j++) { c[binPc[j]] += mag[j]; if ((j * sr2) / N < 200) bc[binPc[j]] += mag[j]; }
    chroma.push(c); bass.push(bc);
    if (prev) { let s = 0; for (let j = 1; j <= hi; j++) s += Math.max(0, mag[j] - prev[j]); flux[f] = s; }
    prev = mag;
    if (f % 150 === 0) { prog && prog(f / F); await tick(); }
  }
  const hs = H / sr2;
  // BPM por autocorrelación del flujo espectral
  const mean = flux.reduce((s, v) => s + v, 0) / (F || 1); const on = flux.map((v) => Math.max(0, v - mean));
  let bpm = null, best = -1;
  for (let t = 60; t <= 190; t++) { const L = 60 / t / hs; let s = 0; for (let f = 0; f + 2 * L < F; f++) { const i = Math.round(f + L), j = Math.round(f + 2 * L); s += on[f] * (on[i] + 0.5 * on[j]); } s *= Math.exp(-0.5 * (Math.log2(t / 100) / 0.8) ** 2); if (s > best) { best = s; bpm = t; } }
  if (bpm) { const sc = (t) => { const L = 60 / t / hs; let s = 0; for (let m = 1; m <= 8; m++) for (let f = 0; f + m * L < F; f++) { const p = f + m * L, i = Math.floor(p), fr = p - i; s += on[f] * ((on[i] || 0) * (1 - fr) + (on[i + 1] || 0) * fr); } return s; }; let bb = bpm, bs = -1; for (let t = bpm - 2.5; t <= bpm + 2.5; t += 0.1) { const v = sc(t); if (v > bs) { bs = v; bb = t; } } bpm = Math.round(bb * 10) / 10; }
  // fase del tiempo 1: el desplazamiento con más energía de ataque cada negra
  const L = bpm ? 60 / bpm / hs : 0; let phase = 0, pb = -1;
  if (L) for (let p = 0; p < L; p++) { let s = 0; for (let f = p; f < F; f += L) s += on[Math.round(f)] || 0; if (s > pb) { pb = s; phase = p; } }
  const total = chroma.reduce((acc, c) => acc.map((v, i) => v + c[i]), Array(12).fill(0));
  const tm = Math.min(...total); const key = detectKey(total.map((v) => v - tm));
  // acordes y energía por compás (4 negras)
  const barF = 4 * L;
  const barsAt = (start) => { const out = []; let maxE = 0;
    if (L) for (let s = start, i = 0; s + barF <= F && i < 200; s += barF, i++) {
      const h = Array(12).fill(0), bh = Array(12).fill(0); let e = 0;
      for (let f = Math.round(s); f < Math.round(s + barF); f++) { for (let q = 0; q < 12; q++) { h[q] += chroma[f][q]; bh[q] += bass[f][q]; } e += rms[f]; }
      const mn = Math.min(...h), hh = h.map((v) => Math.max(0, v - mn - 0.15 * (Math.max(...h) - mn)));
      const bp = bh.indexOf(Math.max(...bh));
      const c = chordOf(hh, bp, key, true); e /= barF; maxE = Math.max(maxE, e);
      out.push({ t: from + s * hs, c: c ? c.name + (c.rn ? " (" + c.rn + ")" : "") : "?", e, sc: c ? c.sc : 0 });
    }
    out.maxE = maxE; return out; };
  let bars = [], bestSc = -1;
  for (let k = 0; k < 4; k++) { const st = phase + k * L - (k ? 4 * L : 0); const cand = barsAt(st < 0 ? st + 4 * L : st); const sc = cand.reduce((s, x) => s + x.sc, 0) / (cand.length || 1); if (sc > bestSc) { bestSc = sc; bars = cand; } }
  const maxE = bars.maxE || 0;
  const lvl = (e) => (e > maxE * 0.75 ? "fuerte" : e > maxE * 0.45 ? "media" : "suave");
  const parts = []; for (const bb of bars) { const l = lvl(bb.e), last = parts[parts.length - 1]; if (last && last.l === l) last.t1 = bb.t; else parts.push({ l, t0: bb.t, t1: bb.t }); }
  const seqC = []; for (const bb of bars) { const last = seqC[seqC.length - 1]; if (last && last.c === bb.c) last.n++; else seqC.push({ c: bb.c, n: 1, t: bb.t }); }
  const dur = (b - a) / sr;
  const text = [
    `Tramo analizado: ${fmt(from)} a ${fmt(from + dur)}.`,
    `Tempo aproximado: ${bpm || "?"} BPM (puede ser el doble o la mitad).`,
    `Tonalidad probable: ${key ? key.name + " (confianza " + key.conf + "), escala " + key.scaleNames : "?"}.`,
    `Acordes aproximados en orden (acorde × compases, empieza en): ${seqC.slice(0, 60).map((x) => `${x.c}×${x.n} @${fmt(x.t)}`).join(", ")}.`,
    `Energía por tramos: ${parts.map((p) => `${fmt(p.t0)}–${fmt(p.t1 + barF * hs)} ${p.l}`).join(", ")}.`,
    `Ojo: detección automática de un audio mezclado; los acordes pueden confundirse entre relativos (C y Am) o por la voz.`,
  ].join("\n");
  prog && prog(1);
  return { bpm, key, bars, text, dur };
}
