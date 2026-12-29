// Setups and games kept in this browser, and files to carry them elsewhere.

import { DAY } from "./rules.js";
import { dirty, fingerprint, makeDoc, readDoc, S, setupName, setupPrint, tr, uid } from "./state.js";
import { ask, askText, dialog, plain, toast } from "./ui.js";
import { isApple } from "./install.js";
import { go, render } from "./app.js";

// Every site of a GitHub account shares the same storage: other copies of the app, such as one for trials, keep theirs apart
const site = location.pathname.replace(/[^/]*$/, "").split("/").filter(Boolean).pop() || "";
const SPACE = ["", "wherewolf-webapp-companion"].includes(site) ? "ww." : `ww.${site}.`;

export const store = {
  ok: true,
  get(key, fallback) {
    try { const v = localStorage.getItem(SPACE + key); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(SPACE + key, JSON.stringify(value)); this.ok = true; } catch { this.ok = false; }
  },
};
try { localStorage.setItem(SPACE + "test", "1"); localStorage.removeItem(SPACE + "test"); } catch { store.ok = false; }

/** Saved setups and games: id -> {id, kind, name, setup, updated, doc} or {id, updated, gone}. */
export const library = store.get("library", {});
export const saved = (k) => Object.values(library).filter((x) => !x.gone && x.kind === k).sort((a, b) => b.updated - a.updated);

export function keep(entry) {
  library[entry.id] = entry;
  store.set("library", library);
  navigator.storage?.persist?.().catch(() => {});       // ask the browser not to clear them on its own
}

export function autosave() {
  store.set("current", { doc: makeDoc(), ids: S.ids, base: S.base, setupBase: S.setupBase, announce: S.announce, view: S.view, tab: S.tab, random: [...S.setup.random], order: null });
  store.set("prefs", { lang: S.lang, theme: S.theme, script: S.script, names: S.names, lastExport: S.lastExport, closed: S.closed, talk: S.talk, sort: S.sort });
}

export function saveSetup() {
  return (async () => {
    if (!S.setup.name) {
      const name = await askText(tr("w_name"), "");
      if (!name) return false;
      S.setup.name = name;
    }
    const twin = saved("setup").find((x) => x.name === S.setup.name && x.id !== S.ids.setup);
    if (twin && !await ask(tr("msg_overwrite_setup", { name: twin.name }))) return false;
    const old = library[S.ids.setup];
    let same = old && !old.gone && old.name === S.setup.name;
    if (old && !old.gone && !same && !twin) {            // the name was changed: is it still the same setup?
      const v = await dialog({ text: tr("w_renamed_q", { old: old.name, name: S.setup.name }),
        buttons: [["no", tr("w_cancel")], ["copy", tr("w_as_new")], ["same", tr("w_rename"), "main"]] });
      if (v === "no") return false;
      same = v === "same";
      const now = S.setup.name;
      S.setup.name = old.name;
      const clean = !dirty();                            // nothing but the name had changed
      S.setup.name = now;
      if (same && clean) S.base = fingerprint();
      if (same) for (const g of saved("game").filter((x) => x.setup === old.name)) keep({ ...g, setup: S.setup.name, updated: Date.now(), doc: { ...g.doc, name: S.setup.name } });
    }
    S.ids.setup = twin?.id || (same ? S.ids.setup : uid());
    keep({ id: S.ids.setup, kind: "setup", name: S.setup.name, setup: S.setup.name, updated: Date.now(), doc: makeDoc(false) });
    S.setupBase = setupPrint();
    if (!S.game) S.base = fingerprint();
    return savedOk(S.setup.name);
  })();
}

export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export async function saveGame(rename = false) {
  if (!S.game) return false;
  let entry = library[S.ids.game];
  if (!entry || entry.gone || rename) {
    const names = new Set(saved("game").filter((x) => x.setup === S.setup.name).map((x) => x.name));
    const start = entry && !entry.gone ? entry.name : `${tr("game_default_name")} ${today()}`;
    let name = start;
    for (let n = 2; !entry && names.has(name); n++) name = `${start} (${n})`;
    name = await askText(tr("msg_game_name"), name);
    if (!name) return false;
    const twin = saved("game").find((x) => x.setup === S.setup.name && x.name === name);
    if (twin && twin.id !== S.ids.game && !await ask(tr("msg_overwrite_game", { name }))) return false;
    entry = { id: twin?.id || uid(), kind: "game", name, setup: S.setup.name };
  }
  S.ids.game = entry.id;
  keep({ ...entry, updated: Date.now(), doc: makeDoc() });
  S.base = fingerprint();
  return savedOk(entry.name);
}

