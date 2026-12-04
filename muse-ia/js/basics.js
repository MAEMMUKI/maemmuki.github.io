// Muse IA — panel "Básicos": puntos de partida por género, por tema y al azar.
import { GENRES, buildStarter, fromTheme } from "./genres.js";
import * as studio from "./studio.js";
import { $, esc, uid } from "./util.js";

const COLORS = ["#e5372a", "#0b7f86", "#f0b72f", "#7b5cd6", "#2f7fe0", "#d6457f", "#3a9d4a", "#c96a1b"];
let H;
function make(g, opts, label) {
  const st = buildStarter(g, opts), asNew = $("#basNew").checked;
  const tracks = st.tracks.map((t, i) => studio.mkTrack(t.type, { ...t, color: COLORS[i % COLORS.length], mute: !!t.mute, fx: (t.fx || []).map(([type, params]) => ({ type, params, on: true })) }));
  if (asNew) {
    studio.openProject({ id: uid(), name: `${label || g.n} en ${st.keyName}`, bpm: st.bpm, bars: st.bars, tracks, master: [] });
  } else {
    studio.applyTo((P) => { P.bpm = st.bpm; P.bars = Math.max(P.bars, st.bars); for (const t of tracks) { t.name = t.name + " (" + g.n.split(" ")[0] + ")"; P.tracks.push(t); } });
  }
  $("#basMsg").innerHTML = `<b>${esc(g.n)}</b> en ${esc(st.keyName)}, ${st.bpm} BPM. Acordes: ${esc(st.progName)}. La pista "Idea de melodía" está silenciada: quítale la M si quieres oírla. ${esc(g.d)}`;
  H.toast("Listo. Dale a Reproducir y empieza a cambiarlo a tu gusto.", 4000);
}
export function initBasics(helpers) {
  H = helpers;
  $("#basGrid").innerHTML = GENRES.map((g) => `<button class="gcard" type="button" data-g="${g.id}"><b>${esc(g.n)}</b><small>${esc(g.d)}</small><small class="bpm">${g.bpm[0]}–${g.bpm[1]} BPM</small></button>`).join("");
  $("#basGrid").onclick = (e) => { const b = e.target.closest("[data-g]"); if (!b) return; const g = GENRES.find((x) => x.id === b.dataset.g); make(g, { mutate: false }); };
  $("#basRandom").onclick = () => { const t = $("#basTheme").value.trim(); const { g, opts } = t ? fromTheme(t) : { g: GENRES[Math.floor(Math.random() * GENRES.length)], opts: { mutate: true } }; make(g, opts, t ? `"${t.slice(0, 30)}"` : null); };
  $("#basAsk").onclick = () => { const t = $("#basTheme").value.trim(); H.advise(t ? `Quiero empezar una canción sobre este tema: "${t}". Propónme un ritmo y una base para arrancar (género, BPM, tonalidad, acordes, bajo, batería y una idea de gancho) y explícame por qué encaja con el tema. Arma el bloque completo como canción nueva.` : "Sorpréndeme: propónme una base para empezar una canción nueva (género, BPM, tonalidad, acordes, bajo, batería y una idea de gancho) y explícame la idea."); $("#advOut").scrollIntoView({ behavior: "smooth", block: "nearest" }); };
  $("#basOpen").onclick = () => { const c = $("#basCard"); c.hidden = !c.hidden; };
  $("#basClose").onclick = () => ($("#basCard").hidden = true);
}
