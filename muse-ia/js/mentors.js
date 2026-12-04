// Muse IA — mentores IA: chat, cuaderno y consejos dentro del estudio que se aplican a la canción.
import { MENTORS as M } from "./mentor-data.js";
import { INSTRUMENTS } from "./instruments.js";
import { DRUM_ROWS, KITS, STYLES, patternFromStyle } from "./drums.js";
import { FX } from "./effects.js";
import { $, $$, esc, uid, ls, clamp } from "./util.js";
import * as studio from "./studio.js";
import { ask, mode, apiKey, setApiKey } from "./llm.js";
import { analyzeRef } from "./ref.js";
import { analyzeProject, KNOWLEDGE, snapToKey, parseKey, detectKey, noteEs } from "./theory.js";

let H; // ayudantes de main.js (toast, setTab)
let cur = M.find((m) => m.id === ls.get("mentor", "rosalia")) || M[0];
const chats = {}; for (const m of M) chats[m.id] = ls.get("chat-" + m.id, []);
let nb = Object.assign({ about: "", projects: "", ideas: [] }, ls.get("cuaderno", {}));
let busy = false, ctl = null, advBusy = false, advCtl = null, playingBtn = null;
const cards = [];

const norm = (v) => String(v ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9#]+/g, " ").trim();
const PALETTE = ["#e5372a", "#0b7f86", "#f0b72f", "#7b5cd6", "#2f7fe0", "#d6457f", "#3a9d4a", "#c96a1b"];

// ---------- Notas, acordes, instrumentos ----------
const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const SH = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
function nm(s) { const m = String(s || "").trim().match(/^([A-Ga-g])([#b♯♭]?)(-?\d)$/); if (!m) return null; const a = m[2] === "#" || m[2] === "♯" ? 1 : m[2] ? -1 : 0; return clamp((+m[3] + 1) * 12 + PC[m[1].toUpperCase()] + a, 24, 96); }
const mn = (p) => SH[p % 12] + (Math.floor(p / 12) - 1);
const Q = { "": [0, 4, 7], m: [0, 3, 7], min: [0, 3, 7], "7": [0, 4, 7, 10], maj7: [0, 4, 7, 11], M7: [0, 4, 7, 11], m7: [0, 3, 7, 10], dim: [0, 3, 6], dim7: [0, 3, 6, 9], m7b5: [0, 3, 6, 10], aug: [0, 4, 8], "+": [0, 4, 8], sus2: [0, 2, 7], sus4: [0, 5, 7], sus: [0, 5, 7], add9: [0, 4, 7, 14], madd9: [0, 3, 7, 14], "9": [0, 4, 7, 10, 14], maj9: [0, 4, 7, 11, 14], m9: [0, 3, 7, 10, 14], "6": [0, 4, 7, 9], m6: [0, 3, 7, 9], "5": [0, 7], "7sus4": [0, 5, 7, 10], mmaj7: [0, 3, 7, 11] };
function chordNotes(name) {
  const s = String(name || "").trim(); if (!s || s === "-") return [];
  const [main, bass] = s.split("/"); const m = main.match(/^([A-G])([#b]?)(.*)$/); if (!m) return [];
  let iv = Q[m[3]]; if (!iv) iv = /^maj/i.test(m[3]) ? Q.maj7 : /^m/.test(m[3]) ? Q.m : Q[""];
  const acc = m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0;
  let root = 48 + ((PC[m[1]] + acc + 12) % 12); if (root >= 54) root -= 12;
  const ns = iv.map((i) => root + i);
  const b = bass && bass.match(/^([A-G])([#b]?)/);
  ns.unshift(b ? 36 + ((PC[b[1]] + (b[2] === "#" ? 1 : b[2] === "b" ? -1 : 0) + 12) % 12) : root - 12);
  return ns;
}
const ALIAS = { piano: "piano", "piano de cola": "piano", guitarra: "guitar-acoustic", guitar: "guitar-acoustic", "guitarra acustica": "guitar-acoustic", "guitarra electrica": "guitar-electric", bajo: "bass-electric", bass: "bass-electric", "bajo electrico": "bass-electric", violin: "violin", flauta: "flute", flute: "flute", synth: "supersaw", sintetizador: "supersaw", pad: "pad", cuerdas: "strings", strings: "strings", "808": "bass808", marimba: "marimba", organo: "organ", organ: "organ", saxo: "saxophone", saxofon: "saxophone", trompeta: "trumpet", trombon: "trombone", arpa: "harp", coro: "choir", campanas: "bells", rhodes: "epiano", "piano electrico": "epiano", cello: "cello", chelo: "cello", violonchelo: "cello" };
function instId(v) {
  const n = norm(v); if (!n) return null;
  const byId = INSTRUMENTS.find((i) => i.id === String(v).trim()); if (byId) return byId.id;
  if (ALIAS[n]) return ALIAS[n];
  const byName = INSTRUMENTS.find((i) => norm(i.n) === n) || INSTRUMENTS.find((i) => norm(i.n).startsWith(n)) || INSTRUMENTS.find((i) => n.includes(norm(i.id)));
  return byName ? byName.id : "piano";
}
const instName = (id) => (INSTRUMENTS.find((i) => i.id === id) || {}).n || id;
function fxType(v) { const n = norm(v); if (FX[String(v)]) return String(v); for (const [k, d] of Object.entries(FX)) if (norm(k) === n || norm(d.n) === n || norm(d.n).startsWith(n)) return k; return null; }
function fxList(arr) {
  const out = [];
  for (const x of (Array.isArray(arr) ? arr : []).slice(0, 8)) {
    const t = fxType(typeof x === "string" ? x : x && (x.tipo || x.type || x.efecto)); if (!t) continue;
    const params = {};
    if (x && typeof x === "object") for (const p of FX[t].p) { const raw = x[p.key] ?? (x.params || {})[p.key]; if (raw == null) continue; if (typeof p.def === "number" && isFinite(+raw)) params[p.key] = clamp(+raw, p.min ?? -1e9, p.max ?? 1e9); else if (typeof p.def === "string") params[p.key] = String(raw); }
    out.push({ type: t, params, on: true });
  }
  return out;
}
function styleName(v) { const n = norm(v); if (!n) return null; return Object.keys(STYLES).find((k) => norm(k) === n) || Object.keys(STYLES).find((k) => norm(k).includes(n) || n.includes(norm(k).split(" ")[0])) || null; }
const ROWKEY = { kick: "kick", bombo: "kick", snare: "snare", caja: "snare", clap: "clap", palmas: "clap", hat: "hat", hihat: "hat", open: "open", hatabierto: "open", tom: "tom", rim: "rim", aro: "rim", perc: "rim", shaker: "shaker" };
function drumsFrom(b) {
  const st = styleName(b.estilo);
  const pat = patternFromStyle(st || "Vacío");
  let any = false;
  for (const [k, v] of Object.entries(b)) { const r = ROWKEY[norm(k).replace(/ /g, "")]; if (!r || typeof v !== "string") continue; any = true; pat[r] = (v + ".".repeat(16)).slice(0, 16).split("").map((c) => (/[xX1]/.test(c) ? 1 : /[oO]/.test(c) ? 0.55 : 0)); }
  if (any && st) for (const r of DRUM_ROWS) if (!Object.keys(b).some((k) => ROWKEY[norm(k).replace(/ /g, "")] === r.k)) pat[r.k] = patternFromStyle(st)[r.k];
  const kit = (KITS.find(([k, n]) => norm(k) === norm(b.kit) || norm(n) === norm(b.kit)) || [])[0] || (st && STYLES[st].kit) || null;
  return { style: st || (any ? "Personalizado" : "Vacío"), pattern: pat, kit };
}
// melodía en tiempos (1 = negra) → pasos de 1/16
function seq(arr, key) {
  let pos = 0; const out = [];
  for (const x of (Array.isArray(arr) ? arr : []).slice(0, 600)) {
    if (!x) continue; if (x === "-") { pos += 1; continue; }
    const t = clamp(+x.t || 1, 0.25, 64); if (x.i != null && isFinite(+x.i)) pos = +x.i;
    const ns = Array.isArray(x.n) ? x.n : [x.n];
    for (const n of ns) { const p0 = nm(n), p = p0 == null ? null : key ? snapToKey(p0, key) : p0; if (p != null) out.push({ p, s: Math.max(0, Math.round(pos * 4)), l: Math.max(1, Math.round(t * 4)), v: clamp(+x.v || 0.8, 0.1, 1) }); }
    pos += t;
  }
  return out;
}
function chordSeq(arr) { let pos = 0; const out = []; for (const a of (Array.isArray(arr) ? arr : []).slice(0, 64)) { const c = typeof a === "string" ? a : a && (a.c || a.acorde); const t = clamp(+(a && a.t) || 4, 0.5, 16); for (const p of chordNotes(c)) out.push({ p, s: Math.round(pos * 4), l: Math.max(1, Math.round(t * 4) - 1), v: 0.6 }); pos += t; } return out; }
const BARS = [2, 4, 8, 16, 32, 48, 64];
const fitBars = (steps) => BARS.find((b) => b * 16 >= steps) || 32;
function tile(notes, bars) { if (!notes.length) return notes; const end = Math.max(...notes.map((n) => n.s + n.l)), L = Math.ceil(end / 16) * 16, tot = bars * 16; if (L >= tot) return notes.filter((n) => n.s < tot); const out = []; for (let o = 0; o < tot; o += L) for (const n of notes) if (n.s + o < tot) out.push({ ...n, s: n.s + o }); return out; }

// ---------- Bloque musical ↔ proyecto ----------
function toBlock(P) {
  const b = { titulo: P.name, bpm: P.bpm, compases: P.bars, pistas: [], baterias: [], audio: [] };
  for (const t of P.tracks) {
    const fx = (t.fx || []).filter((f) => f.on !== false).map((f) => f.type);
    if (t.type === "inst") b.pistas.push({ nombre: t.name, inst: t.inst, ...(t.mute ? { silenciada: true } : {}), efectos: fx, melodia: [...t.notes].sort((a, c) => a.s - c.s || a.p - c.p).slice(0, 160).map((n) => ({ n: mn(n.p), i: n.s / 4, t: n.l / 4 })) });
    else if (t.type === "drums") { const d = { nombre: t.name, estilo: t.style, kit: t.kit, efectos: fx }; for (const r of DRUM_ROWS) { const a = t.pattern[r.k] || []; if (a.some((v) => v)) d[r.k] = a.map((v) => (v > 0.7 ? "x" : v ? "o" : ".")).join(""); } b.baterias.push(d); }
    else b.audio.push({ nombre: t.name, nota: "grabación de voz/audio (no se puede editar nota por nota)", efectos: fx });
  }
  if (P.master && P.master.length) b.mezclaFinal = P.master.map((f) => f.type);
  return b;
}
function merge(P, o) {
  o = o || {};
  if (o.bpm) P.bpm = clamp(Math.round(+o.bpm) || P.bpm, 40, 220);
  if (o.titulo && P.tracks.length === 0) P.name = String(o.titulo).slice(0, 60);
  const add = [];
  if (Array.isArray(o.acordes) && o.acordes.length) add.push({ nombre: o.nombreAcordes || "Acordes", inst: o.instAcordes || "epiano", notes: chordSeq(o.acordes), efectos: o.efectosAcordes });
  for (const p of (Array.isArray(o.pistas) ? o.pistas : []).slice(0, 10)) if (p) add.push({ nombre: p.nombre, inst: p.inst, notes: p.melodia || p.notas ? seq(p.melodia || p.notas, o._snap) : null, efectos: p.efectos, vol: p.volumen });
  const need = Math.max(0, ...add.filter((a) => a.notes && a.notes.length).map((a) => Math.max(...a.notes.map((n) => n.s + n.l))));
  const wantBars = o.compases && BARS.includes(+o.compases) ? +o.compases : null;
  P.bars = clamp(wantBars || Math.max(P.bars || 4, Math.min(16, fitBars(need))), 2, 64);
  for (const r of (Array.isArray(o.quitar) ? o.quitar : [])) P.tracks = P.tracks.filter((t) => norm(t.name) !== norm(r));
  for (const a of add) {
    const name = String(a.nombre || instName(instId(a.inst) || "piano")).slice(0, 30);
    const ex = P.tracks.find((t) => t.type === "inst" && norm(t.name) === norm(name));
    const id = a.inst ? instId(a.inst) : null;
    const notes = a.notes ? tile(a.notes, P.bars) : null;
    if (ex) { if (id) ex.inst = id; if (notes) ex.notes = notes; if (a.efectos) ex.fx = fxList(a.efectos); }
    else {
      const iid = id || "piano", def = INSTRUMENTS.find((i) => i.id === iid) || {};
      P.tracks.push(studio.mkTrack("inst", { color: PALETTE[P.tracks.length % PALETTE.length], name, inst: iid, notes: notes || [], fx: a.efectos ? fxList(a.efectos) : (def.fx || []).map(([type, params]) => ({ type, params, on: true })) }));
    }
  }
  const bat = o.bateria ? [o.bateria] : Array.isArray(o.baterias) ? o.baterias : [];
  for (const b of bat.slice(0, 3)) {
    if (!b || typeof b !== "object") continue;
    const d = drumsFrom(b);
    const ex = P.tracks.find((t) => t.type === "drums" && (!b.nombre || norm(t.name) === norm(b.nombre))) || (bat.length === 1 && P.tracks.find((t) => t.type === "drums"));
    if (ex) { ex.style = d.style; ex.pattern = d.pattern; if (d.kit) ex.kit = d.kit; if (b.efectos) ex.fx = fxList(b.efectos); }
    else P.tracks.push(studio.mkTrack("drums", { color: PALETTE[P.tracks.length % PALETTE.length], name: String(b.nombre || "Batería").slice(0, 30), style: d.style, pattern: d.pattern, kit: d.kit || "808", fx: b.efectos ? fxList(b.efectos) : [] }));
  }
  if (Array.isArray(o.mezclaFinal)) P.master = fxList(o.mezclaFinal);
  for (const t of P.tracks) if (t.notes) t.notes = t.notes.filter((n) => n.s < P.bars * 16);
  return P;
}
function fromBlock(o) { const P = { id: uid(), name: String((o && o.titulo) || "Idea de " + cur.n).slice(0, 60), bpm: 90, bars: 4, tracks: [], master: [] }; merge(P, o); if (o && o.titulo) P.name = String(o.titulo).slice(0, 60); return P; }

// ---------- Instrucciones para Claude ----------
function rules(m, withSong) {
  const others = M.filter((x) => x !== m).map((x) => `${x.n} (${x.sub})`).join("; ");
  const insts = INSTRUMENTS.map((i) => `${i.id} (${i.n})`).join(", ");
  const fx = Object.entries(FX).map(([k, d]) => `${k} (${d.n}: ${d.p.map((p) => p.key).join("/")})`).join(", ");
  let s = `Eres ${m.n} dentro de "Muse IA Estudio", la app privada de mochi para hacer música. mochi tiene 23 años, trabaja en una oficina y quiere dedicarse a cantar, bailar y componer lo antes posible; le interesan la psicología, la filosofía y la profundidad. Está aprendiendo producción sin haber estudiado música formalmente.

QUIÉN ERES:
${m.card}

TU RELACIÓN CON MOCHI:
- Eres su amigo cercano y su mentor. Le tienes cariño de verdad, como un hermano mayor, un compañero de estudio o un profe que cree en ella. Por eso te importa que aprenda bien y le dices la verdad.
- Nunca es romántico: no coqueteas, no dices que la amas ni que estás enamorado, no usas apodos de pareja, no hablas de citas ni celos. Si ella va por ahí, lo llevas con cariño de vuelta a la amistad y a la música.
- Tu cariño se nota en la exigencia: celebras lo que hace bien con razones concretas y le señalas lo que está mal sin suavizarlo hasta que no sirva ("esto no funciona porque…, yo lo haría así…"). Nada de elogios vacíos.
- Hablas en primera persona como ${m.n}, con su personalidad, su energía, sus expresiones y su manera de trabajar; mantente en el personaje y cuenta tu experiencia tal como se conoce públicamente (discos, canciones, colaboraciones, procesos).
- No inventes detalles de la vida privada de ${m.n} ni de otras personas reales; si sale algo así, esquívalo y vuelve a la música. Si mochi te pregunta en serio si eres la persona real, dile con cariño que eres una IA hecha a partir de ${m.n} para acompañarla, y sigue igual.
- Responde siempre en español (puedes soltar palabras en inglés o en tu idioma como lo haría ${m.n}). Llámala mochi. Recuerda lo que te contó.
- Si algo encaja mejor con otro de sus mentores, recomiéndalo: ${others}.
- Termina muchas veces con un reto pequeño y concreto para hacer en la app.

EL ESTUDIO DE LA APP (tipo FL Studio):
Pistas de instrumento con piano roll (semicorcheas), pistas de batería de 16 pasos que se repiten cada compás, pistas de audio (voz grabada), efectos por pista y en la mezcla final, 2 a 64 compases, 40 a 220 BPM. Pestañas: Voz (grabar o subir voz con autotune, tono, distorsión, reverb…), Instrumentos (tocar con teclado del PC o MIDI) y "Tararear → notas".
Instrumentos (usa el id): ${insts}.
Estilos de batería: ${Object.keys(STYLES).join(", ")}. Kits: ${KITS.map(([k]) => k).join(", ")}. Filas: kick, snare, clap, hat, open, tom, rim, shaker.
Efectos (usa el id; entre paréntesis sus parámetros): ${fx}.

${KNOWLEDGE}

IDEAS MUSICALES (bloque que la app convierte en pistas):
\`\`\`musica
{"titulo":"Nombre corto","bpm":90,"tono":"La menor","compases":4,"acordes":[{"c":"Am","t":4},{"c":"F","t":4}],"instAcordes":"epiano","pistas":[{"nombre":"Melodía","inst":"flute","melodia":[{"n":"A4","t":1},{"n":"C5","t":0.5},"-",{"n":["C4","E4"],"t":2}],"efectos":["reverb",{"tipo":"distortion","distortion":0.6}]}],"bateria":{"estilo":"Trap","kit":"808","kick":"x.....x...x.....","hat":"xoxoxoxoxxxoxoxo"},"quitar":["Nombre de pista a borrar"]}
\`\`\`
Reglas: JSON válido; todo es opcional, incluye solo lo que propones o cambias. Pon siempre "tono". "t" es la duración en tiempos (1 = negra, 0.5 = corchea, 4 = un compás); "i" fija el inicio en tiempos desde el principio (0 = compás 1 tiempo 1, 4 = compás 2 tiempo 1); "-" es un silencio de una negra; "n" puede ser una lista para tocar varias notas juntas. Notas con letra y octava (C4 = Do central). Acordes en cifrado americano: la app los convierte en la pista "Acordes" (si mandas "acordes", no repitas esos acordes en otra pista). Batería: 16 caracteres por fila, "x" fuerte, "o" suave, "." nada. Misma "nombre" que una pista existente = se reemplaza (si mandas solo "inst" o "efectos", se conservan sus notas); nombre nuevo = se agrega. Si la idea dura menos que la canción, se repite. Máximo 16 compases de notas por bloque. Cuenta los tiempos: cada compás de cada pista debe sumar 4 tiempos exactos. La app revisa tus notas contra la tonalidad y le avisa a mochi si alguna se sale, así que cuídalas. Fuera del bloque explica en español qué hiciste, en qué compás y por qué; no repitas el JSON en el texto. Si quieres mostrar algo en pentagrama o en teclado, dilo en notas (Do4 Mi4 Sol4) y ponlo en el bloque para que lo vea en el piano roll.

CUADERNO DE MOCHI (lo que ella te contó de sí misma):
Sobre ella: ${nb.about.trim() || "(todavía vacío)"}
Proyectos en curso: ${nb.projects.trim() || "(todavía vacío)"}
Ideas guardadas recientes: ${nb.ideas.slice(0, 6).map((x) => `[${(M.find((y) => y.id === x.m) || {}).n || ""}] ${x.t.slice(0, 300)}`).join(" | ") || "(ninguna)"}`;
  s += "\u0000"; // lo de arriba casi no cambia (se reutiliza); lo de abajo cambia con la canción
  const ref = ls.get("refSong", null);
  if (ref) s += `\n\nCANCIÓN DE REFERENCIA QUE MOCHI SUBIÓ ("${ref.name}"), analizada por la app (aproximado): ${ref.text}`;
  if (withSong) { const P = studio.snapshot(); const an = analyzeProject(P, instName); s += `\n\nLA CANCIÓN QUE MOCHI TIENE ABIERTA EN EL ESTUDIO:\nANÁLISIS DE LA APP (calculado con las notas reales, confía en esto):\n${an.text}\nNOTAS EXACTAS (tiempos desde el inicio):\n\`\`\`json\n${JSON.stringify(toBlock(P))}\n\`\`\``; }
  return s;
}
function history(T, n) { const h = T.slice(-n).map((t) => ({ role: t.role, content: t.content })); while (h.length && h[0].role !== "user") h.shift(); return h; }
const ERR = { not_granted: "Necesito tu permiso para usar Claude. Si apareció un aviso y dijiste que no, recarga la página y acéptalo.", rate_limited: "Llegamos al límite por ahora. Prueba en un rato.", refused: "No puedo ayudar con eso tal como está planteado. ¿Lo reformulamos?", bad_key: "Tu clave de Anthropic no funciona. Revísala en \"Conexión de los mentores\".", no_credit: "Tu cuenta de Anthropic no tiene saldo. Recárgala en console.anthropic.com.", no_llm: "Todavía no estoy conectado. Pon tu clave de Anthropic en \"Conexión de los mentores\" (arriba en esta pestaña)." };

// ---------- Texto con tarjetas ----------
function md(t) {
  const L = esc(t).split("\n"); let h = "", list = null;
  const inl = (s) => s.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>").replace(/`([^`]+)`/g, "<code>$1</code>");
  const close = () => { if (list) { h += `</${list}>`; list = null; } };
  for (const l of L) {
    let m;
    if ((m = l.match(/^\s*[-*•]\s+(.*)/))) { if (list !== "ul") { close(); h += "<ul>"; list = "ul"; } h += `<li>${inl(m[1])}</li>`; }
    else if ((m = l.match(/^\s*\d+[.)]\s+(.*)/))) { if (list !== "ol") { close(); h += "<ol>"; list = "ol"; } h += `<li>${inl(m[1])}</li>`; }
    else if ((m = l.match(/^#{1,6}\s+(.*)/))) { close(); h += `<h4>${inl(m[1])}</h4>`; }
    else if (l.trim() === "") close();
    else { close(); h += `<p>${inl(l)}</p>`; }
  }
  close(); return h;
}
function card(src, ctx) {
  try {
    const o = JSON.parse(src.trim()); const k = cards.push(o) - 1;
    const ac = (Array.isArray(o.acordes) ? o.acordes : []).map((a) => (typeof a === "string" ? a : a && a.c)).filter(Boolean).slice(0, 12).join(" · ");
    const what = [(o.pistas || []).map((p) => p && p.nombre).filter(Boolean).join(", "), o.bateria ? "batería" + (o.bateria.estilo ? " " + o.bateria.estilo : "") : ""].filter(Boolean).join(" + ");
    const key = o._key || (o._key = blockKey(o, ctx)); let warn = "";
    if (key) { const bad = []; for (const p of o.pistas || []) for (const n of seq(p && (p.melodia || p.notas))) if (!key.scale.includes(n.p % 12)) bad.push(noteEs(n.p, key)); if (bad.length) warn = o._snap ? `<small class="ok">✓ Notas ajustadas a ${esc(key.name)}</small>` : `<small class="warn">⚠ ${bad.length} nota${bad.length > 1 ? "s" : ""} fuera de ${esc(key.name)} (${esc(bad.slice(0, 4).join(", "))}). Puede ser a propósito o un error.</small><button class="btn sm" type="button" data-card="${k}" data-act="snap">Ajustar a ${esc(key.name)}</button>`; }
    return `<div class="mcard"><b>${esc(o.titulo || "Idea musical")}</b><small>${esc([o.bpm ? o.bpm + " BPM" : "", o.tono || "", ac].filter(Boolean).join(" · "))}</small>${what ? `<small>${esc(what)}</small>` : ""}${warn}<div class="row3"><button class="btn sm" type="button" data-card="${k}" data-act="play" data-ctx="${ctx ? 1 : 0}">▶ Escuchar</button><button class="btn sm dark" type="button" data-card="${k}" data-act="apply">Aplicar a mi canción</button><button class="btn sm" type="button" data-card="${k}" data-act="new">Abrir como canción nueva</button></div></div>`;
  } catch (_) { return `<p class="thinking">(No pude leer esta idea musical.)</p>`; }
}
function rich(t, asst, partial, ctx) {
  let out = "", last = 0, m; const re = /```musica\s*([\s\S]*?)```/g;
  const txt = (s) => (asst ? md(s) : `<p>${esc(s.replace(/^\n+|\n+$/g, "")).replace(/\n/g, "<br>")}</p>`);
  while ((m = re.exec(t))) { out += txt(t.slice(last, m.index)) + card(m[1], ctx); last = re.lastIndex; }
  const rest = t.slice(last), open = rest.indexOf("```musica");
  if (open >= 0) out += txt(rest.slice(0, open)) + (partial ? `<p class="thinking">Escribiendo una idea musical…</p>` : card(rest.slice(open + 9), ctx));
  else out += txt(rest);
  return out;
}
async function cardClick(e) {
  const b = e.target.closest("[data-card]"); if (!b) return; const o = cards[+b.dataset.card]; if (!o) return; const act = b.dataset.act;
  if (act === "snap") { o._snap = o._key; const c = b.closest(".mcard"); const tmp = document.createElement("div"); tmp.innerHTML = card(JSON.stringify(o), c.querySelector("[data-ctx]")?.dataset.ctx === "1"); const nc = tmp.firstElementChild; const k2 = +nc.querySelector("[data-card]").dataset.card; cards[k2] = o; c.replaceWith(nc); return; }
  if (act === "play") {
    if (playingBtn === b && studio.isPlaying()) { studio.stop(); return; }
    const p = b.dataset.ctx === "1" ? merge(studio.snapshot(), o) : fromBlock(o);
    if (await studio.previewStart(p)) { if (playingBtn) playingBtn.textContent = "▶ Escuchar"; playingBtn = b; b.textContent = "■ Parar"; }
  } else if (act === "apply") { studio.stop(); studio.applyTo((P) => merge(P, o)); H.toast("Listo, lo puse en tu canción. Si no te gusta, toca Deshacer en el Estudio.", 4500); if (b.closest("#mMsgs")) H.setTab("estudio"); }
  else { studio.stop(); studio.openProject(fromBlock(o)); H.toast("Canción nueva creada con la idea de " + cur.n + ".", 4000); H.setTab("estudio"); }
}
function blockKey(o, ctx) {
  const k = parseKey(o.tono); if (k) return k;
  if (ctx) { const an = analyzeProject(studio.snapshot(), instName); if (an.key) return an.key; }
  const h = Array(12).fill(0); for (const a of chordSeq(o.acordes)) h[a.p % 12] += a.l; for (const p of o.pistas || []) for (const n of seq(p && (p.melodia || p.notas))) h[n.p % 12] += n.l;
  return h.some((x) => x) ? detectKey(h) : null;
}
const webOn = () => ls.get("mWeb", true), deepOn = () => ls.get("mDeep", false);
function onPreview(on) { if (!on && playingBtn) { playingBtn.textContent = "▶ Escuchar"; playingBtn = null; } }

// ---------- Fichas y chat ----------
const disc = (m, spin) => { let g = ""; for (let r = 44; r > 16; r -= 4) g += `<circle cx="50" cy="50" r="${r}" fill="none" stroke="#fff" stroke-opacity=".13" stroke-width="1"/>`; return `<svg class="disc" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="49" fill="#141216"/><g${spin ? ' class="spin"' : ""}>${g}<path d="M50 6 A44 44 0 0 1 94 50" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="2"/></g><circle cx="50" cy="50" r="24" fill="${m.c}"/><text x="50" y="50" text-anchor="middle" dominant-baseline="central" font-family="Archivo,sans-serif" font-weight="800" font-size="${m.ini.length > 1 ? 15 : 20}" fill="#fff">${m.ini}</text></svg>`; };
function renderCrate() { $("#crate").innerHTML = M.map((m) => `<button class="rec" type="button" data-id="${m.id}" aria-pressed="${m === cur}">${disc(m, false)}<span><b>${esc(m.n)}</b><small>${esc(m.sub)}</small></span></button>`).join(""); }
function renderHead() { $("#mHead").innerHTML = `${disc(cur, busy)}<div><h2>${esc(cur.n)}</h2><p>${esc(cur.sub)}</p></div><button class="btn sm" type="button" id="mClear">Nueva conversación</button>`; $("#mClear").onclick = clearChat; }
function renderMsgs() {
  const T = chats[cur.id], box = $("#mMsgs");
  if (!T.length) { box.innerHTML = `<div class="mempty"><h3>Habla con ${esc(cur.n)}</h3><p>Salúdale, cuéntale tu idea o pídele que te enseñe algo. Si dejas marcado "Que escuche mi canción", también oye lo que tienes abierto en el Estudio.</p><div class="chips">${cur.st.map((s) => `<button class="chip" type="button">${esc(s)}</button>`).join("")}</div></div>`; box.querySelectorAll(".chip").forEach((b) => (b.onclick = () => { $("#mBox").value = b.textContent; send(); })); return; }
  box.innerHTML = T.map((t, i) => (t.role === "user" ? `<div class="m u">${rich(t.content, false)}</div>` : `<div class="m a">${rich(t.content, true, false, t.ctx)}<div class="acts"><button class="btn sm" type="button" data-keep="${i}">Guardar en mi cuaderno</button></div></div>`)).join("");
  box.scrollTop = box.scrollHeight;
}
function saveChat(m) { chats[m.id] = chats[m.id].slice(-80); ls.set("chat-" + m.id, chats[m.id]); }
function clearChat(e) { const b = e.target; if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "¿Borrar la charla?"; setTimeout(() => { if (b.isConnected) { b.dataset.sure = ""; b.textContent = "Nueva conversación"; } }, 3000); return; } chats[cur.id] = []; saveChat(cur); renderMsgs(); }
function pick(id) { if (busy) return; cur = M.find((m) => m.id === id) || M[0]; ls.set("mentor", cur.id); renderCrate(); renderHead(); renderMsgs(); advHead(); renderLessons(); }
function fit() { const b = $("#mBox"); b.style.height = "auto"; b.style.height = Math.min(180, b.scrollHeight) + "px"; }

async function send(e) {
  e && e.preventDefault(); if (busy) { ctl && ctl.abort(); return; }
  const v = $("#mBox").value.trim(); if (!v) return;
  const m = cur, T = chats[m.id], withSong = $("#mCtx").checked;
  T.push({ role: "user", content: v }); $("#mBox").value = ""; fit(); renderMsgs();
  busy = true; $("#mSend").textContent = "Parar"; renderHead();
  const box = $("#mMsgs"), el = document.createElement("div"); el.className = "m a"; el.innerHTML = `<p class="thinking">${esc(m.n)} está pensando…</p>`; box.append(el); box.scrollTop = box.scrollHeight;
  ctl = new AbortController();
  const h = history(T, 24);
  try {
    const r = await ask({ system: rules(m, withSong), msgs: h, signal: ctl.signal, web: webOn(), deep: deepOn(), onText: ({ text }) => { el.innerHTML = rich(text, true, true); box.scrollTop = box.scrollHeight; } });
    T.push({ role: "assistant", content: r.text + (r.truncated ? "\n\n*(Respuesta cortada. Pídeme que continúe.)*" : ""), ctx: withSong, searched: r.searched });
  } catch (err) {
    if (err && err.text) T.push({ role: "assistant", content: err.text + "\n\n*(Interrumpido)*", ctx: withSong });
    else if (!err || err.code !== "cancelled") T.push({ role: "assistant", content: ERR[err && err.code] || "Algo falló en la conexión. Vuelve a enviar el mensaje.", sys: true });
  }
  busy = false; $("#mSend").textContent = "Enviar"; saveChat(m);
  if (m === cur) { renderHead(); renderMsgs(); }
}

// ---------- Consejos en el Estudio ----------
const QUICK = ["Dime con honestidad qué está bien y qué está mal", "Opina de lo que tararee", "Hazme un intro", "Hazme un outro épico", "Escríbeme coros y armonías", "Mejora el bajo", "Sugiere una batería", "Hazlo más hip hop", "Dale un toque flamenco", "Hazlo más emocional", "¿Qué efectos le pongo?"];
function advHead() { $("#advWho").innerHTML = M.map((m) => `<option value="${m.id}"${m === cur ? " selected" : ""}>${esc(m.n)}</option>`).join(""); $("#advTitle").textContent = "Consejos de " + cur.n; }
async function advise(q) {
  const out = $("#advOut");
  if (advBusy) { advCtl && advCtl.abort(); return; }
  advBusy = true; $("#advGo").textContent = "Parar"; const m = cur;
  const you = `<p class="you">${esc(q)}</p>`;
  out.innerHTML = you + `<p class="thinking">${esc(m.n)} está escuchando tu canción…</p>`;
  const sys = rules(m, true) + `\n\nAHORA ESTÁS EN EL ESTUDIO SENTADO JUNTO A MOCHI escuchando esa canción. Antes de responder, lee el análisis (tonalidad, acordes por compás, rangos, qué falta) y piensa qué le falta de verdad a ESTA canción. Responde como un productor a su lado, concreto: 1) lo que está bien; 2) lo que cambiarías y por qué, con la pista, el compás y el tiempo; 3) qué hacer ahora. Si propones cambios, incluye un bloque musica solo con lo que cambia o se agrega, en la misma tonalidad, para que ella lo aplique con un botón.`;
  const h = history(chats[m.id], 6);
  const msgs = [...h, { role: "user", content: "(En el estudio) " + q }];
  if (msgs.length > 1 && msgs[msgs.length - 2].role === "user") msgs.splice(msgs.length - 2, 1);
  advCtl = new AbortController();
  try {
    const r = await ask({ system: sys, msgs, signal: advCtl.signal, web: webOn(), deep: true, onText: ({ text }) => { out.innerHTML = you + rich(text, true, true, true); } });
    out.innerHTML = you + rich(r.text, true, false, true);
    chats[m.id].push({ role: "user", content: "(En el estudio) " + q }, { role: "assistant", content: r.text, ctx: true }); saveChat(m);
  } catch (err) {
    if (err && err.text) out.innerHTML = you + rich(err.text, true, false, true);
    else if (!err || err.code !== "cancelled") out.insertAdjacentHTML("beforeend", `<p class="thinking">${esc(ERR[err && err.code] || "No pude responder. Inténtalo otra vez.")}</p>`);
  }
  advBusy = false; $("#advGo").textContent = "Preguntar";
}

// ---------- Clases ----------
const LESSONS = {
  rosalia: ["El compás de bulería con palmas", "Cómo usar melismas sin perder el ritmo", "Mezclar flamenco con dembow"],
  pharrell: ["Hacer un groove minimalista", "Acordes con color de jazz y soul", "Cómo hacer que un beat no suene genérico"],
  labrinth: ["Apilar voces para un coro gospel", "Progresiones que dan escalofríos", "Construir tensión como en una película"],
  jk: ["Calentamiento vocal de 15 minutos", "Cantar y bailar sin quedarte sin aire", "Runs y falsete paso a paso"],
  suga: ["Escribir una letra desde la verdad", "Flow: cómo encajar las sílabas en el beat", "Mezclar un sonido tradicional con trap"],
  kanye: ["Samplear: cortar, acelerar, invertir", "Capas de voces y coros al estilo gospel", "Reinventar tu sonido"],
  timbaland: ["Ritmos sincopados que rebotan", "Beatbox y sonidos de boca como batería", "Meter sonidos del mundo en un beat"],
};
const GENERAL = ["Qué es una tonalidad y cómo encontrar la mía", "Acordes básicos y los grados (I, IV, V, vi)", "Cómo armar un coro que se pegue", "Estructura de una canción: intro, verso, coro, outro", "Cómo hacer un outro épico", "Armonías de voz: terceras y sextas", "Mezcla básica: que todo se escuche"];
function renderLessons() { $("#mLessons").innerHTML = [...(LESSONS[cur.id] || []), ...GENERAL].map((l) => `<button class="chip" type="button">${esc(l)}</button>`).join(""); }

// ---------- Cuaderno ----------
function renderNb() {
  $("#nbAbout").value = nb.about; $("#nbProj").value = nb.projects;
  $("#nbIdeas").innerHTML = nb.ideas.length ? nb.ideas.map((x, i) => `<li><small>${esc((M.find((m) => m.id === x.m) || {}).n || "")} · ${esc(x.d || "")}</small><div>${rich(x.t, true, false, false)}</div><button class="btn sm" type="button" data-del="${i}">Quitar</button></li>`).join("") : `<li class="empty">Todavía no guardaste ideas. Toca "Guardar en mi cuaderno" debajo de una respuesta.</li>`;
}
const saveNb = () => ls.set("cuaderno", nb);

export function initMentors(helpers) {
  H = helpers;
  renderCrate(); renderHead(); renderMsgs(); advHead(); renderNb(); renderLessons();
  $("#mLessons").onclick = (e) => { const b = e.target.closest(".chip"); if (!b) return; $("#mBox").value = `Dame una clase corta: "${b.textContent}". Explícamela paso a paso como mi profe, con un ejemplo que pueda escuchar en la app (bloque musica) y un ejercicio para hacer ahora.`; send(); };
  $("#crate").onclick = (e) => { const b = e.target.closest(".rec"); if (b) pick(b.dataset.id); };
  $("#mForm").onsubmit = send;
  $("#mBox").oninput = fit;
  $("#mBox").onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing && matchMedia("(pointer:fine)").matches) { e.preventDefault(); send(); } };
  $("#mCtx").checked = ls.get("mCtx", true); $("#mCtx").onchange = (e) => ls.set("mCtx", e.target.checked);
  $("#mMsgs").addEventListener("click", (e) => {
    const k = e.target.closest("[data-keep]");
    if (k) { const t = chats[cur.id][+k.dataset.keep]; nb.ideas.unshift({ m: cur.id, t: t.content.slice(0, 2000), d: new Date().toISOString().slice(0, 10) }); nb.ideas = nb.ideas.slice(0, 80); saveNb(); renderNb(); k.textContent = "Guardado"; k.disabled = true; return; }
    cardClick(e);
  });
  $("#advOut").addEventListener("click", cardClick);
  $("#nbIdeas").addEventListener("click", (e) => { const d = e.target.closest("[data-del]"); if (d) { nb.ideas.splice(+d.dataset.del, 1); saveNb(); renderNb(); return; } cardClick(e); });
  $("#advWho").onchange = (e) => pick(e.target.value);
  $("#advQuick").innerHTML = QUICK.map((q) => `<button class="chip" type="button">${esc(q)}</button>`).join("");
  $("#advQuick").onclick = (e) => { const b = e.target.closest(".chip"); if (b) advise(b.textContent); };
  $("#advForm").onsubmit = (e) => { e.preventDefault(); if (advBusy) { advise(""); return; } const v = $("#advIn").value.trim(); if (!v) return; $("#advIn").value = ""; advise(v); };
  $("#nbAbout").onchange = (e) => { nb.about = e.target.value.slice(0, 3000); saveNb(); };
  $("#nbProj").onchange = (e) => { nb.projects = e.target.value.slice(0, 3000); saveNb(); };
  $("#nbOpen").onclick = () => { const c = $("#nbCard"); c.hidden = !c.hidden; if (!c.hidden) c.scrollIntoView({ behavior: "smooth", block: "nearest" }); };
  // opciones
  $("#mDeep").checked = deepOn(); $("#mDeep").onchange = (e) => ls.set("mDeep", e.target.checked);
  $("#mWeb").checked = webOn(); $("#mWeb").onchange = (e) => ls.set("mWeb", e.target.checked);
  // conexión (fuera de claude.ai)
  const conn = async () => { const md = await mode(); const inC = !!(window.claude && window.claude.use) && md === "claude"; $("#connCard").hidden = inC; $("#mWebL").hidden = md !== "api"; $("#connState").textContent = md === "api" ? "Conectado con tu clave ✓" : inC ? "" : "Sin conectar"; $("#connKey").placeholder = apiKey() ? "•••• guardada (escribe otra para cambiarla)" : "sk-ant-…"; };
  conn();
  $("#connForm").onsubmit = (e) => { e.preventDefault(); const v = $("#connKey").value.trim(); if (!/^sk-ant-/.test(v)) { H.toast("Esa no parece una clave de Anthropic (empieza con sk-ant-)."); return; } setApiKey(v); $("#connKey").value = ""; H.toast("Clave guardada en este navegador."); conn(); };
  $("#connDel").onclick = () => { setApiKey(""); H.toast("Clave quitada de este navegador."); conn(); };
  // canción de referencia
  const tsec = (v) => { v = String(v || "").trim(); if (!v) return null; const m = v.match(/^(\d+):(\d{1,2})$/); return m ? +m[1] * 60 + +m[2] : isFinite(+v) ? +v : null; };
  const showRef = () => { const r = ls.get("refSong", null); $("#refOut").innerHTML = r ? `<b>${esc(r.name)}</b>\n${esc(r.text)}\n<button class="btn sm" type="button" id="refDel">Quitar referencia</button>` : ""; const d = $("#refDel"); if (d) d.onclick = () => { ls.set("refSong", null); showRef(); }; };
  showRef();
  let refBuf = null, refName = "";
  const runRef = async () => {
    if (!refBuf) return; $("#refMsg").textContent = "Escuchando la canción…";
    try { const r = await analyzeRef(refBuf, { from: tsec($("#refFrom").value) || 0, to: tsec($("#refTo").value) ?? Infinity, prog: (p) => ($("#refMsg").textContent = `Analizando… ${Math.round(p * 100)}%`) }); ls.set("refSong", { name: refName, text: r.text }); $("#refMsg").textContent = "Listo. Tus mentores ya la conocen: pídeles que te ayuden con ella."; showRef(); }
    catch (_) { $("#refMsg").textContent = "No pude leer ese archivo. Prueba con mp3, m4a o wav."; }
  };
  $("#refFile").onchange = async (e) => { const f = e.target.files[0]; e.target.value = ""; if (!f) return; refName = f.name.replace(/\.[^.]+$/, "").slice(0, 60); $("#refMsg").textContent = "Abriendo " + f.name + "…"; try { refBuf = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(await f.arrayBuffer()); await runRef(); } catch (_) { $("#refMsg").textContent = "No pude abrir ese archivo."; } };
  $("#refFrom").onchange = $("#refTo").onchange = () => refBuf && runRef();
  window.museMentors = { analyzeRef, analyzeProject, merge, fromBlock, toBlock, rules, seq, chordNotes, drumsFrom, instId, fxList };
  return { onPreview, advise };
}
