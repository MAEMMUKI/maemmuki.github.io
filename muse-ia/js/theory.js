// Muse IA — teoría musical: analiza la canción (tonalidad, acordes por compás, rangos) y la base de conocimiento de los mentores.
import { NOTE_ES } from "./util.js";

const SH = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const FL = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
const ES_FL = ["Do", "Re♭", "Re", "Mi♭", "Mi", "Fa", "Sol♭", "Sol", "La♭", "La", "Si♭", "Si"];
const MAJ = [0, 2, 4, 5, 7, 9, 11], MIN = [0, 2, 3, 5, 7, 8, 10];
const KK_MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const KK_MIN = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
const FLAT_KEYS = new Set(["0:5", "0:10", "0:3", "0:8", "0:1", "0:6", "1:2", "1:7", "1:0", "1:5", "1:10", "1:3"]); // F Bb Eb Ab Db Gb, Dm Gm Cm Fm Bbm Ebm
const CHORDS = [["", [0, 4, 7]], ["m", [0, 3, 7]], ["dim", [0, 3, 6]], ["7", [0, 4, 7, 10]], ["maj7", [0, 4, 7, 11]], ["m7", [0, 3, 7, 10]], ["sus4", [0, 5, 7]], ["sus2", [0, 2, 7]], ["5", [0, 7]]];
const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII"];

function corr(a, b) { const ma = a.reduce((s, x) => s + x, 0) / 12, mb = b.reduce((s, x) => s + x, 0) / 12; let n = 0, da = 0, db = 0; for (let i = 0; i < 12; i++) { n += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; } return da && db ? n / Math.sqrt(da * db) : 0; }
export function detectKey(hist) {
  let best = null;
  for (let r = 0; r < 12; r++) for (const [mode, prof] of [[0, KK_MAJ], [1, KK_MIN]]) { const rot = prof.map((_, i) => prof[(i - r + 12) % 12]); const c = corr(hist, rot); if (!best || c > best.c) best = { root: r, minor: mode === 1, c }; }
  if (!best) return null;
  const flat = FLAT_KEYS.has((best.minor ? 1 : 0) + ":" + best.root);
  const names = flat ? ES_FL : NOTE_ES;
  const scale = (best.minor ? MIN : MAJ).map((i) => (best.root + i) % 12);
  return { ...best, flat, name: names[best.root] + (best.minor ? " menor" : " mayor"), short: (flat ? FL : SH)[best.root] + (best.minor ? "m" : ""), scale, scaleNames: scale.map((p) => names[p]).join(" "), conf: best.c > 0.75 ? "alta" : best.c > 0.55 ? "media" : "baja" };
}
export const pcName = (p, key) => ((key && key.flat) ? FL : SH)[((p % 12) + 12) % 12];
export const noteEs = (p, key) => ((key && key.flat) ? ES_FL : NOTE_ES)[((p % 12) + 12) % 12] + (Math.floor(p / 12) - 1);

export function chordOf(hist, bassPc, key, simple = false) {
  let best = null; const tot = hist.reduce((s, x) => s + x, 0); if (tot <= 0) return null;
  for (let r = 0; r < 12; r++) for (const [q, iv] of simple ? CHORDS.slice(0, 2) : CHORDS) {
    const pcs = iv.map((i) => (r + i) % 12); let inS = 0; for (const p of pcs) inS += hist[p];
    let sc = inS / tot - 0.12 * iv.length / 3 + (bassPc === r ? 0.15 : 0) + (hist[r] > 0 ? 0.05 : -0.2);
    if (key && !pcs.every((p) => key.scale.includes(p))) sc -= 0.04;
    if (!best || sc > best.sc) best = { r, q, sc, pcs };
  }
  if (!best || best.sc < 0.35) return null;
  let name = pcName(best.r, key) + best.q;
  if (bassPc != null && bassPc !== best.r && best.pcs.includes(bassPc)) name += "/" + pcName(bassPc, key);
  let rn = "";
  if (key) { const deg = key.scale.indexOf(best.r); if (deg >= 0) { const minorQ = /^m(?!aj)|dim/.test(best.q); rn = minorQ ? ROMAN[deg].toLowerCase() : ROMAN[deg]; if (best.q === "dim") rn += "°"; if (/7/.test(best.q)) rn += "7"; } else rn = "prestado"; }
  return { name, rn, sc: best.sc };
}

const fmtT = (s) => Math.floor(s / 60) + ":" + String(Math.round(s % 60)).padStart(2, "0");

