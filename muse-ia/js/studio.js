// Muse IA Estudio — fase 2: secuenciador tipo FL (pistas, piano roll, batería por pasos, audio, mezcla, exportar, tarareo a notas).
/* global Tone */
import { FxRack, INST_PRESETS } from "./effects.js";
import { INSTRUMENTS, INST_CATS, createInstrument } from "./instruments.js";
import { DrumKit, DRUM_ROWS, KITS, STYLES, patternFromStyle } from "./drums.js";
import { analyzeAudio, toSteps } from "./hum.js";
import { $, $$, esc, uid, noteName, ls, clamp, encodeWav, makeZip } from "./util.js";

const COLORS = ["#e5372a", "#0b7f86", "#f0b72f", "#7b5cd6", "#2f7fe0", "#d6457f", "#3a9d4a", "#c96a1b"];
const TOP = 96, LOW = 24, RH = 16, KEYW = 52, RUL = 20; // piano roll: Do7 arriba, Do1 abajo
const BLACK = new Set([1, 3, 6, 8, 10]);
let H; // ayudantes que pasa main.js
let P; // proyecto actual
let sel = null; // id de pista seleccionada (o "master")
const N = {}; // nodos de audio por pista
let masterRack = null, bus = null;
const undo = [], redo = [];
const ed = { mode: "draw", snap: 1, cw: 22, selNote: null, drag: null };
const play = { on: false, id: null, rec: false, open: {}, raf: 0 };
let preview = null; // proyecto real guardado mientras se escucha una idea de un mentor

// ---------- Proyecto ----------
function blankTrack(type, extra = {}) {
  const i = P ? P.tracks.length : 0;
  const base = { id: uid(), type, color: COLORS[i % COLORS.length], vol: -4, pan: 0, mute: false, solo: false, fx: [] };
  if (type === "inst") return { ...base, name: "Piano", inst: "piano", notes: [], ...extra };
  if (type === "drums") return { ...base, name: "Batería", kit: "808", style: "Vacío", pattern: patternFromStyle("Vacío"), ...extra };
  return { ...base, name: "Audio", takeId: null, start: 0, ...extra };
}
function demoProject() {
  P = { id: uid(), name: "Ejemplo: noche en la ciudad", bpm: 90, bars: 4, tracks: [], master: [] };
  const ch = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]]; // Am F C G
  const keys = blankTrack("inst", { name: "Acordes", inst: "epiano", notes: ch.flatMap((c, b) => c.map((p) => ({ p, s: b * 16, l: 14, v: 0.6 }))), fx: [{ type: "chorus", params: { wet: 0.35, depth: 0.4 }, on: true }, { type: "reverb", params: { decay: 2.5, wet: 0.3 }, on: true }] });
  P.tracks.push(keys);
  const bassRoot = [33, 29, 36, 31];
  const bass = blankTrack("inst", { name: "Bajo", inst: "bass-electric", notes: bassRoot.flatMap((r, b) => [{ p: r, s: b * 16, l: 6, v: 0.9 }, { p: r, s: b * 16 + 7, l: 3, v: 0.7 }, { p: r + 12, s: b * 16 + 10, l: 2, v: 0.7 }, { p: r, s: b * 16 + 12, l: 4, v: 0.8 }]) });
  P.tracks.push(bass);
  P.tracks.push(blankTrack("drums", { name: "Batería", kit: "acustica", style: "Boom bap", pattern: patternFromStyle("Boom bap") }));
  P.tracks.push(blankTrack("inst", { name: "Melodía", inst: "flute", notes: [[69, 0, 4], [72, 4, 2], [71, 6, 2], [69, 8, 6], [65, 16, 4], [67, 20, 4], [69, 24, 8], [64, 32, 4], [67, 36, 2], [69, 38, 2], [72, 40, 6], [71, 48, 4], [67, 52, 4], [69, 56, 8]].map(([p, s, l]) => ({ p, s, l, v: 0.75 })), fx: [{ type: "pingpong", params: { delayTime: 0.33, feedback: 0.3, wet: 0.2 }, on: true }, { type: "reverb", params: { decay: 3, wet: 0.35 }, on: true }] }));
  return P;
}
const total = () => P.bars * 16;
const T = (id) => P.tracks.find((t) => t.id === id);
function save() { if (preview) return; ls.set("proj-" + P.id, P); const list = ls.get("projects", []); const e = list.find((x) => x.id === P.id); if (e) e.name = P.name; else list.unshift({ id: P.id, name: P.name }); ls.set("projects", list); ls.set("projCur", P.id); }
function change(fn, { rebuild = false } = {}) {
  undo.push(JSON.stringify(P)); if (undo.length > 60) undo.shift(); redo.length = 0;
  fn(); save(); if (rebuild) syncNodes(); else applyMix(); render();
}
function doUndo(back = true) { const from = back ? undo : redo, to = back ? redo : undo; if (!from.length) return; to.push(JSON.stringify(P)); P = JSON.parse(from.pop()); save(); syncNodes(); render(); }

// ---------- Audio ----------
function ensureBus() { if (bus) return; masterRack = new FxRack(); masterRack.output.connect(H.master()); bus = masterRack.input; masterRack.load(P.master || []); masterRack.onParam = () => { P.master = masterRack.toJSON(); save(); }; masterRack.onChange = () => { masterRack.onParam(); if (sel === "master") renderInspector(); }; }
function makeNodes(t) {
  const vol = new Tone.Volume(t.vol), pan = new Tone.Panner(t.pan), rack = new FxRack();
  vol.connect(pan); pan.connect(rack.input); rack.output.connect(bus);
  rack.load(t.fx); rack.onParam = () => { const tt = T(t.id); if (!tt) return; tt.fx = rack.toJSON(); save(); };
  rack.onChange = () => { rack.onParam(); if (sel === t.id) renderInspector(); };
  const n = { type: t.type, vol, pan, rack, key: null };
  N[t.id] = n; setSource(t);
  return n;
}
function setSource(t) {
  const n = N[t.id]; const key = t.type === "inst" ? "i:" + t.inst : t.type === "drums" ? "d:" + t.kit : "a:" + t.takeId;
  if (n.key === key) return; n.key = key;
  if (n.src) { const old = n.src; setTimeout(() => { try { old.releaseAll?.(); old.dispose(); } catch (_) {} }, 800); n.src = null; }
  if (t.type === "inst") { const ins = createInstrument(t.inst, H.base); ins.synth.connect(n.vol); n.src = ins.synth; n.ready = ins.ready; }
  else if (t.type === "drums") { n.src = new DrumKit(t.kit).connect(n.vol); n.ready = Promise.resolve(); }
  else { n.src = null; n.ready = Promise.resolve(); if (t.takeId) { const tk = H.takes().find((x) => x.id === t.takeId); if (tk) n.ready = H.takeBuffer(tk).then((b) => { if (N[t.id] !== n) return; n.src = new Tone.Player(b).connect(n.vol); }); } }
}
function syncNodes() {
  if (!H.on()) return;
  ensureBus();
  for (const id of Object.keys(N)) if (!T(id)) { const n = N[id]; try { n.src && n.src.dispose(); n.rack.dispose(); n.vol.dispose(); n.pan.dispose(); } catch (_) {} delete N[id]; }
  for (const t of P.tracks) { if (!N[t.id]) makeNodes(t); else { setSource(t); const r = N[t.id].rack; if (JSON.stringify(r.toJSON()) !== JSON.stringify(t.fx)) { const cb = r.onChange; r.onChange = null; r.load(t.fx); r.onChange = cb; } } }
  if (masterRack && JSON.stringify(masterRack.toJSON()) !== JSON.stringify(P.master || [])) { const cb = masterRack.onChange; masterRack.onChange = null; masterRack.load(P.master || []); masterRack.onChange = cb; }
  applyMix();
}
function applyMix() {
  if (!H.on()) return;
  const solo = P.tracks.some((t) => t.solo);
  for (const t of P.tracks) { const n = N[t.id]; if (!n) continue; const audible = !t.mute && (!solo || t.solo); n.vol.volume.rampTo(audible ? t.vol : -Infinity, 0.03); n.pan.pan.rampTo(t.pan, 0.03); }
}
const sixteenth = () => 60 / P.bpm / 4;
const fmtS = (s) => Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
const freq = (p) => Tone.Frequency(p, "midi").toFrequency();

