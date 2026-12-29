// The setup screen: choosing and excluding roles, and the lines that tell the players what is excluded.

import { emblem, factionEmblem, pictures, takenAway } from "./art.js";
import { allIds, D, FACTIONS, kind, NEVER_TOGETHER, ROLES, stepsFor } from "./data.js";
import { byName, excludedRole, facName, factionOrder, L, monacoPool, monacoShown, playerRoles, possibleIds, roleName, S, selectedIds, tags, tr } from "./state.js";
import { esc, ICON, toast } from "./ui.js";
import { render } from "./app.js";

function groupsOf(fid, rids) {
  const groups = FACTIONS[fid]?.groups || [];
  if (!groups.length) return [{ roles: rids.sort(byName) }];
  const left = new Set(rids), out = [];
  for (const g of groups) {
    const roles = g.roles.filter((r) => left.delete(r));
    if (roles.length) out.push({ title: L(g.names), roles });
  }
  if (left.size) out.push({ title: tr("other_roles_group"), roles: [...left].sort(byName) });
  return out;
}

function roleRow(rid, special) {
  const r = ROLES[rid], on = S.setup.selected.has(rid), ex = S.setup.excluded.has(rid), open = S.ui.info.has(rid);
  return `<div class="rolebox" data-role="${rid}"><div class="role${ex ? " off" : ""}">
    <label class="pick${S.setup.random.has(rid) ? " rand" : ""}"><input type="checkbox" id="r-${rid}" data-c="pick" data-id="${rid}"${on ? " checked" : ""}>${emblem(rid)}<span>${esc(roleName(rid))}${tags(r)}</span></label>
    <button class="sq bare soft" data-a="info" data-id="${rid}" aria-expanded="${open}" aria-label="${esc(tr("w_what"))}: ${esc(roleName(rid))}">?</button>
    ${special ? "" : `<label class="ex" title="${esc(tr("exclude_role_label"))}"><input type="checkbox" id="x-${rid}" data-c="exclude" data-id="${rid}"${ex ? " checked" : ""} aria-label="${esc(tr("exclude_role_label"))}: ${esc(roleName(rid))}">${ICON.ban}</label>`}
  </div>${open ? aboutCard(rid) : ""}${rid === "monaco" && on ? monkBox() : ""}</div>`;
}
/** What a card does, beside its picture or symbol. The pencil on it opens what can be done with the picture. */
const aboutCard = (rid) => `<div class="about"><div class="pic">${pictures[rid] ? `<img src="${pictures[rid]}" alt="">` : emblem(rid, "mid")}<button data-a="picture" data-id="${rid}" aria-label="${esc(tr("w_picture_edit"))}: ${esc(roleName(rid))}" title="${esc(tr("w_picture_edit"))}">${ICON.edit}</button></div><p>${esc(L(ROLES[rid].description))}</p></div>`;
export const pictureSheet = (rid) => `<div class="stack"><div class="row">${emblem(rid, "mid")}<h2 class="grow">${esc(roleName(rid))}</h2><button class="sq bare" data-a="closeSheet" aria-label="${esc(tr("w_close"))}">\u2715</button></div>
  <button class="main" data-a="addPicture" data-id="${rid}">${esc(tr(pictures[rid] ? "w_picture_change" : "w_picture_add"))}</button>${pictures[rid] ? `<button data-a="dropPicture" data-id="${rid}">${esc(tr("w_picture_drop"))}</button>` : takenAway().includes(rid) ? `<button data-a="backPicture" data-id="${rid}">${esc(tr("w_picture_back"))}</button>` : ""}
  <p class="hint">${esc(tr("w_picture_here"))}</p></div>`;
/** Right under the Monk: the roles he will be shown. */
function monkBox() {
  const shown = monacoShown();
  return `<details class="tell"${S.ui.monaco ? " open" : ""} data-t="monaco"><summary>${esc(tr("monaco_reveal_group"))} (${shown.length})<small>${esc(shown.map(roleName).join(", ") || tr("monaco_no_roles_picked_label"))}</small></summary>
    <p class="hint">${esc(tr("w_monaco_info"))}</p>
    <div class="opts">${monacoPool().map((r) => `<label><input type="checkbox" id="k-${r}" data-c="monaco" data-id="${r}"${S.setup.monaco.has(r) ? " checked" : ""}>${esc(roleName(r))}</label>`).join("")}</div></details>`;
}