// Analiza el proyecto completo del estudio.
export function analyzeProject(P, instName = (id) => id) {
  const hist = Array(12).fill(0), tracks = [];
  const inst = P.tracks.filter((t) => t.type === "inst" && !t.mute && t.notes && t.notes.length);
  for (const t of inst) for (const n of t.notes) hist[n.p % 12] += n.l * (n.v ?? 0.8);
  const key = inst.length ? detectKey(hist) : null;
  const bars = [];
  for (let b = 0; b < P.bars; b++) {
    const h = Array(12).fill(0); let low = 999;
    for (const t of inst) for (const n of t.notes) { const s0 = Math.max(n.s, b * 16), s1 = Math.min(n.s + n.l, b * 16 + 16); if (s1 > s0) { h[n.p % 12] += (s1 - s0) * (n.p < 52 ? 1.5 : 1); if (n.p < low) low = n.p; } }
    bars.push(chordOf(h, low < 999 ? low % 12 : null, key));
  }
  for (const t of P.tracks) {
    if (t.type === "inst") {
      const ns = t.notes || []; if (!ns.length) { tracks.push(`${t.name} (${instName(t.inst)}): vacía`); continue; }
      const lo = Math.min(...ns.map((n) => n.p)), hi = Math.max(...ns.map((n) => n.p));
      const used = new Set(ns.map((n) => Math.floor(n.s / 16))); const empty = []; for (let b = 0; b < P.bars; b++) if (!used.has(b)) empty.push(b + 1);
      const out = key ? ns.filter((n) => !key.scale.includes(n.p % 12)) : [];
      let strong = 0, ct = 0; for (const n of ns) { if (n.s % 4 !== 0) continue; const c = bars[Math.floor(n.s / 16)]; if (!c) continue; strong++; if (chordTones(c.name).includes(n.p % 12)) ct++; }
      const poly = ns.some((a) => ns.some((b) => b !== a && b.s === a.s));
      tracks.push(`${t.name} (${instName(t.inst)}${t.mute ? ", silenciada" : ""}): ${ns.length} notas de ${noteEs(lo, key)} a ${noteEs(hi, key)}, ${poly ? "toca acordes" : "una nota a la vez"}` +
        (empty.length ? `, compases vacíos: ${empty.slice(0, 12).join(", ")}` : "") +
        (out.length ? `, ${out.length} notas fuera de la tonalidad (${out.slice(0, 5).map((n) => noteEs(n.p, key) + " en compás " + (Math.floor(n.s / 16) + 1) + " tiempo " + (Math.floor((n.s % 16) / 4) + 1)).join("; ")})` : "") +
        (strong >= 3 && !poly ? `, ${Math.round((100 * ct) / strong)}% de las notas en tiempo fuerte son del acorde` : ""));
    } else if (t.type === "drums") tracks.push(`${t.name}: batería ${t.style || ""}, kit ${t.kit}${t.mute ? ", silenciada" : ""}`);
    else tracks.push(`${t.name}: audio grabado (voz u otro), no se ve nota por nota`);
  }
  const roles = { bajo: inst.some((t) => Math.min(...t.notes.map((n) => n.p)) < 48 && !t.notes.some((a) => t.notes.some((b) => b !== a && b.s === a.s))), bateria: P.tracks.some((t) => t.type === "drums" && !t.mute), acordes: inst.some((t) => t.notes.some((a) => t.notes.filter((b) => b.s === a.s).length >= 3)), melodia: inst.some((t) => Math.max(...t.notes.map((n) => n.p)) >= 60) };
  const falta = Object.entries(roles).filter(([, v]) => !v).map(([k]) => k);
  const dur = (P.bars * 4 * 60) / P.bpm;
  const lines = [
    `Tonalidad probable: ${key ? `${key.name} (confianza ${key.conf}). Escala: ${key.scaleNames}` : "no hay notas todavía"}.`,
    `Largo: ${P.bars} compases de 4/4 a ${P.bpm} BPM = ${fmtT(dur)} (un compás dura ${(240 / P.bpm).toFixed(2)} s).`,
    `Acordes que suenan por compás: ${bars.map((c, i) => `${i + 1}: ${c ? c.name + (c.rn ? " (" + c.rn + ")" : "") : "—"}`).join(" | ")}.`,
    `Pistas: ${tracks.join(". ")}.`,
    falta.length ? `Parece que falta: ${falta.join(", ")}.` : "Tiene bajo, batería, acordes y melodía.",
  ];
  return { key, bars, text: lines.join("\n"), dur };
}
export function chordTones(name) {
  const m = String(name || "").match(/^([A-G])([#b]?)([^/]*)/); if (!m) return [];
  const r = ({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0) + 12) % 12;
  const iv = (CHORDS.find(([q]) => q === m[3]) || [0, /^m/.test(m[3]) ? [0, 3, 7] : [0, 4, 7]])[1];
  return iv.map((i) => (r + i) % 12);
}
// Lleva una nota a la escala (al vecino más cercano, prefiriendo bajar)
export function snapToKey(p, key) { if (!key || key.scale.includes(p % 12)) return p; for (const d of [-1, 1, -2, 2]) if (key.scale.includes((p + d + 1200) % 12)) return p + d; return p; }
export function parseKey(txt) {
  const n = String(txt || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const m = n.match(/\b(do|re|mi|fa|sol|la|si|[a-g])\s*(#|sostenido|b|bemol|♭)?\s*(m\b|menor|minor|mayor|major)?/); if (!m) return null;
  const base = { do: 0, re: 2, mi: 4, fa: 5, sol: 7, la: 9, si: 11, c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }[m[1]];
  const acc = m[2] === "#" || m[2] === "sostenido" ? 1 : m[2] ? -1 : 0, root = (base + acc + 12) % 12, minor = !!m[3] && /^(m|menor|minor)$/.test(m[3]);
  return { root, minor, flat: FLAT_KEYS.has((minor ? 1 : 0) + ":" + root), scale: (minor ? MIN : MAJ).map((i) => (root + i) % 12), name: (FLAT_KEYS.has((minor ? 1 : 0) + ":" + root) ? ES_FL : NOTE_ES)[root] + (minor ? " menor" : " mayor") };
}

// ---------- Base de conocimiento que leen los mentores ----------
export const KNOWLEDGE = `BASE MUSICAL (úsala para que tus propuestas suenen bien de verdad):
ARMONÍA
- Piensa en grados. Mayor: I ii iii IV V vi vii°. Menor natural: i ii° III iv v VI VII (en menor usa V o V7 mayor para tensión fuerte antes de volver a i).
- Progresiones que funcionan: pop I–V–vi–IV (C G Am F); emotiva vi–IV–I–V; menor épica i–VI–III–VII (Am F C G); oscura i–iv–v o i–VI–iv–V; trap y drill: 2 acordes (i–VI o i–iv) en loop con melodía oscura; reggaetón/dembow: i–VI–III–VII o i–iv–VII–III; R&B/neo soul: acordes con séptima y novena (Fmaj7 Em7 Dm9 G13), ii–V–I, mucho iv menor prestado; gospel: IV–iii–ii–I, IV–IVm–I, pasos con disminuidos (C C#dim Dm7 G7), plagal IV–I; flamenco: cadencia andaluza i–VII–VI–V (Am G F E) en modo frigio, E con 7 y b9; cine/épico: i–VI–III–VII, VI–VII–i, notas pedal (el bajo se queda en la tónica mientras cambian los acordes), subir medio tono o un tono el último coro; K-pop/pop asiático: IV–V–iii–vi ("royal road", Fmaj7 G7 Em7 Am).
- Las notas del acorde van en los tiempos fuertes (1 y 3); las de paso entre acordes van en tiempos débiles. Los acordes cambian normalmente en el tiempo 1 del compás, cada 1 o 2 compases.
- Conducción de voces: entre acordes mueve cada voz lo menos posible (inversiones). Acordes de piano/pad entre C3 y C5, con el bajo una o dos octavas abajo.
MELODÍA Y GANCHO
- Un gancho es corto (1–2 compases), se repite y varía: motivo, repetición, variación, cierre. Pregunta y respuesta: frase que sube y queda abierta, frase que baja y cierra en la tónica.
- Mezcla pasos (notas vecinas) con pocos saltos; después de un salto grande vuelve por pasos en dirección contraria. Deja silencios para respirar.
- Rango cómodo de voz femenina: A3–E5 (pecho hasta C5, luego mezcla/falsete). Coro más alto que el verso (una tercera o quinta más arriba) para que suba la energía.
- Ritmo de la letra: sílabas en corcheas y semicorcheas; síncopa (empezar justo antes o después del tiempo) suena urbano y moderno.
BAJO Y 808
- El bajo toca la raíz del acorde en el tiempo 1 y suele seguir al bombo. 808 de trap: notas largas en la raíz, con deslizamientos de octava; entre E1 y E2. Reggaetón: bajo en el ritmo del dembow. House: bajo en contratiempo (en el "y" de cada tiempo). R&B: bajo melódico con notas de paso.
BATERÍA (16 pasos = semicorcheas de un compás; tiempo 1 = paso 1, tiempo 2 = paso 5, tiempo 3 = paso 9, tiempo 4 = paso 13)
- Boom bap 85–95: bombo 1 y 11, caja 5 y 13, hat en corcheas con swing. Trap 130–150 (se siente a la mitad): caja/clap solo en el paso 9, hats en semicorcheas con redobles de tresillos, bombo que sigue al 808. Drill 140–145: caja en pasos 4 y 12 del medio tiempo, hats deslizados, bombo sincopado. Reggaetón/dembow 88–100: bombo en 1 5 9 13, caja en 4 7 12 15. Afrobeats 100–115: bombo suave sincopado, rim/shaker con patrones de 3 contra 2. Pop 100–125: bombo en 1 y 9 con extras, palmas en 5 y 13. House 120–128: bombo en las 4 negras, hat abierto en contratiempos. Lo-fi 70–90: todo suave, swing, hats con velocidad baja. R&B lento 60–75: espacio, rim y snaps, hats con tresillos. Flamenco/rumba: palmas en contratiempo, bulería en 12 tiempos con acentos 3 6 8 10 12.
ARREGLO Y ESTRUCTURA
- Forma típica: intro 4–8 compases, verso 8–16, precoro 4–8, coro 8, verso 2, precoro, coro, puente 4–8, coro final más grande, outro 4–8. Un compás a 90 BPM dura 2,7 s; 8 compases ≈ 21 s.
- Energía: cada sección suma o quita capas. Verso con pocos elementos; coro con todo (acordes más abiertos, coros, hats más rápidos). Antes del coro, quita el bombo uno o dos tiempos (silencio) o pon un redoble.
- Intro: solo acordes con filtro (filter cerrado que se abre), un pedazo del gancho, o voz sola con reverb. Que en 4–8 compases ya se reconozca el mundo de la canción.
- Outro épico: repite el gancho y ve sumando capas (cuerdas "strings", coro "choir", pad, octavas arriba), pasa la batería a medio tiempo, o haz que caiga todo y quede un instrumento con reverb larga; puedes subir medio tono, alargar el último acorde, usar el VI–VII–i, o terminar en un acorde mayor sorpresa (Picardía). Los outros largos cuentan una segunda historia: otro tempo, otra batería, la misma melodía transformada.
COROS Y ARMONÍAS DE VOZ
- Segunda voz una tercera arriba o abajo dentro de la escala (no siempre exacta: ajusta para que sea nota del acorde); sexta abajo para sonido suave; quinta para algo épico o medieval; octava para engordar. Tres voces = las tres notas del acorde repartidas, la de arriba con la melodía.
- Coros de fondo ("uuh", "aah") con notas largas del acorde, y respuestas cortas a la voz principal. En la app: pista con inst "choir" (coro) o "strings"/"pad", o la pestaña Voz con el efecto "Cambio de tono" para duplicar la voz a otra altura.
VOZ Y EFECTOS
- Autotune: velocidad 0–10 ms para el efecto robot de trap/reggaetón; 30–60 ms para corrección natural en pop/R&B; la tonalidad del autotune tiene que ser la de la canción. Voz celestial: reverb larga (4–8 s) + chorus + delay ping-pong + un poco de "Cambio de tono" +12 mezclado bajo. Voz oscura: tono -3 a -12, filtro paso bajo, distorsión suave. Radio/teléfono: filtro pasa banda.
- Mezcla: graves solo en bajo y bombo (filtro paso alto a lo demás); la voz va arriba de todo; reverb y delay más en coros y fondos que en la voz principal; compresor en voz.
CÓMO ENSEÑAS
- Antes de proponer, mira el análisis: tonalidad, acordes por compás, rangos y lo que falta. Tus notas tienen que estar en la tonalidad (salvo que digas que usas una nota prestada a propósito) y caer en los acordes.
- Estructura tus consejos así: 1) lo que está bien y por qué; 2) lo que yo cambiaría y por qué (con la pista, el compás y el tiempo exactos); 3) qué hacer ahora en la app, paso a paso; 4) un bloque musica con la propuesta.
- Explica la teoría con palabras simples y un ejemplo; nombra las notas en español (Do, Re, Mi) y también en letra (C, D, E) la primera vez.
- Si no conoces una canción que te nombra (o no estás seguro de sus acordes exactos), dilo con honestidad, nunca inventes acordes "de" esa canción; pide que suba el audio en "Canción de referencia" para que la app saque el BPM, la tonalidad y los acordes, o que te describa cómo suena, y trabaja con eso.`;