// ---------- Reproducción ----------
let index = {};
function reindex() { index = {}; for (const t of P.tracks) { if (t.type !== "inst") continue; const m = {}; for (const n of t.notes) (m[n.s] = m[n.s] || []).push(n); index[t.id] = m; } }
async function startPlay(opts = {}) {
  if (!(await H.powerOn())) return;
  syncNodes(); reindex();
  await Promise.all(Object.values(N).map((n) => n.ready));
  const tr = Tone.getTransport();
  tr.stop(); tr.cancel(); tr.bpm.value = P.bpm; tr.loop = opts.loop ?? true; tr.loopStart = 0; tr.loopEnd = P.bars + "m"; tr.position = 0;
  const ppq = tr.PPQ / 4;
  play.id = tr.scheduleRepeat((time) => {
    const step = Math.round(tr.getTicksAtTime(time) / ppq) % total(), sx = sixteenth();
    if (H.metro() && step % 4 === 0) H.click(time, step % 16 === 0);
    for (const t of P.tracks) {
      const n = N[t.id]; if (!n || !n.src) continue;
      if (t.type === "inst") { for (const no of (index[t.id] && index[t.id][step]) || []) { try { n.src.triggerAttackRelease(freq(no.p), no.l * sx * 0.98, time, no.v ?? 0.8); } catch (_) {} } }
      else if (t.type === "drums") { const s16 = step % 16; for (const r of DRUM_ROWS) { const v = t.pattern[r.k] && t.pattern[r.k][s16]; if (v) n.src.trigger(r.k, time, v); } }
      else if (t.type === "audio") { if (step === (t.start || 0) % total()) { try { n.src.stop(time); n.src.start(time); } catch (_) {} } else if (step === 0) { try { n.src.stop(time); } catch (_) {} } }
    }
  }, "16n");
  if (opts.onStep) opts.onStep(tr);
  tr.start(opts.at ?? "+0.05");
  play.on = true; updTransport(); playheadLoop();
}
function stopPlay() {
  if (vox.rec) { finishVox(); return; }
  const tr = Tone.getTransport();
  if (play.id != null) { tr.clear(play.id); play.id = null; }
  tr.stop(); play.on = false; cancelAnimationFrame(play.raf);
  for (const t of P.tracks) { const n = N[t.id]; if (!n || !n.src) continue; try { if (t.type === "audio") n.src.stop(); else n.src.releaseAll?.(); } catch (_) {} }
  setRec(false); updTransport(); drawPlayheads(-1);
  if (preview) { P = preview; preview = null; syncNodes(); render(); H.onPreview && H.onPreview(false); }
}
function curStep() { const tr = Tone.getTransport(); return (tr.ticks / (tr.PPQ / 4)) % total(); }
function playheadLoop() { const f = () => { if (!play.on) return; drawPlayheads(curStep()); play.raf = requestAnimationFrame(f); }; f(); }
function drawPlayheads(st) {
  const pct = st < 0 ? -1 : (st / total()) * 100;
  $$(".lane .ph").forEach((e) => { e.hidden = pct < 0; e.style.left = pct + "%"; });
  $("#posLbl").textContent = st < 0 ? "1.1" : `${Math.floor(st / 16) + 1}.${Math.floor((st % 16) / 4) + 1} · ${fmtS(st * sixteenth())}`;
  const t = T(sel);
  if (t && t.type === "inst") drawRoll(st); else if (t && t.type === "drums") $$("#dgrid .dc").forEach((c) => c.classList.toggle("now", st >= 0 && +c.dataset.s === Math.floor(st) % 16));
}
function setRec(on) { play.rec = on; $("#sRec").classList.toggle("on", on); }
function updTransport() { $("#sPlay").textContent = play.on ? "■ Parar" : "▶ Reproducir"; }

// ---------- Teclado en vivo (la pista seleccionada) ----------
export function noteOn(p, v) {
  const t = T(sel); if (!t || !H.on()) { H.powerOn(); return; }
  syncNodes(); const n = N[t.id]; if (!n || !n.src) return;
  if (t.type === "drums") { const wi = [0, 2, 4, 5, 7, 9, 11].indexOf(((p % 12) + 12) % 12), r = DRUM_ROWS[wi < 0 ? 7 : wi]; n.src.trigger(r.k, Tone.now(), v); if (play.on && play.rec) change(() => { t.pattern[r.k][Math.round(curStep()) % 16] = v > 0.7 ? 1 : 0.55; }); return; }
  if (t.type !== "inst") return;
  try { n.src.triggerAttack(freq(p), Tone.now(), v); } catch (_) {}
  if (play.on && play.rec) play.open[p] = { s: Math.round(curStep() / ed.snap) * ed.snap % total(), t0: Tone.now(), v };
}
export function noteOff(p) {
  const t = T(sel); if (!t || t.type !== "inst") return; const n = N[t.id];
  try { n && n.src && n.src.triggerRelease(freq(p), Tone.now()); } catch (_) {}
  const o = play.open[p]; if (!o) return; delete play.open[p];
  const l = Math.max(ed.snap, Math.round((Tone.now() - o.t0) / sixteenth() / ed.snap) * ed.snap);
  change(() => { t.notes = t.notes.filter((x) => !(x.s === o.s && x.p === p)); t.notes.push({ p, s: o.s, l, v: Math.round(o.v * 100) / 100 }); }); reindex();
}
export function kbLabel() { const t = T(sel); return t ? (t.type === "inst" ? (INSTRUMENTS.find((i) => i.id === t.inst) || {}).n : t.type === "drums" ? "Batería: Do bombo, Re caja, Mi palmas, Fa hi-hat, Sol abierto, La tom, Si aro, negras shaker" : "Pista de audio") : "Elige una pista"; }

