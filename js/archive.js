// The list of what has been saved, with the filters to find one's way in it.

import { FACTIONS, kind, ROLES } from "./data.js";
import { NIGHT } from "./rules.js";
import { byName, facName, factionOrder, L, roleName, S, tr } from "./state.js";
import { saved, store } from "./saves.js";
import { SPECIAL } from "./setup.js";
import { $, esc } from "./ui.js";

const days = (t) => new Date(t).toLocaleDateString(S.lang ? "it-IT" : "en-GB", { day: "numeric", month: "short", year: "numeric" });
const counted = (n, key) => tr(n === 1 ? key + "_1" : key, { n });

/** What a saved setup or game holds: its cards by group (Factions first, then Spirits and Talismans) and how many are for the players. */
function contents(doc) {
  const cards = doc.selected.filter((r) => r in ROLES), roles = cards.filter((r) => kind(r) === "role"), groups = {};
  for (const fid of factionOrder(roles.map((r) => ROLES[r].faction))) groups[fid] = roles.filter((r) => ROLES[r].faction === fid).sort(byName);
  for (const k of Object.keys(SPECIAL)) if (cards.some((r) => kind(r) === k)) groups[k] = cards.filter((r) => kind(r) === k).sort(byName);
  return { cards, groups, players: roles.length };
}
const groupName = (key) => key in FACTIONS ? facName(key) : tr(SPECIAL[key]);

/** Every setup with its games. Games whose setup was not saved stand on their own, told by the latest of them. */
function everything() {
  const setups = saved("setup"), games = saved("game"), names = new Set(setups.map((x) => x.name));
  const lost = [...new Set(games.map((g) => g.setup))].filter((n) => !names.has(n)).map((name) => ({ name, setup: null }));
  return [...setups.map((x) => ({ name: x.name, setup: x })), ...lost].map((x) => {
    const mine = games.filter((g) => g.setup === x.name), main = x.setup || mine[0];
    return { ...x, id: main.id, games: mine, updated: Math.max(main.updated, ...mine.map((g) => g.updated)), ...contents(main.doc) };
  });
}

/** Those that pass the filters, in the chosen order. */
function chosen(all) {
  const { q, players, groups } = S.ui.find, words = q.trim().toLowerCase();
  const wanted = Object.entries(groups);
  const label = (x) => x.name || tr("w_untitled");
  return all.filter((x) => (!players || x.players === players)
    && wanted.every(([key, yes]) => (key in x.groups) === yes)
    && (!words || [label(x), ...x.games.map((g) => g.name), ...x.cards.map(roleName)].some((t) => t.toLowerCase().includes(words))))
    .sort({ recent: (a, b) => b.updated - a.updated, players: (a, b) => a.players - b.players || label(a).localeCompare(label(b)),
      name: (a, b) => label(a).localeCompare(label(b), undefined, { numeric: true }) }[S.sort] || (() => 0));
}
export const filtering = () => { const f = S.ui.find; return Boolean(f.q.trim() || f.players || Object.keys(f.groups).length); };

const small = (x) => `<button class="small" data-a="export" data-id="${esc(x.id)}">${esc(tr("w_export"))}</button><button class="small bad" data-a="remove" data-id="${esc(x.id)}">${esc(tr("w_delete"))}</button>`;

function gameLine(g) {
  const s = g.doc.live, here = S.game && S.ids.game === g.id;
  const state = !s ? "" : ` \u00b7 ${counted(s.players?.length || 0, "w_n_players")} \u00b7 ${s.ended ? tr("live_ended") : `${tr(s.phase === NIGHT ? "live_night" : "live_day")} ${s.number}`}`;
  return `<div class="row saved"><button class="bare" data-a="open" data-id="${esc(g.id)}">${esc(g.name)}${here ? ` <span class="tag m">\u2713</span>` : ""}<br><span class="hint">${esc(days(g.updated) + state)}</span></button>${small(g)}</div>`;
}

function card(x) {
  const open = S.ui.info.has("a-" + x.id), here = x.setup && S.ids.setup === x.setup.id && !S.game;
  const mystics = x.cards.filter((r) => ROLES[r].mystical).length, dark = x.cards.filter((r) => ROLES[r].dark_aura).length;
  return `<section class="card stack arch"><div class="row"><h3 class="grow">${esc(x.name || tr("w_untitled"))}${here ? ` <span class="tag m">\u2713</span>` : ""}</h3><b class="count">${esc(counted(x.players, "w_n_players"))}</b></div>
    <div class="pills">${Object.entries(x.groups).map(([key, r]) => `<span class="pill${key in FACTIONS ? "" : " x"}">${esc(groupName(key))} <b>${r.length}</b></span>`).join("")}</div>
    <p class="hint">${esc(`${tr("w_mystic_short")}: ${mystics} \u00b7 ${tr("w_dark_short")}: ${dark} \u00b7 ${x.setup ? days(x.setup.updated) : tr("w_only_games")}`)}</p>
    ${open ? `<div class="hint">${Object.entries(x.groups).map(([key, r]) => `<p><b>${esc(groupName(key))}</b>: ${esc(r.map((y) => ROLES[y].group ? roleName(y) : L(ROLES[y].name)).join(", "))}</p>`).join("")}</div>` : ""}
    <div class="row">${x.setup ? `<button class="small main" data-a="open" data-id="${esc(x.id)}">${esc(tr("w_open"))}</button>` : ""}<button class="small" id="a-${esc(x.id)}" data-a="info" data-id="a-${esc(x.id)}" aria-expanded="${open}">${esc(tr("w_roles"))} ${open ? "\u25b4" : "\u25be"}</button>${x.setup ? small(x.setup) : ""}</div>
    ${x.games.length ? `<div><p class="hint">${esc(tr("w_games_of"))}</p>${x.games.map(gameLine).join("")}</div>` : ""}</section>`;
}

