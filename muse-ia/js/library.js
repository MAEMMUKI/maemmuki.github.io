// Muse IA — Biblioteca: tus canciones, guardado permanente y copia de seguridad (.zip) para no perder nada.
import { $, esc, ls, uid, makeZip, takesDB } from "./util.js";
import * as studio from "./studio.js";

let H;
const PREFIX = "muse4-", SKIP = new Set(["muse4-apiKey"]);
export async function saveFile(filename, blob, dlP) {
  const dl = dlP ? await dlP : null;
  if (dl) { await dl.save({ filename, data: blob }); return; }
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function readZip(buf) {
  const dv = new DataView(buf), out = {}, dec = new TextDecoder(); let i = 0;
  while (i + 30 <= buf.byteLength && dv.getUint32(i, true) === 0x04034b50) {
    const method = dv.getUint16(i + 8, true), size = dv.getUint32(i + 18, true), nl = dv.getUint16(i + 26, true), xl = dv.getUint16(i + 28, true);
    const name = dec.decode(new Uint8Array(buf, i + 30, nl)), start = i + 30 + nl + xl;
    if (method !== 0) throw new Error("Este .zip está comprimido; usa la copia tal como la descargaste de Muse IA.");
    out[name] = new Uint8Array(buf, start, size); i = start + size;
  }
  return out;
}
async function backup() {
  H.toast("Preparando tu copia…", 20000);
  const data = {}; for (let k = 0; k < localStorage.length; k++) { const key = localStorage.key(k); if (key.startsWith(PREFIX) && !SKIP.has(key)) data[key] = localStorage.getItem(key); }
  const takes = await takesDB.all(), files = [], meta = [];
  for (const t of takes) { const { blob, ...m } = t; if (!blob) continue; const path = "grabaciones/" + t.id + (/(wav)/.test(t.mime || "") ? ".wav" : /mp4|m4a/.test(t.mime || "") ? ".m4a" : /ogg/.test(t.mime || "") ? ".ogg" : ".webm"); files.push({ name: path, data: new Uint8Array(await blob.arrayBuffer()) }); meta.push({ ...m, path }); }
  const manifest = { app: "muse-ia", v: 1, date: new Date().toISOString(), data, takes: meta };
  files.unshift({ name: "muse-ia.json", data: new TextEncoder().encode(JSON.stringify(manifest)) });
  const name = "Muse IA copia " + new Date().toISOString().slice(0, 10) + ".zip";
  try { await saveFile(name, new Blob([makeZip(files)], { type: "application/zip" }), H.dlP); ls.set("lastBackup", Date.now()); renderLib(); H.toast("Copia lista: " + name + ". Guárdala en tu Drive o en tu PC.", 6000); }
  catch (e) { H.toast(e && e.code === "declined" ? "Descarga cancelada." : "No pude guardar la copia."); }
}
async function restore(file) {
  try {
    const z = readZip(await file.arrayBuffer()); const man = JSON.parse(new TextDecoder().decode(z["muse-ia.json"]));
    if (!man || man.app !== "muse-ia") throw new Error("Este archivo no es una copia de Muse IA.");
    const mine = ls.get("projects", []), theirs = JSON.parse(man.data[PREFIX + "projects"] || "[]");
    for (const [k, v] of Object.entries(man.data)) if (!SKIP.has(k) && k !== PREFIX + "projects") { if (k.startsWith(PREFIX + "chat-") && localStorage.getItem(k)) { const a = JSON.parse(localStorage.getItem(k)), b = JSON.parse(v); if (b.length > a.length) localStorage.setItem(k, v); } else localStorage.setItem(k, v); }
    const merged = [...mine]; for (const p of theirs) if (!merged.find((x) => x.id === p.id)) merged.push(p); ls.set("projects", merged);
    let n = 0; for (const t of man.takes || []) { const d = z[t.path]; if (!d) continue; const { path, ...m } = t; await takesDB.put({ ...m, blob: new Blob([d], { type: t.mime || "audio/webm" }) }); n++; }
    H.toast(`Copia restaurada: ${theirs.length} canciones y ${n} grabaciones. Recargando…`, 4000); setTimeout(() => location.reload(), 1500);
  } catch (e) { H.toast("No pude restaurar: " + (e.message || e), 6000); }
}
export function renderLib() {
  const list = ls.get("projects", []), cur = studio.snapshot().id;
  $("#libSongs").innerHTML = list.length ? list.map((x) => { const p = ls.get("proj-" + x.id, null); if (!p) return ""; const dur = (p.bars * 240) / p.bpm; return `<div class="row" data-id="${esc(x.id)}"><div><b>${esc(p.name)}</b>${x.id === cur ? ` <small class="tag">abierta</small>` : ""}<small>${p.tracks.length} pistas · ${p.bars} compases · ${p.bpm} BPM · ${Math.floor(dur / 60)}:${String(Math.floor(dur % 60)).padStart(2, "0")}</small></div><div class="acts"><button class="btn" type="button" data-a="open">Abrir</button><button class="btn" type="button" data-a="dup">Duplicar</button><button class="btn" type="button" data-a="del">Borrar</button></div></div>`; }).join("") : `<p class="empty">Todavía no hay canciones.</p>`;
  const lb = ls.get("lastBackup", 0);
  $("#libState").textContent = (H.persisted ? "Guardado permanente activado en este navegador. " : "El navegador podría borrar datos si se queda sin espacio: haz copias. ") + (lb ? "Última copia: " + new Date(lb).toLocaleDateString("es") + "." : "Aún no has hecho ninguna copia.");
}
export async function initLibrary(helpers) {
  H = helpers;
  try { if (navigator.storage && navigator.storage.persist) H.persisted = (await navigator.storage.persisted()) || (await navigator.storage.persist()); } catch (_) {}
  $("#libBackup").onclick = backup;
  $("#libRestore").onchange = (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) restore(f); };
  $("#libSongs").onclick = (e) => {
    const b = e.target.closest("[data-a]"); if (!b) return; const id = b.closest(".row").dataset.id, p = ls.get("proj-" + id, null); if (!p) return;
    if (b.dataset.a === "open") { studio.openProject(p); H.setTab("estudio"); }
    if (b.dataset.a === "dup") { const np = { ...JSON.parse(JSON.stringify(p)), id: uid(), name: (p.name + " (copia)").slice(0, 60) }; ls.set("proj-" + np.id, np); const l = ls.get("projects", []); l.unshift({ id: np.id, name: np.name }); ls.set("projects", l); renderLib(); }
    if (b.dataset.a === "del") { if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "¿Seguro?"; return; } if (id === studio.snapshot().id) { H.toast("Esa es la canción abierta: bórrala desde el Estudio."); return; } ls.set("projects", ls.get("projects", []).filter((x) => x.id !== id)); try { localStorage.removeItem(PREFIX + "proj-" + id); } catch (_) {} renderLib(); }
  };
  renderLib();
}
