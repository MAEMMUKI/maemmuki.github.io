// Muse IA Estudio — fase 1: voz con efectos + instrumentos con efectos.
/* global Tone */
import { FX, FX_GROUPS, FxRack, VOICE_PRESETS, INST_PRESETS, loadWorklets, makeTuner } from "./effects.js";
import { INSTRUMENTS, INST_CATS, createInstrument, loadSampleIndex } from "./instruments.js";
import { Keyboard } from "./keyboard.js";
import { $, $$, esc, fmtTime, uid, noteName, ls, encodeWav, makeZip, takesDB } from "./util.js";
import * as studio from "./studio.js";
import { initMentors } from "./mentors.js";
import { initBasics } from "./basics.js";
import { initLibrary, saveFile, renderLib } from "./library.js";
let mentorsApi = null;

const BASE = new URL("../", import.meta.url).href;
const S = { on: false, tab: "voz", take: null, takes: [], playing: false, loop: false, recording: null, inst: ls.get("inst", "piano"), iCat: null };
let master, voiceRack, instRack, instVol, tuner, tunerIn, player, mic = null, inst = null, kb, recInst = null;
const pitchHist = [];

// ---------- Mensajes ----------
let toastT;
function toast(msg, ms = 3200) { const t = $("#toast"); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), ms); }

// ---------- Capacidades de claude.ai (opcionales) ----------
const cap = (name) => (window.claude && window.claude.use ? window.claude.use(name).catch(() => null) : Promise.resolve(null));
const downloadsP = cap("downloads");

// ---------- Audio ----------
async function powerOn() {
  if (S.on) return true;
  try {
    await Tone.start();
    Tone.getContext().lookAhead = 0.02;
    await loadWorklets();
    master = new Tone.Limiter(-1).toDestination();
    voiceRack = new FxRack(); voiceRack.output.connect(master);
    instRack = new FxRack(); instRack.output.connect(master);
    instVol = new Tone.Volume(-4); instVol.connect(instRack.input);
    tunerIn = new Tone.Gain(1);
    tuner = makeTuner(); Tone.connect(tunerIn, tuner.input);
    const sink = new Tone.Gain(0); Tone.connect(tuner.output, sink); sink.connect(master);
    tuner.onPitch(onPitch);
    voiceRack.onChange = () => { renderRack(voiceRack, $("#vRack"), "v"); saveTakeFx(); ls.set("vfx", voiceRack.toJSON()); };
    instRack.onChange = () => { renderRack(instRack, $("#iRack"), "i"); ls.set("ifx-" + S.inst, instRack.toJSON()); };
    voiceRack.load(ls.get("vfx", null) || presetFx(VOICE_PRESETS[1]));
    await loadSampleIndex(BASE);
    S.on = true; updPower();
    await selectInst(S.inst, true);
    drawLoop();
    studio.onPower();
    return true;
  } catch (e) { console.error(e); toast("No pude encender el audio: " + (e.message || e)); return false; }
}
function updPower() { const p = $("#power"); p.classList.toggle("on", S.on); p.querySelector("span").textContent = S.on ? "Audio encendido" : "Encender audio"; }
const presetFx = (p) => p.fx.map(([type, params]) => ({ type, params, on: true }));