function listHtml(all = everything()) {
  if (!all.length) return `<p>${esc(tr("w_archive_empty"))}</p>`;
  const some = chosen(all);
  const line = filtering() ? `<div class="row"><p class="hint grow">${esc(tr("w_found", { n: some.length, total: all.length }))}</p><button class="small" data-a="findClear">${esc(tr("w_clear_filters"))}</button></div>` : "";
  return line + some.map(card).join("");
}
/** While typing, only the list is drawn again, or the keyboard would close. */
export const refreshArchive = () => { $("saves").innerHTML = listHtml(); };

function filters(all) {
  const f = S.ui.find, sizes = [...new Set([...all.map((x) => x.players), ...(f.players ? [f.players] : [])])].sort((a, b) => a - b);
  const keys = [...Object.keys(FACTIONS), ...Object.keys(SPECIAL)].filter((k) => k in f.groups || all.some((x) => k in x.groups)), on = Object.keys(f.groups).length;
  const option = (v, text, now) => `<option value="${v}"${v === now ? " selected" : ""}>${esc(text)}</option>`;
  return `<section class="card stack"><input id="find" type="search" data-i="find" placeholder="${esc(tr("w_find"))}" aria-label="${esc(tr("w_find"))}" value="${esc(f.q)}">
    <div class="pair"><label><span class="soft">${esc(tr("live_players_title"))}</span><select id="find-n" data-c="findPlayers">${option(0, tr("w_any"), f.players)}${sizes.map((n) => option(n, `${n} (${all.filter((x) => x.players === n).length})`, f.players)).join("")}</select></label>
    <label><span class="soft">${esc(tr("w_sort"))}</span><select id="find-sort" data-c="findSort">${["recent", "players", "name"].map((k) => option(k, tr("w_sort_" + k), S.sort)).join("")}</select></label></div>
    <button class="small" id="find-fac" data-a="findOpen" aria-expanded="${f.open}">${esc(tr("w_factions_in"))}${on ? ` (${on})` : ""} ${f.open ? "\u25b4" : "\u25be"}</button>
    ${f.open ? `<p class="hint">${esc(tr("w_factions_how"))}</p><div class="picks">${keys.map((k) => { const v = f.groups[k]; return `<button class="small${v === true ? " yes" : v === false ? " no" : ""}" id="find-${k}" data-a="findGroup" data-id="${k}" aria-label="${esc(`${groupName(k)}: ${tr(v === true ? "w_with" : v === false ? "w_without" : "w_any")}`)}">${v === true ? "\u2713 " : v === false ? "\u2715 " : ""}${esc(groupName(k))}</button>`; }).join("")}</div>` : ""}</section>`;
}

export function archiveView() {
  const all = everything(), n = saved("setup").length + saved("game").length;
  const old = n > 2 && Date.now() - S.lastExport > 30 * 864e5 && S.lastExport;
  return `<div class="stack" style="max-width:820px;margin:auto"><h2>${esc(tr("w_archive"))}</h2>
    <div class="row"><button style="flex:1 1 150px" data-a="saveSetup">${esc(tr("w_save_setup"))}</button>${S.game ? `<button style="flex:1 1 150px" data-a="saveGame">${esc(tr("w_save_game"))}</button><button style="flex:1 1 150px" data-a="saveGameAs">${esc(tr("w_save_as"))}</button>` : ""}<button style="flex:1 1 150px" data-a="newSetup">${esc(tr("w_new"))}</button></div>
    ${all.length > 1 || filtering() ? filters(all) : ""}
    <div id="saves" class="stack">${listHtml(all)}</div>
    <section class="card stack"><p class="hint">${esc(tr(store.ok ? "w_archive_local" : "w_archive_none"))}${old ? ` <span class="do">${esc(tr("w_backup_old"))}</span>` : ""}</p>
    <div class="row"><button class="grow" data-a="import">${esc(tr("w_import"))}</button><button class="grow" data-a="exportAll"${n ? "" : " disabled"}>${esc(tr("w_export_all"))}</button></div><p class="hint">${esc(tr("w_import_info"))}</p></section></div>`;
}
