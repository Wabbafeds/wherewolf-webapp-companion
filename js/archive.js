// The list of what has been saved.

import { S, tr } from "./state.js";
import { saved, store } from "./saves.js";
import { esc } from "./ui.js";

export function archiveView() {
  const setups = saved("setup"), games = saved("game"), days = (t) => new Date(t).toLocaleDateString(S.lang ? "it-IT" : "en-GB", { day: "numeric", month: "short", year: "numeric" });
  const orphans = [...new Set(games.map((g) => g.setup))].filter((n) => !setups.some((x) => x.name === n));
  const line = (x, here) => `<div class="row" style="border-top:1px solid var(--line);padding:6px 0"><button class="bare grow" style="text-align:start" data-a="open" data-id="${esc(x.id)}">${esc(x.name || tr("w_untitled"))}${here ? ` <span class="tag m">\u2713</span>` : ""}<br><span class="hint">${esc(days(x.updated))}</span></button>
    <button class="small" data-a="export" data-id="${esc(x.id)}">${esc(tr("w_export"))}</button><button class="small bad" data-a="remove" data-id="${esc(x.id)}">${esc(tr("w_delete"))}</button></div>`;
  const block = (name, setup) => { const mine = games.filter((g) => g.setup === name); return `<section class="card"><h3>${esc(name || tr("w_untitled"))}${setup ? "" : ` <span class="hint">${esc(tr("w_only_games"))}</span>`}</h3>
    ${setup ? line({ ...setup, name: tr("view_setup") }, S.ids.setup === setup.id && !S.game) : ""}${mine.length ? `<p class="hint" style="margin-top:8px">${esc(tr("w_games_of"))}</p>${mine.map((g) => line(g, S.ids.game === g.id && S.game)).join("")}` : ""}</section>`; };
  const old = games.length + setups.length > 2 && Date.now() - S.lastExport > 30 * 864e5 && S.lastExport;
  return `<div class="stack" style="max-width:820px;margin:auto"><h2>${esc(tr("w_archive"))}</h2>
    <p class="hint">${esc(tr(store.ok ? "w_archive_local" : "w_archive_none"))}${old ? ` <span class="do">${esc(tr("w_backup_old"))}</span>` : ""}</p>
    <div class="row"><button class="grow" data-a="import">${esc(tr("w_import"))}</button><button class="grow" data-a="exportAll"${setups.length + games.length ? "" : " disabled"}>${esc(tr("w_export_all"))}</button></div><p class="hint">${esc(tr("w_import_info"))}</p>
    <div class="row"><button style="flex:1 1 150px" data-a="saveSetup">${esc(tr("w_save_setup"))}</button>${S.game ? `<button style="flex:1 1 150px" data-a="saveGame">${esc(tr("w_save_game"))}</button><button style="flex:1 1 150px" data-a="saveGameAs">${esc(tr("w_save_as"))}</button>` : ""}</div>
    ${setups.map((x) => block(x.name, x)).join("")}${orphans.map((n) => block(n, null)).join("")}${setups.length + games.length ? "" : `<p>${esc(tr("w_archive_empty"))}</p>`}
    <button data-a="newSetup">${esc(tr("w_new"))}</button></div>`;
}