// ---------- Afinador / trazo de afinación ----------
let lastPitch = null;
function onPitch(d) {
  lastPitch = d.f ? d : null;
  pitchHist.push(d.f ? { m: d.midi, n: d.note } : null);
  if (pitchHist.length > 240) pitchHist.shift();
}
function autotuneFx() { return voiceRack && voiceRack.list.find((f) => f.type === "autotune" && f.on); }
const colProbe = {};
function col(name) {
  let el = colProbe[name];
  if (!el) { el = colProbe[name] = document.createElement("i"); el.style.cssText = `position:absolute;width:0;height:0;color:var(--${name})`; document.body.appendChild(el); }
  return getComputedStyle(el).color;
}
function drawLoop() {
  const cv = $("#pitchCv"), ctx = cv.getContext("2d");
  const frame = () => {
    requestAnimationFrame(frame);
    if (S.tab !== "voz") return;
    const r = cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    if (cv.width !== Math.round(r.width * dpr)) { cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr); }
    const W = cv.width, H = cv.height;
    ctx.clearRect(0, 0, W, H);
    const pts = pitchHist.filter(Boolean);
    const center = pts.length ? pts.slice(-40).reduce((a, p) => a + p.m, 0) / Math.min(40, pts.length) : 60;
    const span = 16, lo = Math.round(center) - span / 2, rowH = H / span;
    const at = autotuneFx(), key = at ? +at.params.key : null, scaleName = at ? at.params.scale : null;
    const SC = { cromatica: [0,1,2,3,4,5,6,7,8,9,10,11], mayor: [0,2,4,5,7,9,11], menor: [0,2,3,5,7,8,10], pentatonica: [0,2,4,7,9], pentaMenor: [0,3,5,7,10], blues: [0,3,5,6,7,10], dorica: [0,2,3,5,7,9,10], frigia: [0,1,3,5,7,8,10], armonica: [0,2,3,5,7,8,11] };
    const lineC = col("line"), mute = col("mute"), tuneC = col("tune");
    ctx.font = `${12 * dpr}px Inter, sans-serif`; ctx.textBaseline = "middle";
    for (let i = 0; i <= span; i++) {
      const m = lo + i, y = H - (i + 0.5) * rowH;
      const inScale = at && SC[scaleName] && SC[scaleName].includes(((m - key) % 12 + 12) % 12);
      if (inScale) { ctx.fillStyle = tuneC; ctx.globalAlpha = 0.09; ctx.fillRect(0, y - rowH / 2, W, rowH); ctx.globalAlpha = 1; }
      ctx.fillStyle = lineC; ctx.fillRect(0, y - rowH / 2, W, 1);
      ctx.fillStyle = mute; ctx.fillText(noteName(m), W - 44 * dpr, y);
    }
    const dx = (W - 56 * dpr) / 240, y = (m) => H - (m - lo + 0.5) * rowH;
    const draw = (key, color, width) => {
      ctx.strokeStyle = color; ctx.lineWidth = width * dpr; ctx.lineJoin = "round"; ctx.beginPath(); let pen = false;
      pitchHist.forEach((p, i) => { if (!p) { pen = false; return; } const v = key === "m" ? p.m : p.n; const X = i * dx; if (!pen) { ctx.moveTo(X, y(v)); pen = true; } else ctx.lineTo(X, y(v)); });
      ctx.stroke();
    };
    if (at) draw("n", tuneC, 5);
    draw("m", "#e5372a", 2.5);
    // forma de onda tenue abajo
    if (!drawLoop.wf) { drawLoop.wf = new Tone.Waveform(512); master.connect(drawLoop.wf); }
    const wv = drawLoop.wf.getValue(); ctx.strokeStyle = mute; ctx.globalAlpha = 0.35; ctx.lineWidth = dpr; ctx.beginPath();
    for (let i = 0; i < wv.length; i++) { const X = (i / wv.length) * W, Y = H - 30 * dpr + wv[i] * 24 * dpr; i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
    ctx.stroke(); ctx.globalAlpha = 1;
    // texto
    if (lastPitch) {
      const cents = Math.round((lastPitch.midi - Math.round(lastPitch.midi)) * 100);
      $("#tNote").textContent = noteName(lastPitch.midi);
      $("#tSub").textContent = Math.abs(cents) < 10 ? "Afinada" : (cents > 0 ? `+${cents} cents (un poco alta)` : `${cents} cents (un poco baja)`) + (at ? ` → corrige a ${noteName(lastPitch.note)}` : "");
    }
    if (S.recording) $("#vTimer").textContent = fmtTime((performance.now() - S.recording.t0) / 1000);
    else if (S.playing && player) $("#vTimer").textContent = fmtTime(Tone.now() - S.playing.t0 + (S.playing.off || 0));
  };
  frame();
}

