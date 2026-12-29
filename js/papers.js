// The two printable papers, and the script that follows the game on wide screens.

import { allIds, D, FACTIONS, kind, ROLES, stepsFor } from "./data.js";
import { byName, facName, factionOrder, L, monacoShown, possibleIds, roleName, S, selectedIds, setupName, tr } from "./state.js";
import { canShare, deliver, fileName } from "./saves.js";
import { $, esc } from "./ui.js";
import { makePdf } from "./pdf.js";
import { excludedNow, remindersFor } from "./setup.js";
import { compose, isDay, section, steps } from "./live.js";

const paperTags = (r) => (r.mystical ? ` <span class="m">${esc(tr("mystical_label"))}</span>` : "") + (r.dark_aura ? ` <span class="o">${esc(tr("dark_aura_label"))}</span>` : "");
const wrap = (tag, items) => items.length ? `<${tag}>${items.map((x) => `<li>${x}</li>`).join("")}</${tag}>` : "";

function storytellerPaper() {
  const sel = S.game ? S.game.s.selected : selectedIds(), possible = S.game ? S.game.s.possible : possibleIds();
  const names = (list) => list.map((r) => L(ROLES[r].name)).sort((a, b) => a.localeCompare(b)).join(", ");
  const roles = sel.filter((r) => kind(r) === "role");
  const roster = factionOrder(roles.map((r) => ROLES[r].faction)).map((fid) => `<h3>${esc(facName(fid))}</h3>${wrap("ul", roles.filter((r) => ROLES[r].faction === fid).sort(byName).map((r) => `<b>${esc(roleName(r))}</b>${paperTags(ROLES[r])}`))}`).join("")
    + [["spirit", "spirits_section"], ["talisman", "talismans_section"]].map(([k, t]) => { const x = sel.filter((r) => kind(r) === k).sort(byName); return x.length ? `<h3>${esc(tr(t))}</h3>${wrap("ul", x.map((r) => `<b>${esc(roleName(r))}</b>`))}` : ""; }).join("");
  const ex = excludedNow();
  const excluded = `<h3>${esc(tr("excluded_section"))}</h3>` + (ex.whole.length || ex.some.length || ex.special.some((x) => x.away.length) ? wrap("ul", [
    ...(ex.whole.length ? [`<b>${esc(tr("w_whole_factions"))}:</b> ${esc(ex.whole.map(facName).join(", "))}`] : []),
    ...ex.some.map(([fid, rids]) => `<b>${esc(facName(fid))}:</b> ${esc(rids.map(roleName).join(", "))}`),
    ...ex.special.filter((x) => x.away.length).map((x) => `<b>${esc(x.title)}:</b> ${esc(x.here.length ? x.away.map(roleName).join(", ") : tr("w_all_of_them"))}`)]) : `<p>${esc(tr("w_nothing_excluded"))}</p>`);
  const reminders = (phase, title, covers = true) => {
    const items = remindersFor(phase, sel).map((n) => {
      const who = (n.roles || []).filter((r) => sel.includes(r)).map((r) => L(ROLES[r].name)).join(", "), text = compose(n, sel);
      return text && `<b>${esc(L(n.name))}</b>${covers && (n.roles || []).length > 1 && who && who !== L(n.name) ? ` (${esc(who)})` : ""}: ${text}`;
    }).filter(Boolean);
    return items.length ? `<div class="em" data-key="${phase}"><h3>${esc(tr(title))}</h3>${wrap("ul", items)}</div>` : "";
  };
  const monk = !sel.includes("monaco") ? tr("monaco_not_selected_label") : monacoShown().length ? `${tr("monaco_roles_shown_label")}: ${names(monacoShown())}` : tr("monaco_no_roles_picked_label");
  const calls = (sec, list, title) => {
    const st = stepsFor(list, possible);
    if (!st.length && sec === "morning") return "";
    return `<h2>${esc(tr(title))}</h2>${st.length ? `<p class="keep"><em class="do">[${esc(tr("calls_legend"))}]</em></p>` : `<p>${esc(tr("no_roles_with_every_night"))}</p>`}` + st.map((x, i) => {
      const crew = [...x.roles, ...(x.also || [])].filter((r) => r in ROLES), here = crew.filter((r) => sel.includes(r)), away = crew.filter((r) => !sel.includes(r));
      const presence = crew.length > 1 ? [here.length ? `${esc(tr("in_game_label"))}: ${here.map((r) => `<b>${esc(L(ROLES[r].name))}</b>`).join(", ")}` : "",
        away.length ? `<span class="no">${esc(tr("not_in_game_label"))}: ${away.map((r) => `<s>${esc(L(ROLES[r].name))}</s>`).join(", ")}</span>` : ""].filter(Boolean).join(" \u2014 ") : "";
      return `<div class="call" data-key="${sec}/${x.id}"><h4>${i + 1}. ${esc(L(x.name))}${x.roles.some((r) => sel.includes(r)) ? "" : ` <span class="no">(${esc(tr("not_in_game_label").toLowerCase())})</span>`}</h4>
        ${presence ? `<p>${presence}</p>` : ""}<p>${compose(x, possible, sel)}</p>${x.id === "monaco" ? `<p><i>${esc(monk)}</i></p>` : ""}</div>`;
    }).join("");
  };
  return `<article class="paper"><section><h1>${esc(tr("title_storyteller"))}</h1><h2>${esc(tr("roles_in_game_section"))}</h2>${roster || `<p>${esc(tr("no_roles_selected"))}</p>`}${excluded}</section>
    <section class="page">${reminders("first_night", "first_night_reminders_title")}${calls("first_night", D.calls.first_night, "first_night_title")}</section>
    <section class="page">${reminders("every_night", "every_night_reminders_title")}${calls("every_night", D.calls.every_night, "every_night_title")}</section>
    <section class="page">${reminders("morning", "morning_reminders_title")}${calls("morning", D.calls.morning, "every_morning_title")}</section>
    <section class="page">${reminders("voting", "voting_reminders_title")}</section>
    <section class="page">${reminders("interactions", "interactions_reminders_title", false)}${reminders("end_game", "end_game_reminders_title")}</section></article>`;
}