/** A faction (or the Spirits, or the Talismans) that can be folded away. Folded, it still tells who is in the game. */
function sectionBox(key, title, rids, off, extra, inside) {
  const mine = rids.filter((r) => S.setup.selected.has(r)), closed = S.closed.includes(key);
  const names = [...mine].sort(byName).map(roleName).join(", ") || tr("w_none_in");
  const special = !(key in FACTIONS);         // Spirits and Talismans: those not chosen are excluded without having to say so
  const line = off ? tr("w_excluded") : special ? !mine.length ? tr("w_special_none") : closed ? names : tr(mine.length < rids.length ? "w_special_some" : "w_in_game", { n: mine.length, total: rids.length }) : closed ? names : mine.length ? tr("w_in_game", { n: mine.length, total: rids.length }) : tr("w_none_in");
  return `<section class="fac${closed ? " closed" : ""}${off ? " gone" : ""}" data-fac="${key}"><div class="head"><button class="fold" id="fold-${key}" data-a="fold" data-id="${key}" aria-expanded="${!closed}"${off ? " disabled" : ""}>
    <svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>${factionEmblem(key)}<span><b>${esc(title)}</b><small class="${mine.length && !off ? "has" : ""}">${esc(line)}</small></span></button>${special ? "" : `<button class="sq bare soft" id="w-${key}" data-a="info" data-id="f:${key}" aria-expanded="${S.ui.info.has(`f:${key}`)}" aria-label="${esc(tr("w_how_wins"))}: ${esc(title)}">?</button>`}${extra}</div>${!special && S.ui.info.has(`f:${key}`) ? winInfo(key) : ""}<div class="inside">${inside}</div></section>`;
}

/** How a Faction wins, with those of its roles that win in their own way. */
function winInfo(fid) {
  const own = allIds.filter((r) => ROLES[r].faction === fid && ROLES[r].win_condition).sort(byName);
  const general = FACTIONS[fid].win_conditions && !own.length ? `<p>${esc(L(FACTIONS[fid].win_conditions))}</p>` : "";
  return `<div class="about wins"><b>${esc(tr("w_how_wins"))}</b>${general}${own.map((r) => `<p><i>${esc(roleName(r))}</i>: ${esc(L(ROLES[r].win_condition))}</p>`).join("")}</div>`;
}