// ---------- Rack UI ----------
const GROUP_COLORS = { "Voz": "#0b7f86", "Saturación": "#e5372a", "Filtros": "#f0b72f", "Modulación": "#7b5cd6", "Espacio": "#2f7fe0", "Mezcla": "#6b6570" };
function renderRack(rack, el, pre) {
  const f = (p, v) => (p.fmt ? p.fmt(v) : String(Math.round(v * 100) / 100));
  let h = rack.list.length ? "" : `<p class="empty">Sin efectos. Elige un preset o añade uno abajo.</p>`;
  rack.list.forEach((fx, i) => {
    const d = FX[fx.type];
    h += `<div class="pedal${fx.on ? "" : " off"}" style="--pc:${GROUP_COLORS[d.g]}" data-i="${i}"><header><b>${esc(d.n)}</b>
      <button type="button" class="sw" data-a="tog" aria-pressed="${fx.on}">${fx.on ? "On" : "Off"}</button>
      <button type="button" data-a="up" aria-label="Subir">↑</button><button type="button" data-a="dn" aria-label="Bajar">↓</button>
      <button type="button" data-a="rm" aria-label="Quitar">×</button></header><p>${esc(d.d)}</p>`;
    for (const p of d.p) {
      const v = fx.params[p.key], id = `${pre}${i}${p.key}`;
      if (p.type === "select") h += `<div class="ctl"><label for="${id}">${esc(p.label)}</label><select id="${id}" data-k="${p.key}">${p.opts.map(([k, n]) => `<option value="${esc(k)}"${String(k) === String(v) ? " selected" : ""}>${esc(n)}</option>`).join("")}</select></div>`;
      else h += `<div class="ctl"><label for="${id}">${esc(p.label)}</label><input id="${id}" type="range" data-k="${p.key}" min="${p.min}" max="${p.max}" step="${p.step}" value="${v}" style="--v:${((v - p.min) / (p.max - p.min)) * 100}%"><output>${esc(f(p, v))}</output></div>`;
    }
    h += `</div>`;
  });
  h += `<div class="addfx"><select aria-label="Añadir efecto"><option value="">+ Añadir efecto…</option>${FX_GROUPS.map((g) => `<optgroup label="${g}">${Object.entries(FX).filter(([, d]) => d.g === g).map(([k, d]) => `<option value="${k}">${esc(d.n)}</option>`).join("")}</optgroup>`).join("")}</select></div>`;
  el.innerHTML = h;
  el._rack = rack;
}
function bindRack(el) {
  el.addEventListener("input", (e) => {
    const t = e.target, ped = t.closest(".pedal"); if (!ped || !t.dataset.k) return;
    const rack = el._rack, fx = rack.list[+ped.dataset.i], p = FX[fx.type].p.find((q) => q.key === t.dataset.k);
    let v = t.value; if (p.type !== "select") v = +v; else if (p.key === "key") v = +v;
    const cb = rack.onChange; rack.onChange = null; rack.set(fx, p.key, v); rack.onChange = cb;
    if (p.type !== "select") { t.style.setProperty("--v", ((v - p.min) / (p.max - p.min)) * 100 + "%"); t.nextElementSibling.textContent = p.fmt ? p.fmt(v) : v; }
    persistRack(rack);
  });
  el.addEventListener("change", (e) => {
    const t = e.target;
    if (t.closest(".addfx") && t.value) { if (!el._rack) return; el._rack.add(t.value); return; }
  });
  el.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-a]"); if (!b) return;
    const rack = el._rack, fx = rack.list[+b.closest(".pedal").dataset.i];
    ({ tog: () => rack.toggle(fx, !fx.on), up: () => rack.move(fx, -1), dn: () => rack.move(fx, 1), rm: () => rack.remove(fx) })[b.dataset.a]();
  });
}
let persistT;
function persistRack(rack) { clearTimeout(persistT); persistT = setTimeout(() => { if (rack === voiceRack) { ls.set("vfx", rack.toJSON()); saveTakeFx(); } else if (rack === instRack) ls.set("ifx-" + S.inst, rack.toJSON()); else rack.onParam && rack.onParam(rack); }, 300); }

function renderPresets(el, list, rack, onPick) {
  el.innerHTML = list.map((p, i) => `<button class="chip" type="button" data-p="${i}">${esc(p.n)}</button>`).join("");
  el.onclick = async (e) => { const b = e.target.closest("[data-p]"); if (!b) return; if (!(await powerOn())) return; const p = list[+b.dataset.p]; rack().load(presetFx(p)); $$(".chip", el).forEach((c) => c.setAttribute("aria-pressed", c === b)); onPick && onPick(p); };
}

// ---------- Voz: tomas ----------
async function decodeBlob(blob) { return Tone.getContext().decodeAudioData(await blob.arrayBuffer()); }
const bufCache = new Map();
async function takeBuffer(t) { if (bufCache.has(t.id)) return bufCache.get(t.id); const b = await decodeBlob(t.blob); bufCache.set(t.id, b); return b; }