// ---------- Render general ----------
function render() { renderTop(); renderTracks(); renderEditor(); renderInspector(); H.kbName(kbLabel()); }
function renderTop() {
  $("#pName").value = P.name; $("#pBpm").value = P.bpm; $("#pBars").value = P.bars; $("#pDur").textContent = "= " + fmtS(P.bars * 16 * sixteenth());
  $("#pList").innerHTML = ls.get("projects", []).map((x) => `<option value="${esc(x.id)}"${x.id === P.id ? " selected" : ""}>${esc(x.name)}</option>`).join("");
  $("#sUndo").disabled = !undo.length;
}
function laneHTML(t) {
  const tot = total(); let h = "";
  if (t.type === "inst") {
    const ps = t.notes.map((n) => n.p), lo = Math.min(...ps, 60) - 1, hi = Math.max(...ps, 61) + 1;
    h = t.notes.map((n) => `<i style="left:${(n.s / tot) * 100}%;width:${Math.max(0.4, (n.l / tot) * 100)}%;top:${((hi - n.p) / (hi - lo)) * 86 + 4}%"></i>`).join("");
  } else if (t.type === "drums") {
    for (let b = 0; b < P.bars; b++) DRUM_ROWS.forEach((r, ri) => (t.pattern[r.k] || []).forEach((v, s) => { if (v) h += `<i class="d" style="left:${((b * 16 + s) / tot) * 100}%;top:${8 + ri * 10}%"></i>`; }));
  } else {
    const tk = H.takes().find((x) => x.id === t.takeId);
    if (tk) h = `<b class="clip" style="left:${((t.start || 0) / tot) * 100}%;width:${Math.min(100, ((tk.dur / sixteenth()) / tot) * 100)}%">${esc(tk.name)}</b>`;
  }
  let bars = ""; for (let b = 1; b < P.bars; b++) bars += `<u style="left:${(b / P.bars) * 100}%"></u>`;
  return bars + h + `<span class="ph" hidden></span>`;
}
function renderTracks() {
  const el = $("#tracks");
  el.innerHTML = P.tracks.map((t) => `<div class="trk${t.id === sel ? " sel" : ""}" data-id="${t.id}" style="--tc:${t.color}">
    <div class="th"><button type="button" class="tn" data-a="sel"><b>${esc(t.name)}</b><small>${t.type === "inst" ? esc((INSTRUMENTS.find((i) => i.id === t.inst) || {}).n || "") : t.type === "drums" ? "Batería · " + esc(t.style || "") : "Audio"}</small></button>
    <button type="button" class="ms${t.mute ? " on" : ""}" data-a="mute" aria-pressed="${t.mute}" title="Silenciar">M</button><button type="button" class="ms so${t.solo ? " on" : ""}" data-a="solo" aria-pressed="${t.solo}" title="Solo">S</button></div>
    <div class="lane" data-a="sel">${laneHTML(t)}</div></div>`).join("") +
    `<div class="trk master${sel === "master" ? " sel" : ""}"><div class="th"><button type="button" class="tn" data-a="master"><b>Mezcla final</b><small>Efectos para todo</small></button></div><div class="lane add"><button class="btn" type="button" data-add="inst">+ Instrumento</button><button class="btn" type="button" data-add="drums">+ Batería</button><button class="btn" type="button" data-add="audio">+ Audio</button></div></div>`;
}