function savedOk(name) {
  toast(store.ok ? tr("w_saved", { name }) : tr("w_archive_none"));
  render();
  return store.ok;
}

/** True if what is on screen may be replaced. */
export async function mayLeave() {
  if (!dirty()) return true;
  const answer = await dialog({ text: tr("w_unsaved_q", { name: setupName() }),
    buttons: [["no", tr("w_cancel")], ["drop", tr("w_discard")], ["save", tr("w_save"), "main"]] });
  return answer === "drop" || (answer === "save" && await (S.game ? saveGame() : saveSetup()));
}

function show(read, ids) {
  S.setup = read.setup;
  S.game = read.game; S.shown = read.shown;
  S.ids = ids;
  S.ui.table = null;
  S.ui.far = ["", 0];
  S.ui.pick = {};
  S.base = fingerprint();
  S.setupBase = setupPrint();
  S.announce = false;
  go(S.game ? "live" : "setup");
  if (S.game) S.tab = S.game.s.phase === DAY ? "morning" : "calls";
  render();
}

export function openEntry(id) {
  const x = library[id];
  try {
    const read = readDoc(x.doc);
    const setup = saved("setup").find((y) => y.name === x.setup);
    show(read, x.kind === "game" ? { setup: setup?.id || null, game: id } : { setup: id, game: null });
  } catch (e) { toast(tr("msg_load_failed_body", { error: e.message })); }
}

export const canShare = (file) => Boolean(navigator.canShare?.({ files: [file] }));

/** Give a file out: through the device's Share menu if there is one, otherwise as a download. */
export async function deliver(file, share = true) {
  if (share && canShare(file)) {
    try { await navigator.share({ files: [file] }); return true; }
    catch (e) { if (e.name === "AbortError") return false; }        // closed without choosing; for anything else, download it
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([file], { type: "application/octet-stream" }));   // as a PDF, Firefox would open it instead of saving it
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return true;
}
/** From the Home Screen, iPhones only let files out through the Share menu. */
export const download = (name, text, type = "application/json") => deliver(new File([text], name, { type }), isApple);
export const fileName = (x) => x.replace(/[\\/:*?"<>|\x00-\x1f]/g, "").trim() || "Wherewolf";

export async function importFiles(files) {
  let n = 0;
  const bad = [];
  for (const f of files) {
    try {
      const data = JSON.parse(await f.text());
      const stem = f.name.replace(/\.json$/i, "");
      const items = Array.isArray(data.wherewolf_saves) ? data.wherewolf_saves : [{ doc: data }];
      for (const x of items) {
        const read = readDoc(x.doc), isGame = Boolean(read.game);
        const name = plain(x.name || (isGame ? stem : read.setup.name || stem)).slice(0, 80);
        if (!read.setup.name) x.doc.name = isGame ? "" : name;
        const setup = isGame ? read.setup.name : name;
        const twin = saved(isGame ? "game" : "setup").find((y) => y.name === name && y.setup === setup);
        const same = twin && JSON.stringify(twin.doc) === JSON.stringify(x.doc);
        if (!same) keep({ id: uid(), kind: isGame ? "game" : "setup", name: twin ? `${name} (2)` : name, setup: twin && !isGame ? `${name} (2)` : setup,
          updated: Number(x.updated) || Date.now(), doc: twin && !isGame ? { ...x.doc, name: `${name} (2)` } : x.doc });
        n++;
      }
    } catch { bad.push(f.name); }
  }
  toast([n ? tr("w_imported", { n }) : "", bad.length ? tr("w_import_bad", { names: bad.join(", ") }) : ""].filter(Boolean).join(" "));
  render();
}