async function addTake(blob, name, kind = "voz", extra = {}) {
  const buf = await decodeBlob(blob);
  const t = { id: uid(), name, kind, date: Date.now(), blob, mime: blob.type, dur: buf.duration, fx: kind === "voz" ? voiceRack.toJSON() : [], ...extra };
  bufCache.set(t.id, buf);
  const ok = await takesDB.put(t);
  if (!ok) toast("Ojo: este navegador no deja guardar; la toma vive solo mientras la página esté abierta.");
  S.takes = await takesDB.all();
  renderTakes();
  return t;
}
async function setActiveTake(t, openTab = true) {
  stopPlay();
  S.take = t;
  if (t && t.fx) { const cb = voiceRack.onChange; voiceRack.onChange = null; voiceRack.load(t.fx); voiceRack.onChange = cb; renderRack(voiceRack, $("#vRack"), "v"); }
  renderTake();
  if (openTab) setTab("voz");
}
function renderTake() {
  const t = S.take, el = $("#vTake");
  $("#vPlay").disabled = !t;
  if (!t) return;
  el.innerHTML = `<div><b>${esc(t.name)}</b><br><small>${fmtTime(t.dur)} · ${new Date(t.date).toLocaleString("es", { dateStyle: "medium", timeStyle: "short" })}</small></div><button class="btn" type="button" id="vDl">Descargar con efectos</button>`;
  $("#vDl").onclick = () => exportTake(t);
}
function saveTakeFx() { if (!S.take || !voiceRack) return; S.take.fx = voiceRack.toJSON(); takesDB.put(S.take); }

async function playTake() {
  if (!(await powerOn()) || !S.take) return;
  if (S.playing) return stopPlay();
  const buf = await takeBuffer(S.take);
  player = new Tone.Player(buf); player.loop = S.loop;
  player.connect(voiceRack.input); player.connect(tunerIn);
  player.onstop = () => { if (S.playing && S.playing.p === player) { S.playing = null; updPlay(); } };
  player.start(); S.playing = { p: player, t0: Tone.now() }; updPlay();
}
function stopPlay() { if (player) { try { player.stop(); player.dispose(); } catch (_) {} player = null; } S.playing = null; updPlay(); }
function updPlay() { $("#vPlay").textContent = S.playing ? "■ Parar" : "▶ Reproducir"; }