// ---------- Editor ----------
function renderEditor() {
  const t = T(sel);
  $("#rollWrap").hidden = !(t && t.type === "inst");
  $("#drumWrap").hidden = !(t && t.type === "drums");
  $("#audioWrap").hidden = !(t && t.type === "audio");
  $("#edEmpty").hidden = !!t;
  $("#edTitle").textContent = t ? t.name : sel === "master" ? "Mezcla final" : "Elige una pista";
  if (!t) return;
  if (t.type === "inst") {
    sizeRoll();
    if (ed.shown !== t.id) { ed.shown = t.id; const ps = t.notes.map((n) => n.p).sort((a, b) => a - b), mid = ps.length ? ps[ps.length >> 1] : 60, box = $("#roll"); box.scrollTop = Math.max(0, RUL + (TOP - mid) * RH - box.clientHeight / 2); box.scrollLeft = 0; }
    drawRoll(play.on ? curStep() : -1);
  }
  if (t.type === "drums") renderDrums(t);
  if (t.type === "audio") renderAudio(t);
}
// Piano roll en un canvas del tamaño de la vista (no del contenido): sirve en teléfonos.
function sizeRoll() {
  const box = $("#roll"), cv = $("#rollCv"), sp = $("#rollSp"), dpr = Math.min(2, devicePixelRatio || 1);
  const w = box.clientWidth, h = box.clientHeight;
  cv.style.width = w + "px"; cv.style.height = h + "px"; cv.style.marginBottom = -h + "px";
  cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  sp.style.width = KEYW + total() * ed.cw + "px"; sp.style.height = RUL + (TOP - LOW + 1) * RH + "px";
}
function col(name) { const e = $("#cp-" + name); return e ? getComputedStyle(e).color : "#888"; }
function drawRoll(st = -1) {
  const t = T(sel); if (!t || t.type !== "inst") return;
  const box = $("#roll"), cv = $("#rollCv"), c = cv.getContext("2d"), dpr = cv.width / Math.max(1, box.clientWidth);
  const sl = box.scrollLeft, stp = box.scrollTop, W = box.clientWidth, Hh = box.clientHeight, cw = ed.cw;
  c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, Hh);
  const line = col("line"), panel = col("panel"), panel2 = col("panel2"), ink = col("ink"), mute = col("mute"), bg = col("bg");
  const y = (p) => RUL + (TOP - p) * RH - stp, x = (s) => KEYW + s * cw - sl;
  // filas
  for (let p = TOP; p >= LOW; p--) { const yy = y(p); if (yy > Hh || yy + RH < RUL) continue; c.fillStyle = BLACK.has(p % 12) ? panel2 : bg; c.fillRect(KEYW, yy, W, RH); if (p % 12 === 0) { c.fillStyle = line; c.fillRect(KEYW, yy + RH - 1, W, 1); } }
  // columnas
  for (let s = 0; s <= total(); s++) { const xx = x(s); if (xx < KEYW || xx > W) continue; c.fillStyle = s % 16 === 0 ? mute : line; c.globalAlpha = s % 16 === 0 ? 0.7 : s % 4 === 0 ? 0.9 : 0.35; c.fillRect(xx, RUL, 1, Hh); }
  c.globalAlpha = 1;
  // notas
  for (const n of t.notes) {
    const xx = x(n.s), yy = y(n.p), ww = n.l * cw - 1; if (xx + ww < KEYW || xx > W || yy > Hh || yy + RH < RUL) continue;
    c.fillStyle = t.color; c.globalAlpha = 0.45 + 0.55 * (n.v ?? 0.8); c.fillRect(Math.max(KEYW, xx), yy + 1, ww - Math.max(0, KEYW - xx), RH - 2); c.globalAlpha = 1;
    if (n === ed.selNote) { c.strokeStyle = ink; c.lineWidth = 2; c.strokeRect(xx + 1, yy + 2, ww - 2, RH - 4); }
    c.fillStyle = "rgba(0,0,0,.25)"; c.fillRect(xx + ww - 4, yy + 3, 2, RH - 6);
  }
  // reproducción
  if (st >= 0) { c.fillStyle = "#e5372a"; c.fillRect(x(st), RUL, 2, Hh); }
  // regla de compases
  c.fillStyle = panel; c.fillRect(0, 0, W, RUL); c.fillStyle = ink; c.font = "600 12px Inter, sans-serif"; c.textBaseline = "middle";
  for (let b = 0; b < P.bars; b++) { const xx = x(b * 16); if (xx >= KEYW - 2 && xx < W) c.fillText(String(b + 1), xx + 4, RUL / 2); }
  // teclas
  for (let p = TOP; p >= LOW; p--) { const yy = y(p); if (yy > Hh || yy + RH < RUL) continue; const b = BLACK.has(p % 12); c.fillStyle = b ? "#1b171e" : "#fbfaf8"; c.fillRect(0, yy, KEYW - 2, RH - 1); if (p % 12 === 0) { c.fillStyle = "#6c6670"; c.fillText(noteName(p), 6, yy + RH / 2); } }
  c.fillStyle = panel; c.fillRect(0, 0, KEYW, RUL);
}
function rollHit(e) {
  const box = $("#roll"), r = box.getBoundingClientRect(), X = e.clientX - r.left + box.scrollLeft - KEYW, Y = e.clientY - r.top + box.scrollTop - RUL;
  const sf = X / ed.cw, p = TOP - Math.floor(Y / RH), t = T(sel);
  const note = t.notes.find((n) => n.p === p && sf >= n.s && sf < n.s + n.l);
  const edge = note && (n2 => (n2.s + n2.l) * ed.cw - X < 10)(note);
  return { sf, p, note, edge, onKeys: e.clientX - r.left < KEYW, onRuler: e.clientY - r.top < RUL };
}
function audition(t, p) { const n = N[t.id]; if (n && n.src) try { n.src.triggerAttackRelease(freq(p), 0.25, Tone.now(), 0.7); } catch (_) {} }
function bindRoll() {
  const cv = $("#rollCv"), box = $("#roll");
  box.addEventListener("scroll", () => drawRoll(play.on ? curStep() : -1));
  new ResizeObserver(() => { if (!$("#rollWrap").hidden) { sizeRoll(); drawRoll(); } }).observe(box);
  cv.addEventListener("pointerdown", async (e) => {
    const t = T(sel); if (!t) return; e.preventDefault();
    if (!H.on()) await H.powerOn(); syncNodes();
    const h = rollHit(e);
    if (h.onRuler) return;
    if (h.onKeys) { audition(t, h.p); return; }
    if (ed.mode === "pan") { ed.drag = { k: "pan", x: e.clientX, y: e.clientY, sl: box.scrollLeft, st: box.scrollTop }; cv.setPointerCapture(e.pointerId); return; }
    if (ed.mode === "erase") { if (h.note) change(() => { t.notes = t.notes.filter((n) => n !== h.note); }); reindex(); ed.drag = { k: "erase" }; cv.setPointerCapture(e.pointerId); return; }
    undo.push(JSON.stringify(P)); redo.length = 0;
    if (h.note) { ed.selNote = h.note; ed.drag = h.edge ? { k: "len", n: h.note } : { k: "move", n: h.note, ds: h.sf - h.note.s, p0: h.note.p }; audition(t, h.note.p); }
    else { const s = Math.floor(h.sf / ed.snap) * ed.snap; if (s < 0 || s >= total() || h.p < LOW || h.p > TOP) return; const n = { p: h.p, s, l: ed.snap, v: 0.8 }; t.notes.push(n); ed.selNote = n; ed.drag = { k: "len", n, fresh: true }; audition(t, h.p); }
    cv.setPointerCapture(e.pointerId); drawRoll();
  });
  cv.addEventListener("pointermove", (e) => {
    const d = ed.drag; if (!d) return; const t = T(sel);
    if (d.k === "pan") { box.scrollLeft = d.sl - (e.clientX - d.x); box.scrollTop = d.st - (e.clientY - d.y); return; }
    const h = rollHit(e);
    if (d.k === "erase") { if (h.note) { t.notes = t.notes.filter((n) => n !== h.note); drawRoll(); } return; }
    if (d.k === "len") { const end = Math.ceil(h.sf / ed.snap) * ed.snap; d.n.l = clamp(end - d.n.s, ed.snap, total() - d.n.s); d.moved = true; }
    if (d.k === "move") { const s = clamp(Math.round((h.sf - d.ds) / ed.snap) * ed.snap, 0, total() - d.n.l), p = clamp(h.p, LOW, TOP); if (p !== d.n.p) audition(t, p); d.n.s = s; d.n.p = p; d.moved = true; }
    drawRoll();
  });
  const end = () => { const d = ed.drag; ed.drag = null; if (!d || d.k === "pan") return; if (d.k === "move" && !d.moved) { /* solo seleccionar */ undo.pop(); } save(); reindex(); renderTracks(); renderTop(); };
  cv.addEventListener("pointerup", end); cv.addEventListener("pointercancel", end);
  window.addEventListener("keydown", (e) => {
    if (!$("#tab-estudio") || $("#tab-estudio").hidden || /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName || "")) return;
    if ((e.key === "Delete" || e.key === "Backspace") && ed.selNote) { const t = T(sel); e.preventDefault(); change(() => { t.notes = t.notes.filter((n) => n !== ed.selNote); }); ed.selNote = null; reindex(); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); doUndo(!e.shiftKey); }
    if (e.code === "Space") { e.preventDefault(); play.on ? stopPlay() : startPlay(); }
  });
}
function rollTool(fn) { const t = T(sel); if (!t || t.type !== "inst") return; change(() => fn(t)); reindex(); }

function renderDrums(t) {
  let h = `<div></div>`; for (let s = 0; s < 16; s++) h += `<div class="dn">${s % 4 === 0 ? s / 4 + 1 : ""}</div>`;
  for (const r of DRUM_ROWS) { h += `<button type="button" class="dl" data-row="${r.k}">${r.n}</button>`; for (let s = 0; s < 16; s++) { const v = (t.pattern[r.k] || [])[s] || 0; h += `<button type="button" class="dc${v ? (v > 0.7 ? " on" : " soft") : ""}${s % 4 === 0 ? " beat" : ""}" data-row="${r.k}" data-s="${s}" aria-label="${r.n} paso ${s + 1}"></button>`; } }
  $("#dgrid").innerHTML = h; $("#dgrid").style.setProperty("--tc", t.color);
  $("#dStyle").innerHTML = Object.keys(STYLES).map((k) => `<option${k === t.style ? " selected" : ""}>${esc(k)}</option>`).join("");
  $("#dKit").innerHTML = KITS.map(([k, n]) => `<option value="${k}"${k === t.kit ? " selected" : ""}>${esc(n)}</option>`).join("");
}
function renderAudio(t) {
  const takes = H.takes();
  $("#aTake").innerHTML = `<option value="">Elige una grabación…</option>` + takes.map((x) => `<option value="${esc(x.id)}"${x.id === t.takeId ? " selected" : ""}>${esc(x.name)}</option>`).join("");
  $("#aStart").max = total() - 1; $("#aStart").value = t.start || 0; $("#aStartL").textContent = `compás ${Math.floor((t.start || 0) / 16) + 1}, tiempo ${Math.floor(((t.start || 0) % 16) / 4) + 1}`;
  $("#aNote").textContent = takes.length ? "La grabación empieza a sonar en el punto que elijas y se repite con el loop." : "Todavía no tienes grabaciones. Graba en Voz o Instrumentos, o usa Tararear.";
}

