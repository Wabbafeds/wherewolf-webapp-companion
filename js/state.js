// What is on screen and what is being prepared, the language, and the document that gets saved.

import { allIds, D, DEFAULT_ROLES, FACTIONS, kind, ROLES } from "./data.js";
import { Game, readState } from "./rules.js";
import { esc, plain } from "./ui.js";
import { INFO } from "./live.js";

export const S = {
  lang: 1, theme: "blood", script: false, names: [], lastExport: 0, closed: [], talk: 300, sort: "recent",   // preferences
  shown: null,            // what the players' cards tell in this game; null = what suits its roles
  setup: emptySetup(), game: null, ids: { setup: null, game: null }, base: null, setupBase: null,
  announce: false,        // roles dealt, night not begun: the excluded ones are being read aloud
  view: "setup", tab: "calls", doc: "storyteller",
  ui: { info: new Set(), table: null, pick: {}, crime: {}, far: ["", 0], calls: false, q: "", mystic: false, dark: false, target: 10, order: null,
    find: { q: "", players: 0, groups: {}, open: false } },         // filters of the archive; groups: true = with, false = without,
};

export function emptySetup() {
  return { name: "", selected: new Set(DEFAULT_ROLES), random: new Set(), excluded: new Set(), factions: new Set(), monaco: new Set(),
    tell: false };          // do the Peasants know which identity they have?
}

export const L = (pair) => Array.isArray(pair) ? pair[S.lang] ?? pair[0] : String(pair ?? "");
export const tr = (key, vars) => {
  let text = key in D.texts ? L(D.texts[key]) : key;
  for (const [k, v] of Object.entries(vars || {})) text = text.split(`{${k}}`).join(v);
  return text;
};
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const byName = (a, b) => roleName(a).localeCompare(roleName(b));
export const roleName = (rid) => {
  const r = ROLES[rid];
  if (!r) return "?";
  return r.group && r.group_name ? `${L(r.group_name)} (${L(r.name)})` : L(r.name);
};
export const facName = (fid) => L(FACTIONS[fid].names);
export const factionOrder = (fids) => Object.keys(FACTIONS).filter((f) => fids.includes(f));
export const tags = (r) => (r.mystical ? `<span class="tag m" title="${esc(tr("w_mystic_short"))}">M</span>` : "")
  + (r.dark_aura ? `<span class="tag o" title="${esc(tr("w_dark_short"))}">${S.lang ? "O" : "D"}</span>` : "");

export const excludedRole = (rid) => S.setup.excluded.has(rid) || S.setup.factions.has(ROLES[rid].faction);
export const selectedIds = () => allIds.filter((r) => S.setup.selected.has(r));
export const playerRoles = () => selectedIds().filter((r) => kind(r) === "role");
export const possibleIds = () => allIds.filter((r) => kind(r) === "role" ? !excludedRole(r) : S.setup.selected.has(r));
export const monacoPool = () => possibleIds().filter((r) => kind(r) === "role" && !S.setup.selected.has(r)).sort(byName);
export const monacoShown = () => monacoPool().filter((r) => S.setup.monaco.has(r));

// -------------------------------------------------------------- documents
// What is saved, and what an exported file holds: a setup, with or without its live game.

export function makeDoc(withGame = true) {
  const p = S.setup;
  return {
    version: 1, selected: selectedIds(), excluded_roles: [...p.excluded].sort(),
    excluded_factions: [...p.factions].sort(), monaco_shown_ids: monacoShown().sort(), name: p.name, peasants_know: p.tell,
    live: withGame && S.game ? structuredClone(S.game.s) : null,
    shown: withGame && S.game ? S.shown : null,
  };
}

/** Read a document, which may come from an imported file. Throws if it is not one of ours. */
export function readDoc(doc) {
  if (!doc || typeof doc !== "object" || !Array.isArray(doc.selected)) throw new Error("not a Wherewolf file");
  const ids = (x) => (Array.isArray(x) ? x : []).filter((r) => typeof r === "string" && r in ROLES);
  const setup = emptySetup();
  setup.name = plain(doc.name).slice(0, 80);
  setup.factions = new Set((Array.isArray(doc.excluded_factions) ? doc.excluded_factions : []).filter((f) => f in FACTIONS));
  setup.excluded = new Set(ids(doc.excluded_roles).filter((r) => kind(r) === "role"));
  setup.selected = new Set(ids(doc.selected).filter((r) => !setup.factions.has(ROLES[r].faction)));
  setup.selected.forEach((r) => setup.excluded.delete(r));
  setup.monaco = new Set(ids(doc.monaco_shown_ids));
  setup.tell = doc.peasants_know === true;
  let game = null;
  if (doc.live) {
    const s = readState(doc.live);
    s.selected = ids(s.selected);
    s.possible = ids(s.possible);
    s.number = Math.max(1, Math.trunc(Number(s.number)) || 1);
    for (const p of s.players) {
      p.name = plain(p.name).slice(0, 60) || "?";
      p.note = plain(p.note);
      if (!(p.role in ROLES)) p.role = null;
      if (!(p.first_role in ROLES)) p.first_role = null;
    }
    game = new Game(s, ROLES, FACTIONS);
    game.alerts();                      // a file that cannot be played stops here
    game.tally("accuse");
  }
  const shown = game && Array.isArray(doc.shown) ? doc.shown.filter((k) => k in INFO) : null;
  return { setup, game, shown };
}

export function fingerprint() {
  const d = makeDoc();
  for (const k of ["selected", "excluded_roles", "excluded_factions", "monaco_shown_ids"]) d[k] = [...d[k]].sort();
  if (d.live) for (const k of ["step", "possible", "selected", "over_asked"]) delete d.live[k];
  delete d.shown;
  return JSON.stringify(d);
}
/** The setup alone, to tell whether that is saved too. */
export function setupPrint() {
  const d = makeDoc(false);
  for (const k of ["selected", "excluded_roles", "excluded_factions", "monaco_shown_ids"]) d[k] = [...d[k]].sort();
  return JSON.stringify(d);
}
export const dirty = () => S.base !== null && fingerprint() !== S.base;
export const setupName = () => S.setup.name || tr("w_untitled");