// ---------- Micrófono en vivo ----------
async function openMic() {
  if (mic) return mic;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error("sin-api");
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, latency: 0 } });
  const src = Tone.getContext().createMediaStreamSource(stream);
  const inGain = new Tone.Gain(1); Tone.connect(src, inGain);
  inGain.connect(tunerIn);
  const mon = new Tone.Gain(0); inGain.connect(mon); mon.connect(voiceRack.input);
  mic = { stream, src, inGain, mon };
  setMonitor($("#monitor").getAttribute("aria-pressed") === "true");
  return mic;
}
function setMonitor(on) { $("#monitor").setAttribute("aria-pressed", on); if (mic) mic.mon.gain.rampTo(on ? 1 : 0, 0.05); }
function micBlocked(e) {
  const n = $("#micNote"); n.hidden = false;
  n.innerHTML = `<b>El micrófono en vivo no está disponible aquí.</b> Dentro de claude.ai el navegador no le da el micrófono a esta página; en tu app propia sí funcionará (lo dejé en "Pendiente"). Mientras tanto: graba con la app de notas de voz o la grabadora de tu teléfono y tócale <b>Subir grabación</b>. Le aplico los mismos efectos, autotune incluido.`;
  console.warn("mic", e);
}
async function toggleMicRec() {
  if (!(await powerOn())) return;
  if (S.recording) return stopMicRec();
  try { await openMic(); } catch (e) { return micBlocked(e); }
  stopPlay();
  const mime = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm", "audio/ogg"].find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || "";
  const mr = new MediaRecorder(mic.stream, mime ? { mimeType: mime } : undefined), chunks = [];
  mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  mr.onstop = async () => {
    const blob = new Blob(chunks, { type: mr.mimeType || mime || "audio/webm" });
    try { const t = await addTake(blob, "Voz " + new Date().toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" })); await setActiveTake(t); toast("Toma guardada. Dale a Reproducir para oírla con efectos."); } catch (e) { toast("No pude leer la grabación."); }
  };
  if ($("#metro").checked) { await startMetro(); await new Promise((r) => setTimeout(r, (60 / +$("#bpm").value) * 4 * 1000)); }
  mr.start(250); S.recording = { mr, t0: performance.now() };
  const b = $("#micRec"); b.classList.add("on"); b.querySelector("span:last-child").textContent = "Parar grabación";
  $("#vTimer").classList.add("rec");
}
function stopMicRec() {
  const R = S.recording; if (!R) return; S.recording = null; R.mr.stop(); stopMetro();
  const b = $("#micRec"); b.classList.remove("on"); b.querySelector("span:last-child").textContent = "Grabar en vivo";
  $("#vTimer").classList.remove("rec");
}

// ---------- Metrónomo ----------
let metro = null;
async function startMetro() {
  if (!(await powerOn())) return;
  stopMetro();
  const click = new Tone.MembraneSynth({ pitchDecay: 0.008, octaves: 2, envelope: { attack: 0.001, decay: 0.05, sustain: 0 } }).connect(master);
  click.volume.value = -8;
  Tone.getTransport().bpm.value = +$("#bpm").value || 90;
  let n = 0;
  const id = Tone.getTransport().scheduleRepeat((time) => { click.triggerAttackRelease(n++ % 4 === 0 ? "C6" : "G5", "32n", time); }, "4n");
  Tone.getTransport().start();
  metro = { click, id };
}
function stopMetro() { if (!metro) return; Tone.getTransport().clear(metro.id); Tone.getTransport().stop(); metro.click.dispose(); metro = null; }

// ---------- Exportar con efectos (render offline) ----------
async function renderOffline(t) {
  const buf = await takeBuffer(t), tail = (t.fx || []).some((f) => f.type === "reverb" || f.type === "delay" || f.type === "pingpong") ? 4 : 0.3;
  const prev = Tone.getContext();
  let out;
  try { out = await Tone.Offline(async (ctx) => {
    await loadWorklets(ctx);
    const rack = new FxRack(ctx); rack.load(t.fx || []);
    await Promise.all(rack.list.map((f) => f.node.ready).filter(Boolean));
    rack.output.toDestination();
    const pl = new Tone.Player(buf).connect(rack.input); pl.start(0);
  }, buf.duration + tail, 2, buf.sampleRate); } finally { if (Tone.getContext() !== prev) Tone.setContext(prev); }
  return out.get();
}
async function exportTake(t) {
  if (!(await powerOn())) return;
  toast("Aplicando efectos…", 20000);
  try {
    const ab = await renderOffline(t), wav = encodeWav(ab);
    const safe = (t.name || "toma").replace(/[^\w\- áéíóúñÁÉÍÓÚÑ]/g, "").trim() || "toma";
    const zip = makeZip([{ name: safe + ".wav", data: wav }]);
    await saveFile(safe + ".zip", new Blob([zip], { type: "application/zip" }), downloadsP);
    toast("Listo: " + safe + ".zip");
  } catch (e) { toast(e && e.code === "declined" ? "Descarga cancelada." : "No se pudo descargar: " + (e.message || e.code || e)); }
}

// ---------- Grabaciones ----------
function renderTakes() {
  const el = $("#takeList");
  if (!S.takes.length) { el.innerHTML = `<p class="empty">Aún no hay grabaciones. Graba tu voz o lo que tocas en Instrumentos.</p>`; return; }
  el.innerHTML = S.takes.map((t) => `<div class="row" data-id="${esc(t.id)}"><div><input value="${esc(t.name)}" aria-label="Nombre"><small>${t.kind === "inst" ? "Instrumento" : "Voz"} · ${fmtTime(t.dur)} · ${new Date(t.date).toLocaleString("es", { dateStyle: "medium", timeStyle: "short" })}${t.fx && t.fx.length ? " · " + t.fx.filter((f) => f.on !== false).map((f) => FX[f.type]?.n).join(", ") : ""}</small></div>
    <div class="acts"><button class="btn" type="button" data-a="fx">Abrir en Voz / efectos</button><button class="btn" type="button" data-a="dl">Descargar</button><button class="btn" type="button" data-a="del">Borrar</button></div></div>`).join("");
}
function bindTakes() {
  const el = $("#takeList");
  el.addEventListener("change", (e) => { const r = e.target.closest(".row"); if (!r || e.target.tagName !== "INPUT") return; const t = S.takes.find((x) => x.id === r.dataset.id); t.name = e.target.value.slice(0, 80) || t.name; takesDB.put(t); if (S.take && S.take.id === t.id) renderTake(); });
  el.addEventListener("click", async (e) => {
    const b = e.target.closest("button[data-a]"); if (!b) return;
    const t = S.takes.find((x) => x.id === b.closest(".row").dataset.id); if (!t) return;
    if (b.dataset.a === "fx") { if (await powerOn()) setActiveTake(t); }
    if (b.dataset.a === "dl") exportTake(t);
    if (b.dataset.a === "del") {
      if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "¿Seguro? Toca otra vez"; setTimeout(() => { if (b.isConnected) { b.dataset.sure = ""; b.textContent = "Borrar"; } }, 3000); return; }
      await takesDB.del(t.id); if (S.take && S.take.id === t.id) { S.take = null; $("#vTake").innerHTML = `<span class="empty">Elige una toma en Grabaciones o graba una nueva.</span>`; $("#vPlay").disabled = true; }
      S.takes = await takesDB.all(); renderTakes();
    }
  });
}

// ---------- Instrumentos ----------
function renderInstPicker() {
  const cat = S.iCat || (INSTRUMENTS.find((i) => i.id === S.inst) || INSTRUMENTS[0]).cat;
  $("#cats").innerHTML = INST_CATS.map((c) => `<button class="chip" type="button" data-c="${esc(c)}" aria-pressed="${c === cat}">${esc(c)}</button>`).join("");
  $("#insts").innerHTML = INSTRUMENTS.filter((i) => i.cat === cat).map((i) => `<button class="inst" type="button" data-id="${i.id}" aria-pressed="${i.id === S.inst}">${esc(i.n)}<small>${i.kind === "sample" ? "Grabado real" : "Sintetizador"}</small></button>`).join("");
}
async function selectInst(id, initial = false) {
  const def = INSTRUMENTS.find((i) => i.id === id) || INSTRUMENTS[0];
  S.inst = def.id; ls.set("inst", def.id); renderInstPicker();
  $("#iName").textContent = def.n; $("#kbName").textContent = def.n;
  if (!S.on) return;
  kb && kb.allOff();
  if (inst) { const old = inst.synth; setTimeout(() => { try { old.releaseAll?.(); old.dispose(); } catch (_) {} }, 1500); }
  const lb = $("#iLoad"); lb.hidden = def.kind !== "sample"; lb.firstElementChild.style.width = "15%";
  inst = createInstrument(def.id, BASE);
  inst.synth.connect(instVol);
  const saved = ls.get("ifx-" + def.id, null);
  const cb = instRack.onChange; instRack.onChange = null; instRack.load(saved || (def.fx || []).map(([type, params]) => ({ type, params, on: true }))); instRack.onChange = cb;
  renderRack(instRack, $("#iRack"), "i");
  const iset = ls.get("iset-" + def.id, {});
  S.oct = iset.oct ?? def.oct ?? 0;
  renderInstCtl(iset);
  if (def.kind === "sample") { lb.firstElementChild.style.width = "60%"; await inst.ready; lb.firstElementChild.style.width = "100%"; setTimeout(() => (lb.hidden = true), 400); }
  if (!initial) toast(def.n + " listo");
}
function renderInstCtl(iset) {
  const def = inst.def;
  const P = [
    { k: "vol", l: "Volumen", min: -30, max: 6, step: 1, d: -4, f: (v) => (v > 0 ? "+" : "") + v + " dB" },
    { k: "oct", l: "Octava", min: -2, max: 2, step: 1, d: def.oct ?? 0, f: (v) => (v > 0 ? "+" : "") + v },
    { k: "atk", l: "Ataque", min: 0, max: 2, step: 0.01, d: def.attack ?? 0.005, f: (v) => Math.round(v * 1000) + " ms" },
    { k: "rel", l: "Cola (release)", min: 0.05, max: 5, step: 0.05, d: def.release ?? 1, f: (v) => v.toFixed(2) + " s" },
  ];
  $("#iCtl").innerHTML = P.map((p) => { const v = iset[p.k] ?? p.d; return `<div class="ctl"><label for="ic-${p.k}">${p.l}</label><input id="ic-${p.k}" type="range" data-k="${p.k}" min="${p.min}" max="${p.max}" step="${p.step}" value="${v}" style="--v:${((v - p.min) / (p.max - p.min)) * 100}%"><output>${p.f(v)}</output></div>`; }).join("");
  const apply = (k, v) => {
    if (k === "vol") instVol.volume.rampTo(v, 0.05);
    if (k === "oct") S.oct = v;
    if (k === "atk" || k === "rel") {
      const s = inst.synth;
      if (s instanceof Tone.Sampler) s[k === "atk" ? "attack" : "release"] = v;
      else try { s.set({ envelope: { [k === "atk" ? "attack" : "release"]: v } }); } catch (_) {}
    }
  };
  P.forEach((p) => { if (iset[p.k] != null) apply(p.k, iset[p.k]); });
  $("#iCtl").oninput = (e) => {
    const t = e.target, p = P.find((q) => q.k === t.dataset.k); if (!p) return; const v = +t.value;
    t.style.setProperty("--v", ((v - p.min) / (p.max - p.min)) * 100 + "%"); t.nextElementSibling.textContent = p.f(v);
    apply(p.k, v); const s = ls.get("iset-" + S.inst, {}); s[p.k] = v; ls.set("iset-" + S.inst, s);
  };
}
const freq = (p) => Tone.Frequency(p + 12 * (S.oct || 0), "midi").toFrequency();
function noteOn(p, v) {
  if (S.tab === "estudio") return studio.noteOn(p, v);
  if (!S.on) { powerOn(); return; }
  if (!inst) return;
  try { inst.synth.triggerAttack(freq(p), Tone.now(), v); } catch (_) {}
  if (recInst) recInst.notes.push({ p: p + 12 * (S.oct || 0), t: Tone.now() - recInst.t0, v, open: true });
}
function noteOff(p) {
  if (S.tab === "estudio") return studio.noteOff(p);
  if (!inst) return;
  try { inst.synth.triggerRelease(freq(p), Tone.now()); } catch (_) {}
  if (recInst) { const n = [...recInst.notes].reverse().find((x) => x.open && x.p === p + 12 * (S.oct || 0)); if (n) { n.d = Tone.now() - recInst.t0 - n.t; n.open = false; } }
}
async function toggleInstRec() {
  if (!(await powerOn())) return;
  const b = $("#iRec");
  if (!recInst) {
    let rec;
    try { rec = new Tone.Recorder(); } catch (e) { toast("Este navegador no puede grabar audio aquí."); return; }
    instRack.output.connect(rec); await rec.start();
    recInst = { rec, t0: Tone.now(), notes: [] };
    b.classList.add("on"); b.querySelector("span:last-child").textContent = "Parar";
    toast("Grabando lo que tocas…");
  } else {
    const R = recInst; recInst = null; b.classList.remove("on"); b.querySelector("span:last-child").textContent = "Grabar";
    await new Promise((r) => setTimeout(r, 600));
    const blob = await R.rec.stop(); instRack.output.disconnect(R.rec); R.rec.dispose();
    try { await addTake(blob, inst.def.n + " " + new Date().toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" }), "inst", { notes: R.notes.map(({ open, ...n }) => n), instId: inst.def.id }); toast("Guardado en Grabaciones (con sus efectos)."); }
    catch (e) { toast("No pude guardar la grabación."); }
  }
}

// ---------- Navegación ----------
function setTab(t) {
  S.tab = t;
  $$("nav.tabs button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.tab === t));
  for (const k of ["estudio", "mentores", "voz", "inst", "takes", "todo"]) $("#tab-" + k).hidden = k !== t;
  $("#kbdock").hidden = t !== "inst" && t !== "estudio";
  if (kb) kb.allOff();
  if (t === "inst" || t === "estudio") kb.render();
  $("#kbName").textContent = t === "estudio" ? studio.kbLabel() : (INSTRUMENTS.find((i) => i.id === S.inst) || INSTRUMENTS[0]).n;
  $("#iRec").hidden = t === "estudio";
  if (t === "estudio") studio.onShow();
  if (t === "takes") renderLib();
  setKb(ls.get("kbOpen-" + t, t !== "estudio"));
  ls.set("tab", t);
}

function setKb(open) {
  $("#keys").hidden = !open; document.body.classList.toggle("kbmin", !open);
  const b = $("#kbToggle"); b.textContent = open ? "Ocultar teclado" : "Mostrar teclado"; b.setAttribute("aria-expanded", open);
  if (open && kb) kb.render();
}

// ---------- Estudio (fase 2) ----------
let clickSynth = null;
function initStudio() {
  studio.initStudio({
    base: BASE, master: () => master, on: () => S.on, powerOn, toast, loadWorklets,
    takes: () => S.takes, takeBuffer,
    renderRack: (rack, el, pre) => { renderRack(rack, el, pre); if (!el._bound) { bindRack(el); el._bound = true; } },
    micStream: async () => { await openMic(); return mic.stream; },
    metro: () => $("#sMetro").checked,
    click: (time, accent) => { if (!clickSynth) { clickSynth = new Tone.MembraneSynth({ pitchDecay: 0.008, octaves: 2, envelope: { attack: 0.001, decay: 0.05, sustain: 0 } }).connect(master); clickSynth.volume.value = -10; } clickSynth.triggerAttackRelease(accent ? "C6" : "G5", "32n", time); },
    addTake: (blob, name) => addTake(blob, name),
    onPreview: (on) => mentorsApi && mentorsApi.onPreview(on),
    kbName: (n) => { if (S.tab === "estudio") $("#kbName").textContent = n; },
    save: async (filename, blob) => { await saveFile(filename, blob instanceof Blob ? blob : new Blob([blob], { type: "application/zip" }), downloadsP); toast("Listo: " + filename); },
  });
}

// ---------- Arranque ----------
function boot() {
  $("#power").onclick = powerOn;
  $$("nav.tabs button").forEach((b) => (b.onclick = () => setTab(b.dataset.tab)));
  $("#micRec").onclick = toggleMicRec;
  $("#vPlay").onclick = playTake;
  $("#vLoop").onclick = () => { S.loop = !S.loop; $("#vLoop").setAttribute("aria-pressed", S.loop); if (player) player.loop = S.loop; };
  $("#monitor").onclick = async () => { const on = $("#monitor").getAttribute("aria-pressed") !== "true"; if (on) { if (!(await powerOn())) return; try { await openMic(); } catch (e) { micBlocked(e); return; } } setMonitor(on); };
  $("#metro").onchange = (e) => (e.target.checked && !S.recording ? startMetro() : stopMetro());
  $("#bpm").onchange = (e) => { Tone.getTransport().bpm.value = Math.max(40, Math.min(220, +e.target.value || 90)); };
  $("#upload").onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    if (!(await powerOn())) return;
    toast("Cargando " + f.name + "…");
    try { const t = await addTake(f, f.name.replace(/\.[^.]+$/, "").slice(0, 60) || "Mi voz"); await setActiveTake(t); toast("Listo. Prueba los presets y dale a Reproducir."); }
    catch (err) { toast("No pude abrir ese archivo. Prueba con mp3, m4a, wav u ogg."); }
  };
  bindRack($("#vRack")); bindRack($("#iRack")); bindTakes();
  renderPresets($("#vPresets"), VOICE_PRESETS, () => voiceRack);
  renderPresets($("#iPresets"), INST_PRESETS, () => instRack);
  $("#cats").onclick = (e) => { const b = e.target.closest("[data-c]"); if (!b) return; S.iCat = b.dataset.c; renderInstPicker(); };
  $("#insts").onclick = async (e) => { const b = e.target.closest("[data-id]"); if (!b) return; if (!(await powerOn())) return; selectInst(b.dataset.id); };
  kb = new Keyboard($("#keys"), { onOn: noteOn, onOff: noteOff, base: 48 });
  const updOct = () => ($("#octLbl").textContent = "Do" + (Math.floor(kb.base / 12) - 1));
  $("#octDn").onclick = () => { kb.setBase(kb.base - 12); updOct(); };
  $("#octUp").onclick = () => { kb.setBase(kb.base + 12); updOct(); };
  $("#iRec").onclick = toggleInstRec;
  $("#kbToggle").onclick = () => { const open = $("#keys").hidden; ls.set("kbOpen-" + S.tab, open); setKb(open); };
  $("#midiBtn").onclick = () => kb.connectMidi((m) => toast(m, 5000));
  $("#kbMidi").onclick = () => kb.connectMidi((m) => { toast(m, 5000); $("#kbMidi").textContent = /conectado/.test(m) ? "MIDI ✓" : "Conectar MIDI"; });
  $("#kbHelp").onclick = () => { const t = $("#kbHelpTxt"); t.hidden = !t.hidden; $("#kbHelp").setAttribute("aria-expanded", !t.hidden); };
  $("#vRack").innerHTML = `<p class="empty">Toca "Encender audio" (arriba) para ver y editar los efectos.</p>`;
  $("#iRack").innerHTML = `<p class="empty">Toca "Encender audio" para cargar el instrumento.</p>`;
  renderInstPicker();
  takesDB.all().then((a) => { S.takes = a; renderTakes(); });
  initStudio();
  mentorsApi = initMentors({ toast, setTab });
  initBasics({ toast, advise: (q) => mentorsApi.advise(q) });
  initLibrary({ toast, setTab, dlP: downloadsP });
  setTab(ls.get("tab", "estudio"));
  // Atajo: la barra espaciadora reproduce la toma en Voz
  window.addEventListener("keydown", (e) => { if (e.code === "Space" && S.tab === "voz" && !/INPUT|SELECT|TEXTAREA|BUTTON/.test(document.activeElement?.tagName || "")) { e.preventDefault(); playTake(); } });
  window.museDebug = { S, get voiceRack() { return voiceRack; }, get instRack() { return instRack; }, renderOffline, addTake, setActiveTake, powerOn, selectInst, noteOn, noteOff };
}
boot();