function playersPaper() {
  const base = S.game ? S.game.s.possible : possibleIds();
  // Players know whether there are Spirits, not which: with any in the game, all of them are listed
  const possible = base.some((r) => kind(r) === "spirit") ? [...new Set([...base, ...allIds.filter((r) => kind(r) === "spirit")])] : base, roles = possible.filter((r) => kind(r) === "role"), fids = factionOrder(roles.map((r) => ROLES[r].faction));
  const entry = (r) => `<h4>${esc(L(r.name))}${paperTags(r)}</h4><p>${esc(L(r.description))}</p>`;
  // The Peasants are one card with several identities: they are described together
  const group = (rids) => {
    const cards = rids.map((r) => ROLES[r]).sort((a, b) => a.group_order - b.group_order);
    return `<h4>${esc(L(cards[0].group_name))}</h4><p>${esc(L(cards[0].group_intro))}</p>${cards.map((m) => `<p><i>${esc(L(m.name))}${paperTags(m)}:</i> ${esc(L(m.description))}</p>`).join("")}`;
  };
  const list = fids.map((fid) => {
    const here = roles.filter((r) => ROLES[r].faction === fid), grouped = here.filter((r) => ROLES[r].group);
    const items = here.filter((r) => !ROLES[r].group).map((r) => [roleName(r), entry(ROLES[r])]);
    if (grouped.length) items.push([L(ROLES[grouped[0]].group_name), group(grouped)]);
    return `<h2>${esc(facName(fid))}</h2>${items.sort((a, b) => a[0].localeCompare(b[0])).map((x) => x[1]).join("")}`;
  }).join("");
  const special = [["spirit", "spirits_section"], ["talisman", "talismans_section"]].map(([k, t]) => { const x = possible.filter((r) => kind(r) === k).sort(byName); return x.length ? `<section><h2>${esc(tr(t))}</h2>${x.map((r) => entry(ROLES[r])).join("")}</section>` : ""; }).join("");
  const win = (fid) => `<p><b>${esc(facName(fid))}</b>: ${esc(L(FACTIONS[fid]?.win_conditions || ""))}</p>` + wrap("ul", roles.filter((r) => ROLES[r].faction === fid && ROLES[r].win_condition).sort(byName).map((r) => `<b>${esc(L(ROLES[r].name))}</b>: ${esc(L(ROLES[r].win_condition))}`));
  const cats = ["human", "shadow", "independent"], catOf = (fid) => fid === "nessuna" ? null : FACTIONS[fid]?.category;
  const wins = cats.map((c) => { const x = fids.filter((f) => catOf(f) === c); return x.length ? `<h3>${esc(tr(`win_conditions_${c}_heading`))}</h3>${x.map(win).join("")}` : ""; }).join("") + fids.filter((f) => !cats.includes(catOf(f))).map(win).join("");
  const words = D.glossary.filter((g) => !g.roles || g.roles.some((r) => possible.includes(r)));
  return `<article class="paper"><section><h1>${esc(tr("title_player_reference"))}</h1>${list || `<p>${esc(tr("no_roles_selected"))}</p>`}</section>${special}
    <section><h2>${esc(tr("win_conditions_section"))}</h2>${wins}</section><section><h2>${esc(tr("glossary_section"))}</h2>${words.map((g) => `<h4>${esc(L(g.term))}</h4><p>${esc(L(g.definition))}</p>`).join("")}</section></article>`;
}