export function setupView() {
  const p = S.setup, fids = factionOrder(allIds.filter((r) => kind(r) === "role").map((r) => ROLES[r].faction));
  const factions = fids.map((fid) => {
    const rids = allIds.filter((r) => kind(r) === "role" && ROLES[r].faction === fid), off = p.factions.has(fid);
    const exclude = `<label class="ex"><input type="checkbox" id="f-${fid}" data-c="faction" data-id="${fid}"${off ? " checked" : ""}>${ICON.ban}${esc(tr("exclude_role_label"))}</label>`;
    return sectionBox(fid, facName(fid), rids, off, exclude, off ? "" : groupsOf(fid, rids).map((g) => `<div class="block">${g.title ? `<div class="grp"><i>${esc(g.title)}</i>${g.roles.length > 1
      ? `<label class="ex"><input type="checkbox" data-c="group" id="g-${g.roles[0]}" data-id="${g.roles.join(" ")}"${g.roles.every((r) => p.excluded.has(r)) ? " checked" : ""}>${ICON.ban}${esc(tr("exclude_group_label"))}</label>` : ""}</div>` : ""}
      ${g.roles.map((r) => roleRow(r)).join("")}${g.roles.some((r) => ROLES[r].group && p.selected.has(r)) ? `<label class="tell"><input type="checkbox" id="tell" data-c="tell"${p.tell ? " checked" : ""}><span>${esc(tr("w_tell"))}<small>${esc(tr(p.tell ? "w_tell_yes" : "w_tell_no"))}</small></span></label>` : ""}</div>`).join(""));
  }).join("");
  const special = [["spirit", "spirits_section"], ["talisman", "talismans_section"]].map(([k, title]) => {
    const rids = allIds.filter((r) => kind(r) === k).sort(byName);
    return sectionBox(k, tr(title), rids, false, "", rids.map((r) => roleRow(r, true)).join(""));
  }).join("");
  const sel = selectedIds(), mine = playerRoles(), count = (k) => sel.filter((r) => ROLES[r][k]).length;
  const summary = [...factionOrder(mine.map((r) => ROLES[r].faction)).map((fid) => [facName(fid), mine.filter((r) => ROLES[r].faction === fid)]),
    ...Object.entries(SPECIAL).map(([k, title]) => [tr(title), sel.filter((r) => kind(r) === k)])].map(([title, names]) => {
    return !names.length ? "" : `<p><b>${esc(title)}</b> (${names.length}): ${esc(names.sort(byName).map((r) => L(ROLES[r].name)).join(", "))}</p>`;
  }).join("");
  const start = `<button class="main" style="width:100%;min-height:52px" data-a="toLive">${esc(tr(S.game ? "view_live" : "w_start"))} (${mine.length})</button>`;
  return `<div class="setup"><div class="left">
    <div class="bar"><input id="q" type="search" data-i="q" placeholder="${esc(tr("roles_search_placeholder"))}" aria-label="${esc(tr("roles_search_placeholder"))}" value="${esc(S.ui.q)}">
      <div class="chips"><label><input type="checkbox" id="only-m" data-c="onlyM"${S.ui.mystic ? " checked" : ""}>${esc(tr("filter_mystical_label"))}</label>
      <label><input type="checkbox" id="only-d" data-c="onlyD"${S.ui.dark ? " checked" : ""}>${esc(tr("filter_dark_aura_label"))}</label></div></div>
    <button class="bare small soft" style="justify-self:end;margin:-8px 0" data-a="foldAll">${esc(tr(S.closed.length ? "w_open_all" : "w_close_all"))}</button>
    ${factions}${special}</div>
  <div class="right">
    <section class="card stack"><div><h3>${esc(tr("selected_label"))}: ${mine.length}</h3><p class="hint">${esc(tr("w_mystic_short"))}: ${count("mystical")} &nbsp; ${esc(tr("w_dark_short"))}: ${count("dark_aura")}</p></div>
      <div class="hint">${summary || esc(tr("no_roles_selected"))}</div></section>
    <section class="card stack"><h3>${esc(tr("random_group"))}</h3><div class="row"><label class="grow row"><span class="soft grow">${esc(tr("w_random_label"))}</span>
      <input id="target" type="number" inputmode="numeric" min="1" max="60" data-i="target" value="${S.ui.target}" style="width:76px"></label></div>
      <div class="row"><button class="grow" data-a="random">${esc(tr("w_random_go"))}</button>${p.random.size ? `<button data-a="unrandom">${esc(tr("w_random_undo"))}</button>` : ""}</div></section>
    <div class="wide">${start}</div>
  </div></div><div class="go narrow">${start}</div>`;
}

/** Reminders of a phase; the one on remembering the Peasants' identities is pointless if they know them. */
export const remindersFor = (phase, sel) => stepsFor(D.reminders[phase], sel).filter((n) => !(n.id === "contadino_identity_note" && S.setup.tell));

export const SPECIAL = { spirit: "spirits_section", talisman: "talismans_section" };

/** What is excluded, in order: whole factions first, then the single roles of the others, faction by faction. */
export function excludedNow() {
  const fids = factionOrder(allIds.filter((r) => kind(r) === "role").map((r) => ROLES[r].faction)), whole = [], some = [];
  for (const fid of fids) {
    const rids = allIds.filter((r) => kind(r) === "role" && ROLES[r].faction === fid), out = rids.filter(excludedRole);
    if (out.length === rids.length) whole.push(fid);
    else if (out.length) some.push([fid, groupsOf(fid, out).flatMap((g) => g.roles)]);
  }
  const special = Object.entries(SPECIAL).map(([k, title]) => {
    const rids = allIds.filter((r) => kind(r) === k).sort(byName);
    return { kind: k, title: tr(title), here: rids.filter((r) => S.setup.selected.has(r)), away: rids.filter((r) => !S.setup.selected.has(r)) };
  });
  return { whole, some, special };
}
const listed = (names) => names.length > 1 ? `${names.slice(0, -1).join(", ")} ${tr("w_and")} ${names.at(-1)}` : names[0];