// ---------- Inspector ----------
function instOptions(cur) { return INST_CATS.map((c) => `<optgroup label="${esc(c)}">${INSTRUMENTS.filter((i) => i.cat === c).map((i) => `<option value="${i.id}"${i.id === cur ? " selected" : ""}>${esc(i.n)}</option>`).join("")}</optgroup>`).join(""); }
function renderInspector() {
  const el = $("#insp"), t = T(sel);
  if (sel === "master") {
    el.innerHTML = `<h3>Mezcla final</h3><p class="hint">Estos efectos se aplican a toda la canción (por ejemplo un compresor suave y un poco de reverb).</p><div class="rack" id="sRack"></div>`;
    if (H.on()) { ensureBus(); H.renderRack(masterRack, $("#sRack"), "m"); } else $("#sRack").innerHTML = `<p class="empty">Enciende el audio para editar los efectos.</p>`;
    return;
  }
  if (!t) { el.innerHTML = `<p class="empty">Toca una pista para editarla.</p>`; return; }
  el.innerHTML = `<div class="ctl"><label for="tName">Nombre</label><input id="tName" class="txt" value="${esc(t.name)}" maxlength="40"></div>
    ${t.type === "inst" ? `<div class="ctl"><label for="tInst">Instrumento</label><select id="tInst">${instOptions(t.inst)}</select></div>` : ""}
    <div class="ctl"><label for="tVol">Volumen</label><input id="tVol" type="range" min="-40" max="6" step="1" value="${t.vol}" style="--v:${((t.vol + 40) / 46) * 100}%"><output>${t.vol} dB</output></div>
    <div class="ctl"><label for="tPan">Paneo</label><input id="tPan" type="range" min="-1" max="1" step="0.05" value="${t.pan}" style="--v:${((t.pan + 1) / 2) * 100}%"><output>${t.pan === 0 ? "Centro" : t.pan < 0 ? "Izq " + Math.round(-t.pan * 100) : "Der " + Math.round(t.pan * 100)}</output></div>
    <div class="chips" id="tPresets" style="margin-top:10px"></div>
    <div class="rack" id="sRack" style="margin-top:10px"></div>
    <div class="row2"><button class="btn" type="button" id="tDup">Duplicar pista</button><button class="btn" type="button" id="tDel">Borrar pista</button></div>`;
  $("#tPresets").innerHTML = INST_PRESETS.map((p, i) => `<button class="chip" type="button" data-p="${i}">${esc(p.n)}</button>`).join("");
  if (H.on()) { syncNodes(); H.renderRack(N[t.id].rack, $("#sRack"), "s"); } else $("#sRack").innerHTML = `<p class="empty">Enciende el audio para ver los efectos de esta pista.</p>`;
}
function bindInspector() {
  const el = $("#insp");
  el.addEventListener("change", (e) => {
    const t = T(sel); if (!t) return; const id = e.target.id;
    if (id === "tName") change(() => { t.name = e.target.value.trim().slice(0, 40) || t.name; });
    if (id === "tInst") { const def = INSTRUMENTS.find((i) => i.id === e.target.value); change(() => { if (t.name === (INSTRUMENTS.find((i) => i.id === t.inst) || {}).n || /^Piano$|^Instrumento/.test(t.name)) t.name = def.n; t.inst = def.id; if (!t.fx.length && def.fx) t.fx = def.fx.map(([type, params]) => ({ type, params, on: true })); }, { rebuild: true }); }
  });
  el.addEventListener("input", (e) => {
    const t = T(sel); if (!t) return; const id = e.target.id, v = +e.target.value;
    if (id === "tVol") { t.vol = v; e.target.nextElementSibling.textContent = v + " dB"; e.target.style.setProperty("--v", ((v + 40) / 46) * 100 + "%"); applyMix(); save(); }
    if (id === "tPan") { t.pan = v; e.target.nextElementSibling.textContent = v === 0 ? "Centro" : v < 0 ? "Izq " + Math.round(-v * 100) : "Der " + Math.round(v * 100); e.target.style.setProperty("--v", ((v + 1) / 2) * 100 + "%"); applyMix(); save(); }
  });
  el.addEventListener("click", async (e) => {
    const t = T(sel); if (!t) return;
    const pb = e.target.closest("[data-p]");
    if (pb && e.target.closest("#tPresets")) { if (!(await H.powerOn())) return; syncNodes(); N[t.id].rack.load(INST_PRESETS[+pb.dataset.p].fx.map(([type, params]) => ({ type, params, on: true }))); return; }
    if (e.target.id === "tDup") change(() => { const c = JSON.parse(JSON.stringify(t)); c.id = uid(); c.name = t.name + " (copia)"; P.tracks.splice(P.tracks.indexOf(t) + 1, 0, c); sel = c.id; }, { rebuild: true });
    if (e.target.id === "tDel") { const b = e.target; if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "¿Seguro? Toca otra vez"; setTimeout(() => { if (b.isConnected) { b.dataset.sure = ""; b.textContent = "Borrar pista"; } }, 3000); return; } change(() => { P.tracks = P.tracks.filter((x) => x !== t); sel = P.tracks[0] ? P.tracks[0].id : null; }, { rebuild: true }); }
  });
}

// ---------- Tararear → notas ----------
const hum = { buf: null, res: null, name: "" };
function humMsg(t) { $("#hMsg").textContent = t; }
async function humAnalyze(buf, name) {
  hum.buf = buf; hum.name = name; hum.res = null; $("#hGo").disabled = true;
  humMsg("Escuchando tu tarareo…");
  const res = await analyzeAudio(buf, (p) => humMsg(`Detectando notas… ${Math.round(p * 100)}%`));
  if (!res.notes.length) { humMsg("No encontré notas claras. Tararea más fuerte, cerca del micrófono y sin música de fondo (\"ta-ta\" o \"dum-dum\" funciona mejor que palabras)."); return; }
  hum.res = res; $("#hGo").disabled = false;
  const rng = res.notes.map((n) => n.p), lo = Math.min(...rng), hi = Math.max(...rng);
  $("#hBpmDet").textContent = res.bpm ? `el que detecté (${res.bpm} BPM)` : "el que detecté (no lo encontré)";
  humMsg(`Encontré ${res.notes.length} notas, de ${noteName(lo)} a ${noteName(hi)}${res.bpm ? `, a unos ${res.bpm} BPM` : ""}. Elige el instrumento y toca "Poner en el piano roll".`);
}
async function humFromFile(f) { if (!(await H.powerOn())) return; try { humMsg("Abriendo " + f.name + "…"); const b = await Tone.getContext().decodeAudioData(await f.arrayBuffer()); await humAnalyze(b, f.name.replace(/\.[^.]+$/, "")); } catch (_) { humMsg("No pude abrir ese archivo. Prueba con mp3, m4a, wav u ogg."); } }
async function humRecToggle() {
  if (!(await H.powerOn())) return;
  const b = $("#hRec");
  if (hum.mr) { hum.mr.stop(); return; }
  let stream; try { stream = await H.micStream(); } catch (_) { $("#hMicNote").hidden = false; return; }
  const chunks = [], mr = new MediaRecorder(stream);
  mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  mr.onstop = async () => { hum.mr = null; b.classList.remove("on"); b.lastElementChild.textContent = "Tararear ahora"; const blob = new Blob(chunks, { type: mr.mimeType }); try { const buf = await Tone.getContext().decodeAudioData(await blob.arrayBuffer()); await humAnalyze(buf, "Tarareo"); hum.blob = blob; } catch (_) { humMsg("No pude leer la grabación."); } };
  mr.start(); hum.mr = mr; b.classList.add("on"); b.lastElementChild.textContent = "Parar"; humMsg("Grabando… tararea tu idea y toca Parar.");
}
function humGo() {
  if (!hum.res) return;
  const inst = $("#hInst").value, useDet = $("#hBpm").value === "det" && hum.res.bpm, bpm = useDet ? hum.res.bpm : P.bpm;
  const notes = toSteps(hum.res, { bpm, quant: +$("#hQ").value, instId: inst, keepOctave: $("#hOct").value === "keep" });
  const def = INSTRUMENTS.find((i) => i.id === inst);
  change(() => {
    if (useDet) P.bpm = bpm;
    const need = Math.ceil((Math.max(...notes.map((n) => n.s + n.l)) + 1) / 16); if (need > P.bars) P.bars = Math.min(64, [2, 4, 8, 16, 32, 48, 64].find((b) => b >= need) || 64);
    const t = blankTrack("inst", { name: (hum.name === "Tarareo" ? "Tarareo" : hum.name.slice(0, 24)) + " → " + def.n, inst, notes: notes.filter((n) => n.s < P.bars * 16), fx: (def.fx || []).map(([type, params]) => ({ type, params, on: true })) });
    P.tracks.push(t); sel = t.id;
  }, { rebuild: true });
  $("#bpmApply").hidden = true; H.toast(`Listo: ${notes.length} notas en una pista nueva${useDet ? `, y el proyecto quedó a ${bpm} BPM` : ""}. Corrígelas en el piano roll.`, 5000);
  $("#humCard").hidden = true; reindex();
}