const paper = () => S.doc === "players" ? playersPaper() : storytellerPaper();

export function docsView() {
  return `<div class="stack" style="max-width:820px;margin:auto"><div class="tabs wrap">${[["storyteller", "preview_storyteller"], ["players", "preview_players"]].map(([v, k]) => `<button data-a="doc" data-v="${v}"${v === S.doc ? ' aria-current="true"' : ""}>${esc(tr(k))}</button>`).join("")}</div>
    <div class="row"><p class="hint" style="flex:1 1 100%">${esc(tr(S.doc === "players" ? "w_doc_info_players" : "w_doc_info"))}</p><button class="main grow" data-a="pdf">${esc(tr(canShare(new File([""], "a.pdf", { type: "application/pdf" })) ? "w_share_pdf" : "w_download_pdf"))}</button><button class="grow" data-a="print">${esc(tr("w_print"))}</button></div>${paper()}</div>`;
}

const paperName = () => `${setupName()} - ${tr(S.doc === "players" ? "preview_players" : "preview_storyteller")}`;

/** Make the PDF and hand it to the phone's Share menu, or download it where there is none. */
export const sharePaper = () => deliver(new File([makePdf(paper(), paperName())], `${fileName(paperName())}.pdf`, { type: "application/pdf" }));

export function printPaper() {
  const name = paperName();
  const old = document.title;
  $("paper").innerHTML = paper();
  document.title = name;                    // becomes the name of the PDF
  addEventListener("afterprint", () => { document.title = old; $("paper").innerHTML = ""; }, { once: true });
  print();
}

/** On a wide screen, the script stays beside the live game and follows it. */
let sideKey = "", sideNow = "";
export function drawSide() {
  const on = S.view === "live" && S.game && !S.ui.table && !S.announce && S.script;
  $("side").hidden = !on;
  $("body").classList.toggle("with-side", Boolean(on));
  if (!on) return;
  const s = S.game.s, key = JSON.stringify([s.selected, s.possible, S.lang, monacoShown(), excludedNow(), S.setup.tell]);
  if (key !== sideKey) { sideKey = key; sideNow = ""; $("side").innerHTML = storytellerPaper(); }
  const list = isDay() ? [] : steps(), now = isDay() ? (S.tab === "votes" ? "voting" : "morning") : `${section()}/${list[Math.min(s.step, list.length - 1)]?.id}`;
  if (now === sideNow) return;
  sideNow = now;
  $("side").querySelector(".now")?.classList.remove("now");
  const el = $("side").querySelector(`[data-key="${now}"]`) || $("side").querySelector(`[data-key^="${now}/"]`);
  if (el) { el.classList.add("now"); $("side").scrollTop += el.getBoundingClientRect().top - $("side").getBoundingClientRect().top - 90; }
}