/** The same, in sentences to read aloud exactly as they are. */
function excludedSpeech() {
  const { whole, some, special: [spirits, talismans] } = excludedNow(), out = [];
  const real = whole.filter((f) => f !== "nessuna");
  if (real.length) out.push(tr(real.length > 1 ? "w_say_factions" : "w_say_faction", { names: listed(real.map(facName)) }));
  if (whole.includes("nessuna")) out.push(tr("w_say_none_all"));
  for (const [fid, rids] of some) {
    const key = fid === "nessuna" ? "w_say_none" : "w_say_roles";
    out.push(tr(rids.length > 1 ? key : key + "_1", { faction: facName(fid), names: listed(rids.map(roleName)) }));
  }
  out.push(tr(out.length ? "w_say_rest" : "w_say_nothing"));
  // Which Spirits are in the game is not told, which Talismans are is
  if (!spirits.here.length && !talismans.here.length) out.push(tr("w_say_no_special"));
  else {
    out.push(tr(spirits.here.length ? "w_say_spirits" : "w_say_no_spirits"));
    out.push(talismans.here.length ? tr(talismans.here.length > 1 ? "w_say_talismans" : "w_say_talisman", { names: listed(talismans.here.map(roleName)) }) : tr("w_say_no_talismans"));
  }
  return out;
}
const speechHtml = () => excludedSpeech().map((x) => `<p class="say">${esc(x)}</p>`).join("");
export const excludedSheet = () => `<div class="stack"><div class="row"><h2 class="grow">${esc(tr("w_excluded_title"))}</h2><button class="sq bare" data-a="closeSheet" aria-label="${esc(tr("w_close"))}">\u2715</button></div>${speechHtml()}</div>`;

/** Between the deal and the first night. */
export const announceView = () => `<section class="card stack announce"><p class="soft">${esc(tr("w_announce_info"))}</p><h2>${esc(tr("w_excluded_title"))}</h2>${speechHtml()}
  <button class="main" style="min-height:52px" data-a="begin">${esc(tr("w_begin"))}</button><p class="hint">${esc(tr("w_announce_later"))}</p></section>`;

export function filterRoles() {
  const q = S.ui.q.trim().toLowerCase(), any = q || S.ui.mystic || S.ui.dark;
  for (const box of document.querySelectorAll(".rolebox")) {
    const r = ROLES[box.dataset.role];
    box.hidden = Boolean((q && !roleName(box.dataset.role).toLowerCase().includes(q)) || (S.ui.mystic && !r.mystical) || (S.ui.dark && !r.dark_aura));
  }
  const empty = (el) => ![...el.querySelectorAll(".rolebox")].some((x) => !x.hidden);
  for (const el of document.querySelectorAll(".block")) el.hidden = empty(el);
  for (const el of document.querySelectorAll(".fac")) {
    el.hidden = Boolean(any) && empty(el);
    el.classList.toggle("closed", !any && S.closed.includes(el.dataset.fac));      // a search looks inside folded ones too
  }
}

/** Every change to the setup goes through here, so that a game in progress follows it. */
export function setupChanged() {
  if (S.game) { S.game.s.selected = selectedIds(); S.game.s.possible = possibleIds(); }
  render();
}

export function exclude(rid, on) {
  if (on) { S.setup.excluded.add(rid); S.setup.selected.delete(rid); S.setup.random.delete(rid); } else S.setup.excluded.delete(rid);
}

export const shuffle = (x) => {
  const a = [...x];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

export function fillAtRandom() {
  const p = S.setup;
  for (const r of p.random) p.selected.delete(r);
  p.random.clear();
  const manual = playerRoles();
  let need = S.ui.target - manual.length;
  if (need <= 0) { toast(tr("msg_target_too_small_body", { target: S.ui.target, manual_count: manual.length })); return setupChanged(); }
  const rivals = (r) => NEVER_TOGETHER.filter((g) => g.includes(r)).flat().filter((x) => x !== r);
  const chosen = [];
  for (const r of shuffle(possibleIds().filter((x) => kind(x) === "role" && !p.selected.has(x)))) {
    if (chosen.length === need) break;
    if (!rivals(r).some((x) => p.selected.has(x) || chosen.includes(x))) chosen.push(r);
  }
  if (chosen.length < need) toast(tr("msg_not_enough_roles_body", { need, available: chosen.length }));
  for (const r of chosen) { p.selected.add(r); p.random.add(r); }
  setupChanged();
}