// ---------- Exportar ----------
async function renderMix() {
  const prev = Tone.getContext(), sx = sixteenth(), len = total() * sx + 3, tks = P.tracks.filter((t) => !t.mute && (!P.tracks.some((x) => x.solo) || t.solo));
  const bufs = {}; for (const t of tks) if (t.type === "audio" && t.takeId) { const tk = H.takes().find((x) => x.id === t.takeId); if (tk) bufs[t.id] = await H.takeBuffer(tk); }
  let out;
  try {
    out = await Tone.Offline(async (ctx) => {
      await H.loadWorklets(ctx);
      const mr = new FxRack(ctx); mr.load(P.master || []); const lim = new Tone.Limiter(-1).toDestination(); mr.output.connect(lim);
      const readies = [];
      for (const t of tks) {
        const vol = new Tone.Volume(t.vol), pan = new Tone.Panner(t.pan), rack = new FxRack(ctx); rack.load(t.fx); vol.connect(pan); pan.connect(rack.input); rack.output.connect(mr.input);
        readies.push(...rack.list.map((f) => f.node.ready).filter(Boolean));
        if (t.type === "inst") { const ins = createInstrument(t.inst, H.base); ins.synth.connect(vol); readies.push(ins.ready.then(() => { for (const n of t.notes) ins.synth.triggerAttackRelease(freq(n.p), n.l * sx * 0.98, n.s * sx, n.v ?? 0.8); })); }
        else if (t.type === "drums") { const kit = new DrumKit(t.kit).connect(vol); for (let b = 0; b < P.bars; b++) for (const r of DRUM_ROWS) (t.pattern[r.k] || []).forEach((v, s) => { if (v) kit.trigger(r.k, (b * 16 + s) * sx, v); }); }
        else if (bufs[t.id]) { const pl = new Tone.Player(bufs[t.id]).connect(vol); pl.start((t.start || 0) * sx); }
      }
      readies.push(...mr.list.map((f) => f.node.ready).filter(Boolean));
      await Promise.all(readies); await Tone.loaded();
    }, len, 2, 44100);
  } finally { if (Tone.getContext() !== prev) Tone.setContext(prev); }
  return out.get();
}
function midiBytes() {
  const PPQ = 96, st = PPQ / 4, enc = (n) => { const b = [n & 0x7f]; while ((n >>= 7)) b.unshift((n & 0x7f) | 0x80); return b; };
  const GM = { piano: 0, epiano: 4, wurli: 4, toy: 10, organ: 19, hammond: 16, harmonium: 21, violin: 40, cello: 42, contrabass: 43, harp: 46, strings: 48, "guitar-acoustic": 25, "guitar-nylon": 24, "guitar-electric": 27, "guitar-electric-dist": 30, "bass-electric": 33, bass808: 38, acid: 38, reese: 39, flute: 73, clarinet: 71, saxophone: 65, trumpet: 56, trombone: 57, "french-horn": 60, tuba: 58, bassoon: 70, supersaw: 81, leadsq: 80, leadsaw: 81, pluck: 84, pad: 89, choir: 52, bells: 14, chip: 80, theremin: 79, wobble: 38, brass: 62, xylophone: 13, marimba: 12, steel: 114, kalimba: 108 };
  const tracks = [];
  const tempo = Math.round(60000000 / P.bpm);
  tracks.push([0, 0xff, 0x51, 3, (tempo >> 16) & 255, (tempo >> 8) & 255, tempo & 255, 0, 0xff, 0x58, 4, 4, 2, 24, 8, 0, 0xff, 0x2f, 0]);
  let ch = 0;
  for (const t of P.tracks) {
    if (t.type === "audio") continue;
    const evs = [], c = t.type === "drums" ? 9 : [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15][ch++ % 15];
    if (t.type === "inst") { for (const n of t.notes) { evs.push([n.s * st, 0x90 | c, n.p, Math.round((n.v ?? 0.8) * 127)]); evs.push([(n.s + n.l) * st - 1, 0x80 | c, n.p, 0]); } }
    else for (let b = 0; b < P.bars; b++) for (const r of DRUM_ROWS) (t.pattern[r.k] || []).forEach((v, s) => { if (v) { const at = (b * 16 + s) * st; evs.push([at, 0x99, r.gm, Math.round(v * 127)]); evs.push([at + st / 2, 0x89, r.gm, 0]); } });
    evs.sort((a, b) => a[0] - b[0] || (a[1] & 0xf0) - (b[1] & 0xf0));
    const name = [...new TextEncoder().encode(t.name)].slice(0, 60);
    const bytes = [0, 0xff, 0x03, name.length, ...name];
    if (t.type === "inst") bytes.push(0, 0xc0 | c, GM[t.inst] ?? 0);
    let last = 0; for (const e of evs) { bytes.push(...enc(e[0] - last), e[1], e[2], e[3]); last = e[0]; }
    bytes.push(0, 0xff, 0x2f, 0); tracks.push(bytes);
  }
  const out = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, tracks.length, 0, PPQ];
  for (const tb of tracks) { const L = tb.length; out.push(0x4d, 0x54, 0x72, 0x6b, (L >>> 24) & 255, (L >>> 16) & 255, (L >>> 8) & 255, L & 255, ...tb); }
  return new Uint8Array(out);
}
async function exportZip(kind) {
  if (!(await H.powerOn())) return;
  const safe = (P.name || "cancion").replace(/[^\w\- áéíóúñÁÉÍÓÚÑ]/g, "").trim() || "cancion";
  try {
    const files = [];
    if (kind === "midi") files.push({ name: safe + ".mid", data: midiBytes() });
    else { H.toast("Mezclando la canción…", 30000); files.push({ name: safe + ".wav", data: encodeWav(await renderMix()) }, { name: safe + ".mid", data: midiBytes() }); }
    await H.save(safe + (kind === "midi" ? " (MIDI)" : "") + ".zip", makeZip(files));
  } catch (e) { H.toast(e && e.code === "declined" ? "Descarga cancelada." : "No se pudo exportar: " + (e.message || e.code || e)); }
}

// ---------- Arranque ----------
export function initStudio(helpers) {
  H = helpers;
  const cur = ls.get("projCur", null);
  P = (cur && ls.get("proj-" + cur, null)) || demoProject();
  save();
  sel = P.tracks[0] ? P.tracks[0].id : null;
  // transporte
  $("#sPlay").onclick = () => (play.on ? stopPlay() : startPlay());
  $("#sRec").onclick = async () => { const t = T(sel); if (!t || t.type === "audio") { H.toast("Elige una pista de instrumento o batería para grabar notas."); return; } setRec(!play.rec); if (play.rec && !play.on) await startPlay(); if (play.rec) H.toast("Grabando notas en \"" + t.name + "\": toca el teclado de abajo."); };
  $("#sUndo").onclick = () => doUndo(true);
  $("#pBpm").onchange = (e) => { const v = clamp(Math.round(+e.target.value || 90), 40, 220); change(() => (P.bpm = v)); Tone.getTransport().bpm.value = v; };
  $("#pBars").onchange = (e) => { const v = +e.target.value; change(() => { P.bars = v; for (const t of P.tracks) if (t.notes) t.notes = t.notes.filter((n) => n.s < v * 16); }); if (play.on) { stopPlay(); startPlay(); } };
  $("#pName").onchange = (e) => change(() => (P.name = e.target.value.trim().slice(0, 60) || P.name));
  $("#pList").onchange = (e) => { stopPlay(); const np = ls.get("proj-" + e.target.value, null); if (np) { P = np; undo.length = 0; sel = P.tracks[0] ? P.tracks[0].id : null; save(); syncNodes(); render(); } };
  $("#pNew").onclick = () => { stopPlay(); P = { id: uid(), name: "Canción nueva", bpm: 90, bars: 4, tracks: [], master: [] }; P.tracks.push(blankTrack("inst"), blankTrack("drums", { kit: "808" })); sel = P.tracks[0].id; undo.length = 0; save(); syncNodes(); render(); };
  $("#pDel").onclick = (e) => { const b = e.target; if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "¿Seguro?"; setTimeout(() => { if (b.isConnected) { b.dataset.sure = ""; b.textContent = "Borrar"; } }, 3000); return; } stopPlay(); ls.set("projects", ls.get("projects", []).filter((x) => x.id !== P.id)); try { localStorage.removeItem("muse4-proj-" + P.id); } catch (_) {} const l = ls.get("projects", []); P = (l[0] && ls.get("proj-" + l[0].id, null)) || demoProject(); sel = P.tracks[0] ? P.tracks[0].id : null; save(); syncNodes(); render(); };
  $("#expWav").onclick = () => exportZip("wav");
  $("#expMid").onclick = () => exportZip("midi");
  // pistas
  $("#tracks").addEventListener("click", (e) => {
    const add = e.target.closest("[data-add]");
    if (add) { const ty = add.dataset.add; change(() => { const t = blankTrack(ty, ty === "drums" ? { style: "Trap", pattern: patternFromStyle("Trap") } : ty === "audio" && H.takes()[0] ? { takeId: H.takes()[0].id, name: H.takes()[0].name.slice(0, 30) } : {}); P.tracks.push(t); sel = t.id; }, { rebuild: true }); return; }
    const a = e.target.closest("[data-a]"); if (!a) return;
    if (a.dataset.a === "master") { sel = "master"; render(); return; }
    const t = T(a.closest(".trk").dataset.id); if (!t) return;
    if (a.dataset.a === "sel") { if (sel !== t.id) { sel = t.id; ed.selNote = null; render(); } return; }
    if (a.dataset.a === "mute") change(() => (t.mute = !t.mute));
    if (a.dataset.a === "solo") change(() => (t.solo = !t.solo));
  });
  // editor piano roll
  bindRoll();
  $("#rTools").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return; const a = b.dataset.a;
    if (b.dataset.mode) { ed.mode = b.dataset.mode; $$("#rTools [data-mode]").forEach((x) => x.setAttribute("aria-pressed", x === b)); $("#roll").classList.toggle("panning", ed.mode === "pan"); return; }
    if (a === "zin") { ed.cw = Math.min(48, ed.cw + 4); sizeRoll(); drawRoll(); }
    if (a === "zout") { ed.cw = Math.max(8, ed.cw - 4); sizeRoll(); drawRoll(); }
    if (a === "up") rollTool((t) => t.notes.forEach((n) => (ed.selNote && ed.selNote !== n) || (n.p = clamp(n.p + 1, LOW, TOP))));
    if (a === "down") rollTool((t) => t.notes.forEach((n) => (ed.selNote && ed.selNote !== n) || (n.p = clamp(n.p - 1, LOW, TOP))));
    if (a === "oup") rollTool((t) => t.notes.forEach((n) => (n.p = clamp(n.p + 12, LOW, TOP))));
    if (a === "odown") rollTool((t) => t.notes.forEach((n) => (n.p = clamp(n.p - 12, LOW, TOP))));
    if (a === "quant") rollTool((t) => t.notes.forEach((n) => { n.s = Math.round(n.s / ed.snap) * ed.snap; n.l = Math.max(ed.snap, Math.round(n.l / ed.snap) * ed.snap); }));
    if (a === "dup") { if (P.bars > 32) { H.toast("Ya está en el máximo de compases (64)."); return; } rollTool((t) => { const L = total(); P.bars = P.bars * 2; t.notes = t.notes.concat(t.notes.map((n) => ({ ...n, s: n.s + L }))); }); sizeRoll(); drawRoll(); H.toast("Repetí los compases de esta pista; la canción ahora tiene " + P.bars + "."); }
    if (a === "del") { if (!ed.selNote) { H.toast("Toca una nota para seleccionarla y luego bórrala."); return; } rollTool((t) => { t.notes = t.notes.filter((n) => n !== ed.selNote); }); ed.selNote = null; }
    if (a === "clear") { if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "¿Seguro?"; setTimeout(() => { if (b.isConnected) { b.dataset.sure = ""; b.textContent = "Vaciar"; } }, 3000); return; } rollTool((t) => (t.notes = [])); }
    if (a === "hum") { $("#humCard").hidden = false; $("#humCard").scrollIntoView({ behavior: "smooth", block: "nearest" }); }
  });
  $("#rSnap").onchange = (e) => (ed.snap = +e.target.value);
  // batería
  $("#dgrid").addEventListener("click", (e) => {
    const c = e.target.closest(".dc"), l = e.target.closest(".dl"), t = T(sel); if (!t) return;
    if (l) { H.powerOn().then(() => { syncNodes(); N[t.id].src.trigger(l.dataset.row, Tone.now(), 1); }); return; }
    if (!c) return; const arr = t.pattern[c.dataset.row] || (t.pattern[c.dataset.row] = Array(16).fill(0)), s = +c.dataset.s, v = arr[s];
    change(() => (arr[s] = v === 0 ? 1 : v > 0.7 ? 0.55 : 0));
    if (arr[s] && H.on()) { syncNodes(); N[t.id].src.trigger(c.dataset.row, Tone.now(), arr[s]); }
  });
  $("#dStyle").onchange = (e) => { const t = T(sel), stl = STYLES[e.target.value]; change(() => { t.style = e.target.value; t.pattern = patternFromStyle(e.target.value); if (stl.kit) t.kit = stl.kit; }, { rebuild: true }); if (stl.bpm && stl.bpm !== P.bpm) { $("#bpmApply").hidden = false; $("#bpmApply").textContent = `Usar ${stl.bpm} BPM (típico de ${e.target.value})`; $("#bpmApply").onclick = () => { change(() => (P.bpm = stl.bpm)); Tone.getTransport().bpm.value = stl.bpm; $("#bpmApply").hidden = true; }; } };
  $("#dKit").onchange = (e) => { const t = T(sel); change(() => (t.kit = e.target.value), { rebuild: true }); };
  // audio
  $("#aTake").onchange = (e) => { const t = T(sel), tk = H.takes().find((x) => x.id === e.target.value); change(() => { t.takeId = e.target.value || null; if (tk) t.name = tk.name.slice(0, 30); }, { rebuild: true }); };
  $("#aStart").oninput = (e) => { const t = T(sel); t.start = +e.target.value; save(); renderAudio(t); renderTracks(); };
  // tararear
  $("#hInst").innerHTML = instOptions("bass-electric");
  $("#hRec").onclick = humRecToggle;
  $("#hFile").onchange = (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) humFromFile(f); };
  $("#hTake").onfocus = () => { $("#hTake").innerHTML = `<option value="">Usar una de mis grabaciones…</option>` + H.takes().map((x) => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join(""); };
  $("#hTake").onchange = async (e) => { const tk = H.takes().find((x) => x.id === e.target.value); if (!tk) return; if (!(await H.powerOn())) return; await humAnalyze(await H.takeBuffer(tk), tk.name); };
  $("#hGo").onclick = humGo;
  $("#hClose").onclick = () => ($("#humCard").hidden = true);
  $("#humOpen").onclick = () => { $("#humCard").hidden = false; };
  $("#sVox").onclick = voxToggle;
  bindInspector();
  render();
  window.museStudio = { renderMix, midiBytes, get P() { return P; }, startPlay, stopPlay };
}
export function onPower() { syncNodes(); render(); }
export function onShow() { if (preview) stopPlay(); render(); }
// ---------- Grabar voz sobre el beat ----------
const vox = { rec: null };
async function voxToggle() {
  if (vox.rec) { finishVox(); return; }
  if (!(await H.powerOn())) return;
  let stream; try { stream = await H.micStream(); } catch (_) { H.toast("No tengo permiso del micrófono aquí. En tu página propia (itsmaemuki.com/muse-ia) sí funciona. Mientras, graba en la pestaña Voz subiendo un audio.", 7000); return; }
  if (play.on) stopPlay();
  const mime = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm", "audio/ogg"].find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || "";
  const mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined), chunks = [];
  mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const ctx = Tone.getContext();
  await new Promise((r) => { mr.onstart = r; mr.start(200); });
  const recAt = ctx.currentTime, beat = 60 / P.bpm, startAt = recAt + 0.15 + beat * 4; // un compás de cuenta
  for (let i = 0; i < 4; i++) H.click(startAt - beat * (4 - i), i === 0);
  vox.rec = { mr, chunks, recAt, startAt, mime: mr.mimeType || mime };
  $("#sVox").classList.add("on"); $("#sVox").querySelector("span:last-child").textContent = "Parar y guardar";
  H.toast("1, 2, 3, 4… ¡canta! Toca \"Parar y guardar\" cuando termines.", 4000);
  await startPlay({ loop: false, at: startAt, onStep: (tr) => tr.scheduleOnce(() => setTimeout(finishVox, 50), P.bars + "m") });
}
async function finishVox() {
  const R = vox.rec; if (!R) return; vox.rec = null;
  $("#sVox").classList.remove("on"); $("#sVox").querySelector("span:last-child").textContent = "Grabar voz sobre el beat";
  stopPlay();
  await new Promise((r) => { R.mr.onstop = r; R.mr.stop(); });
  try {
    const raw = new Blob(R.chunks, { type: R.mime || "audio/webm" });
    const buf = await Tone.getContext().decodeAudioData(await raw.arrayBuffer());
    const ctx = Tone.getContext().rawContext, lat = (ctx.baseLatency || 0) + (ctx.outputLatency || 0);
    const off = Math.max(0, Math.round((R.startAt - R.recAt + lat) * buf.sampleRate)), len = Math.max(1, buf.length - off);
    const out = new AudioBuffer({ length: len, numberOfChannels: Math.min(2, buf.numberOfChannels), sampleRate: buf.sampleRate });
    for (let c = 0; c < out.numberOfChannels; c++) out.getChannelData(c).set(buf.getChannelData(c).subarray(off, off + len));
    const n = P.tracks.filter((t) => t.type === "audio").length + 1;
    const tk = await H.addTake(new Blob([encodeWav(out)], { type: "audio/wav" }), `${P.name.slice(0, 30)} · voz ${n}`);
    const cur = T(sel), reuse = cur && cur.type === "audio" && !cur.takeId;
    change(() => { if (reuse) { cur.takeId = tk.id; cur.start = 0; cur.name = "Voz " + n; } else { const t = blankTrack("audio", { name: "Voz " + n, takeId: tk.id, start: 0, fx: [{ type: "compressor", params: {}, on: true }, { type: "reverb", params: { decay: 2, wet: 0.2 }, on: true }] }); P.tracks.push(t); sel = t.id; } }, { rebuild: true });
    H.toast("Voz guardada en una pista nueva. Ponle efectos a la derecha (autotune, celestial, coro…).", 5000);
  } catch (e) { H.toast("No pude guardar la grabación: " + (e.message || e)); }
}

// ---------- Para los mentores ----------
export function snapshot() { return JSON.parse(JSON.stringify(preview || P)); }
export function mkTrack(type, extra) { return blankTrack(type, extra); }
export function applyTo(fn) { if (play.on) stopPlay(); change(() => fn(P), { rebuild: true }); reindex(); const t = P.tracks.find((x) => x.id === sel); if (!t) { sel = P.tracks[0] ? P.tracks[0].id : null; render(); } }
export function openProject(np) { if (play.on) stopPlay(); P = np; undo.length = 0; sel = P.tracks[0] ? P.tracks[0].id : null; save(); syncNodes(); render(); }
export async function previewStart(pp) {
  if (play.on) stopPlay();
  if (!(await H.powerOn())) return false;
  preview = P; P = { ...pp, id: "__preview" }; syncNodes(); await startPlay();
  if (!play.on) { P = preview; preview = null; syncNodes(); return false; }
  H.onPreview && H.onPreview(true); return true;
}
export function previewing() { return !!preview; }
export function isPlaying() { return play.on; }
export function stop() { if (play.on) stopPlay(); }
