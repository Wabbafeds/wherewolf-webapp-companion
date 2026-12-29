// The page: drawing it, and what every button does. Elements say what they are for with data-a (click), data-c (change) and data-i (typing).

import { allIds, ROLES } from "./data.js";
import { ACTIONS, newPlayer } from "./rules.js";
import { dirty, emptySetup, fingerprint, L, playerRoles, readDoc, S, setupName, setupPrint, tr } from "./state.js";
import { autosave, download, fileName, importFiles, keep, library, mayLeave, openEntry, saved, saveGame, saveSetup, store, today } from "./saves.js";
import { $, ask, askMany, closeSheet, cover, dialog, esc, ICON, openSheet, plain, sheet, stayAwake, tell, toast } from "./ui.js";
import { exclude, excludedSheet, fillAtRandom, filterRoles, pictureSheet, setupChanged, setupView, shuffle } from "./setup.js";
import { dealInSecret, reveal, seats, showMonk, startGame, table } from "./players.js";
import { callsList, change, clock, crimeOutcome, directBurn, INFO, isDay, keepTalk, liveView, nextPhase, outcome, pickFor, playerSheet, refreshVotes, section, shownNow, statusText, steps, storeVotes, tick, toggleVoter, touched, votesOk, winnersText } from "./live.js";
import { docsView, drawSide, printPaper, sharePaper } from "./papers.js";
import { archiveView, refreshArchive } from "./archive.js";
import { assignSeat, closeLobby, isOpen, joinedText, lobbyActions, lobbySheet, renamed, resumeLobby, syncPhones, tidyLobby } from "./lobby.js";
import { byHand, cardsFor, loadPictures, pictures, setPicture, takenAway, unzip } from "./art.js";
import { isDragging, startDrag } from "./drag.js";
import { install, installHtml, startOffline } from "./install.js";

const THEMES = ["blood", "violet", "light"];

// ----------------------------------------------------------------- frames

const VIEWS = [["setup", "view_setup", "w_setup_short"], ["live", "view_live", "w_live_short"], ["docs", "w_docs", "w_docs_short"], ["archive", "w_archive", "w_archive"]];

export function go(view) {
  if (S.view !== view) { S.view = view; scrollTo(0, 0); }
}

// Leaving a text field redraws the page, but the tap that left it may be on a
// button: wait for it to land first, or that button would vanish under the finger.
let pressed = false, waiting = null, leavingField = false;
for (const [event, on] of [["pointerdown", true], ["pointerup", false], ["pointercancel", false]]) addEventListener(event, () => { pressed = on; }, true);
function renderSoon() {
  clearTimeout(waiting);
  waiting = setTimeout(() => pressed ? renderSoon() : render(), 250);
}

export function render() {
  if (isDragging()) return;                            // drawn when it is dropped
  if (leavingField) return renderSoon();
  clearTimeout(waiting);
  tidyLobby();
  const active = document.activeElement, focus = active?.id && active !== document.body ? active.id : null;
  const y = scrollY;
  document.documentElement.dataset.theme = S.theme;
  document.querySelector("meta[name=theme-color]").content = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();
  document.documentElement.lang = S.lang ? "it" : "en";
  document.title = `${setupName()} \u00b7 Wherewolf`;
  const here = (v) => v === S.view ? ' aria-current="page"' : "";
  const mark = (on) => on ? `<i class="dirty" title="${esc(tr("w_unsaved"))}"></i>` : "";
  const inGame = Boolean(S.view === "live" && S.game && !S.ui.table);
  $("top").innerHTML = `<input id="title" data-i="name" maxlength="80" value="${esc(S.setup.name)}" placeholder="${esc(tr("w_name_it"))}" aria-label="${esc(tr("w_name"))}" title="${esc(tr("w_rename_tip"))}" autocomplete="off" enterkeyhint="done">
    <div class="tabs">${VIEWS.map(([v, k]) => `<button data-a="go" data-v="${v}"${here(v)}>${esc(tr(k))}</button>`).join("")}</div><span class="gap"></span>
    <button class="sv${inGame ? " wide" : ""}" data-a="saveSetup" title="${esc(tr("w_save_setup"))} (Ctrl+S)">${esc(tr("w_save"))}${mark(setupPrint() !== S.setupBase)}</button>
    <button class="sv${inGame ? "" : " wide"}" data-a="saveGame" title="${esc(tr("w_save_game"))} (Ctrl+Shift+S)"${S.game ? "" : " disabled"}><span class="narrow">${esc(tr("w_save"))}</span><span class="wide">${esc(tr("w_save_game_short"))}</span>${mark(S.game && dirty())}</button>
    <button class="sq bare" data-a="cover" aria-label="${esc(tr("w_cover"))}" title="${esc(tr("w_cover"))}">${ICON.hide}</button>
    <button class="sq bare" data-a="menu" aria-label="${esc(tr("w_menu"))}" title="${esc(tr("w_menu"))}">${ICON.more}</button>`;
  $("nav").innerHTML = VIEWS.map(([v, , k]) => `<button data-a="go" data-v="${v}"${here(v)}>${ICON[v]}${esc(tr(k))}</button>`).join("");
  $("main").innerHTML = { setup: setupView, live: liveView, docs: docsView, archive: archiveView }[S.view]();
  if (S.view === "setup") filterRoles();
  if (S.view === "live") tick();
  drawSide();
  if ($("joined")) $("joined").textContent = joinedText();
  if (sheet) { const top = sheet.d.scrollTop; sheet.d.innerHTML = sheet.draw(); sheet.d.scrollTop = top; }
  if (focus) $(focus)?.focus({ preventScroll: true });
  if (Math.abs(scrollY - y) > 2) scrollTo(0, y);
  stayAwake();
  autosave();
  syncPhones();
}

/** One thing the menu can do: what it is and, below, what happens. */
const item = (action, icon, key, info, more = "") => `<button class="item" data-a="${action}" ${more}>${ICON[icon]}<span><b>${esc(tr(key))}</b><small>${esc(info)}</small></span></button>`;
const group = (key, items) => `<section class="menu"><h3>${esc(tr(key))}</h3>${items.join("")}</section>`;
function menuSheet() {
  const saved = (clean, key) => tr(clean ? "m_saved" : key), pick = (id, change, key, options) => `<label><span class="soft">${esc(tr(key))}</span><select data-c="${change}" id="${id}">${options.map(([v, label, on]) => `<option value="${v}"${on ? " selected" : ""}>${esc(label)}</option>`).join("")}</select></label>`;
  return `<div class="stack"><div class="row"><h2 class="grow">${esc(tr("w_menu"))}</h2><button class="sq bare" data-a="closeSheet" aria-label="${esc(tr("w_close"))}">\u2715</button></div>
  ${group("m_game", [item("lobby", "phone", "lb_title", isOpen() ? joinedText() : tr("m_lobby_closed")), item("excluded", "ban", "w_excluded_title", tr("m_excluded"))])}
  ${group("m_save", [item("saveSetup", "save", "w_save_setup", saved(setupPrint() === S.setupBase, "m_save_setup")), ...(S.game ? [item("saveGame", "save", "w_save_game", saved(!dirty(), "m_save_game"))] : [])])}
  ${group("m_again", [...(S.game ? [item("restart", "replay", "m_restart", tr("m_restart_info"))] : []), item("newSetup", "setup", "m_new", tr("m_new_info")), item("resetAll", "trash", "m_reset", tr("m_reset_info"))])}
  <section class="menu"><h3>${esc(tr("w_theme"))}</h3><div class="two">${pick("m-theme", "theme", "m_colors", THEMES.map((t) => [t, tr("theme_" + t), t === S.theme]))}${pick("m-lang", "lang", "w_language", [["1", "Italiano", S.lang], ["0", "English", !S.lang]])}</div>
    ${item("pictures", "image", "w_pictures", tr("m_pictures"))}
    <label class="item sidebox"><input type="checkbox" data-c="side" id="m-side"${S.script ? " checked" : ""}><span><b>${esc(tr("w_script_side"))}</b><small>${esc(tr("m_script"))}</small></span></label></section>
  ${installHtml()}<p class="hint">${esc(tr("w_about"))}</p></div>`;
}

let picFor = null;                      // the card a picture is being chosen for; null = many, by their names
const picturesSheet = () => {
  const n = Object.keys(pictures).length;
  return `<div class="stack"><div class="row"><h2 class="grow">${esc(tr("w_pictures"))}</h2><button class="sq bare" data-a="closeSheet" aria-label="${esc(tr("w_close"))}">\u2715</button></div>
    <p>${esc(tr("w_pictures_info"))}</p><p class="hint">${esc(tr("w_pictures_where"))}</p><p class="hint">${esc(tr("w_pictures_folder"))}</p><p>${esc(tr("w_pictures_n", { n }))}</p>
    <button class="main" data-a="addPictures">${esc(tr("w_pictures_add"))}</button>${n ? `<button class="bad" data-a="dropPictures">${esc(tr("w_pictures_drop"))}</button>` : ""}${takenAway().length ? `<button data-a="backPicture" data-id="">${esc(tr("w_pictures_back"))}</button>` : ""}</div>`;
};
async function addPictures(chosen) {
  const lost = [], files = [];
  for (const file of chosen) {
    if (!/\.zip$/i.test(file.name)) files.push(file);
    else try { files.push(...await unzip(file)); } catch (e) { console.error(e); lost.push(file.name); }
  }
  for (const file of files) {
    const ids = picFor ? [picFor] : cardsFor(file.name);
    try { for (const id of ids) await setPicture(id, file); } catch (e) { console.error(e); ids.length = 0; }
    if (!ids.length) lost.push(file.name);
  }
  render();
  if (lost.length) await tell(`${tr(picFor ? "w_picture_bad" : "w_pictures_lost")}\n\n${lost.slice(0, 12).join("\n")}${lost.length > 12 ? "\n..." : ""}`);
  else toast(tr("w_pictures_done"));
}

// ---------------------------------------------------------------- actions

const callNow = () => { const list = steps(); return list[Math.min(Math.max(0, S.game.s.step), list.length - 1)]; };
const movePlayer = (pid, d) => {
  const list = S.game.s.players, i = list.findIndex((p) => p.pid === pid), j = (i + d + list.length) % list.length;
  change(() => list.splice(j, 0, list.splice(i, 1)[0]));
};
function emptyAll() {
  S.setup = emptySetup();
  S.game = null;
  S.ids = { setup: null, game: null };
  S.ui.table = null;
  S.base = fingerprint();
  S.setupBase = setupPrint();
  S.announce = false;
  go("setup");
  scrollTo(0, 0);
}
const who = (d) => S.game.player(d.id);

const CLICK = {
  install, reload: () => location.reload(), later: () => { $("update").hidden = true; },
  go: (d) => { go(d.v); render(); },
  tab: (d) => { S.tab = d.v; render(); },
  doc: (d) => { S.doc = d.v; scrollTo(0, 0); render(); },
  menu: () => openSheet(menuSheet),
  closeSheet, cover, saveSetup: () => { closeSheet(); return saveSetup(); }, saveGame: () => { closeSheet(); return saveGame(); }, saveGameAs: () => saveGame(true),
  lobby: () => { closeSheet(); openSheet(lobbySheet); }, ...lobbyActions,
  info: (d) => { S.ui.info.has(d.id) ? S.ui.info.delete(d.id) : S.ui.info.add(d.id); render(); },
  random: fillAtRandom,
  unrandom: () => { for (const r of S.setup.random) S.setup.selected.delete(r); S.setup.random.clear(); setupChanged(); },
  toLive: () => { if (!playerRoles().length) return toast(tr("w_no_roles")); go("live"); render(); },
  newSetup: async () => { closeSheet(); if (await mayLeave()) { emptyAll(); render(); } },
  resetAll: async () => {
    closeSheet();
    if (!await ask(tr("m_reset_q")) || !await mayLeave()) return;
    S.names = [];
    if (isOpen()) closeLobby();
    emptyAll();
    render();
  },
  restart: async () => {                  // asked here, before preparing the new game, when there is still time to save
    closeSheet();
    const unsaved = dirty(), v = await dialog({ text: tr(unsaved ? "w_restart_unsaved" : "w_restart_saved") + (isOpen() ? ` ${tr("m_lobby_stays")}` : ""),
      buttons: [["no", tr("w_cancel")], ...(unsaved ? [["drop", tr("w_discard")], ["save", tr("w_save_game_short"), "main"]] : [["drop", tr("w_go_on"), "main"]])] });
    if (v === "no" || (v === "save" && !await saveGame())) return;
    S.ui.table = null; table(); go("live"); scrollTo(0, 0); render();
  },
  backToGame: () => { S.ui.table = null; render(); },
  // players before the game
  seat: (d) => { const t = table(); if (d.n > 0 && t.length < 80) t.push({ name: S.names[t.length] || "", role: "" }); else if (d.n < 0 && t.length > 1) t.pop(); render(); },
  deal: () => { const r = shuffle(playerRoles()); table().forEach((x, i) => { x.role = r[i] || ""; }); render(); },
  undeal: () => { table().forEach((x) => { x.role = ""; }); render(); },
  startGame: () => { const rows = seats(); return rows && startGame(rows); },
  dealSecret: dealInSecret,
  // game
  excluded: () => { closeSheet(); openSheet(excludedSheet); },
  begin: () => { S.announce = false; scrollTo(0, 0); render(); },
  undo: () => { S.game.undo(); S.ui.pick = {}; toast(tr("w_undo_done")); render(); },
  nextPhase,
  winners: () => { const over = S.game.gameOver(); return tell(over ? winnersText(over) : tr("live_not_over")); },
  endGame: () => { S.game.endGame(); touched(); },
  reopen: () => change(() => { S.game.s.ended = false; }),
  applyAlert: (d) => { const { msg, action } = S.game.alerts()[d.n]; change(action, msg); },
  hideAlert: (d) => { const { tag } = S.game.alerts()[d.n]; change(() => S.game.s.dismissed.push(tag)); },
  calls: () => openSheet(() => `<h3 style="margin-bottom:8px">${esc(tr("w_all_calls"))}</h3>${callsList(steps(), S.game.s.step)}`),
  call: (d) => { S.game.s.step = Number(d.n); closeSheet(); scrollTo(0, 0); render(); },
  step: (d) => {
    const s = S.game.s, n = Math.min(s.step, steps().length - 1) + Number(d.n);
    if (n >= steps().length) return nextPhase();
    if (n >= 0) { s.step = n; scrollTo(0, 0); render(); }
  },
  aim: (d) => {
    const pick = pickFor(callNow().id), n = ACTIONS[callNow().id][1] === "curse" ? 2 : 1, i = pick.pids.indexOf(d.id);
    pick.changed = true;
    if (!d.id) pick.pids = ["", ""];
    else if (i >= 0) pick.pids[i] = "";
    else { const free = pick.pids.slice(0, n).indexOf(""); pick.pids[free < 0 ? n - 1 : free] = d.id; }
    render();
    document.querySelector(".aims ~ .res")?.scrollIntoView({ block: "nearest" });          // what to answer must be in sight
  },
  nobody: () => { const st = callNow(); S.game.pointToNobody(st.id, st.name); touched(); },
  applyCall: () => {
    const st = callNow(), sid = st.id, out = outcome(sid), g = S.game;
    if (!out?.effect) return;
    const names = pickFor(sid).pids.filter(Boolean).map((x) => g.player(x).name).join(", ");
    g.apply(out, [`${st.name[0]} \u2192 ${names}`, `${st.name[1]} \u2192 ${names}`]);
    g.s.done[sid] = [...(ACTIONS[sid][1] === "attack" ? g.s.done[sid] || [] : []), ...out.messages];
    S.ui.pick = {};
    touched();
  },
  applyCrime: () => {
    const g = S.game, r = S.ui.crime.who, out = crimeOutcome(callNow().id);
    if (!out?.effect) return;
    g.apply(out, [`${g.roleName(r)[0]} uses their power.`, `${g.roleName(r)[1]} usa il potere.`]);
    S.ui.crime = {};
    toast(out.messages.map(L).join(" "));
    touched();
  },
  player: (d) => openSheet(() => playerSheet(d.id)),
  status: (d) => { S.game.setStatus(who(d), d.v); touched(); },
  quick: (d) => { const p = who(d); S.game.setStatus(p, d.v); touched(); toast(`${p.name}: ${statusText(S.game.player(p.pid)).toLowerCase()}`, true); },
  showInfo: () => { S.ui.showInfo = !S.ui.showInfo; render(); },
  shown: (d) => { const on = shownNow(); S.shown = Object.keys(INFO).filter((k) => k === d.id ? !on.includes(k) : on.includes(k)); render(); },
  shownAuto: () => { S.shown = null; render(); },
  fold: (d) => { S.closed = S.closed.includes(d.id) ? S.closed.filter((x) => x !== d.id) : [...S.closed, d.id]; render(); },
  foldAll: () => { S.closed = S.closed.length ? [] : [...document.querySelectorAll("[data-fac]")].map((x) => x.dataset.fac); render(); },
  moveUp: (d) => movePlayer(d.id, -1), moveDown: (d) => movePlayer(d.id, 1),
  addPlayer: () => {
    const s = S.game.s, n = s.players.length + 1, pid = `p${Math.max(0, ...s.players.map((p) => parseInt(p.pid.slice(1), 10) || 0)) + 1}`;
    change(() => s.players.push(newPlayer(pid, `${tr("live_player")} ${n}`)));
    openSheet(() => playerSheet(pid));
  },
  removePlayer: async (d) => {
    const p = who(d);
    if (!await ask(tr("live_confirm_remove", { name: p.name }))) return;
    closeSheet();
    change(() => {
      const s = S.game.s;
      S.game.giveSpirit(p, "");
      s.players = s.players.filter((q) => q !== p);
      s.accused = s.accused.filter((x) => x !== p.pid);
      s.winners = s.winners.filter((w) => w[1] !== p.pid);
      s.possessed_past = s.possessed_past.filter((x) => x !== p.pid);
      if (s.lovers?.includes(p.pid)) s.lovers = null;
      for (const t of Object.values(s.talismans)) if (t.holder === p.pid) t.holder = null;
      for (const st of Object.keys(s.votes)) { s.voters[st] ??= {}; S.game.setVoter(st, p.pid, []); S.game.setVotes(st, p.pid, 0); delete s.votes[st][p.pid]; }
      for (const st of Object.values(s.pointers)) for (const r of Object.keys(st)) st[r] = st[r].filter((x) => x !== p.pid);
    });
  },
  showMonk,
  showAgain: (d) => { const p = who(d); closeSheet(); return reveal([{ name: p.name, role: p.role }], true); },
  // votes
  whoVoted: (d) => { S.ui.who = S.ui.who === d.id ? null : d.id; render(); }, voter: (d) => { toggleVoter(d.id, d.v); render(); },
  vote: (d) => { const s = S.game.s, st = s.accused.length ? "runoff" : "accuse"; storeVotes(d.id, (Number(s.votes[st]?.[d.id]) || 0) + Number(d.n)); render(); },
  time: (d) => {
    const n = Number(d.n);
    if (clock.until) clock.until += n * 1000;
    else { const fresh = clock.left === clock.total; clock.left = Math.max(0, clock.left + n); if (fresh && clock.left) keepTalk(clock.left); }
    if (clock.until) { tick(); syncPhones(); } else render();
  },
  clock: () => { if (clock.until) { clock.left = Math.max(0, Math.ceil((clock.until - Date.now()) / 1000)); clock.until = 0; } else clock.until = Date.now() + (clock.left || clock.total) * 1000; render(); },
  clockReset: () => { clock.until = 0; clock.left = clock.total; render(); },
  toRunoff: async () => {
    const [accused] = S.game.computeAccused();
    if (!accused.length) return tell(tr("live_no_accused"));
    if (await votesOk("accuse")) { S.game.setAccused(accused); touched(); }
  },
  pickAccused: async () => {
    const pids = await askMany(tr("live_accused"), S.game.alive().map((p) => [p.pid, p.name]), tr("live_to_runoff"));
    if (pids?.length) { S.game.setAccused(pids, true); touched(); } else if (pids) toast(tr("w_nobody_accused"));
  },
  editAccused: () => openSheet(() => `<div class="stack"><h3>${esc(tr("live_accused"))}</h3><div class="opts">${S.game.alive().map((p) => `<label><input type="checkbox" id="ac-${esc(p.pid)}" data-c="accused" data-id="${esc(p.pid)}"${S.game.s.accused.includes(p.pid) ? " checked" : ""}>${esc(p.name)}</label>`).join("")}</div><button class="main" data-a="closeSheet">${esc(tr("w_ok"))}</button></div>`),
  backAccuse: () => change(() => { S.game.s.accused = []; }),
  directBurn,
  confirmBurn: async () => {
    if (!await votesOk("runoff")) return;
    const [pid, why] = S.game.computeBurned();
    if (await ask(`${L(why)}\n\n${tr("live_confirm_burn_q")}`)) { S.game.burn(pid); touched(); }
  },
  // papers and archive
  print: printPaper, pdf: sharePaper,
  open: async (d) => { if (await mayLeave()) openEntry(d.id); },
  export: (d) => { const x = library[d.id]; return download(fileName(x.name) + ".json", JSON.stringify(x.doc, null, 2)); },
  exportAll: async () => {
    const all = [...saved("setup"), ...saved("game")].map(({ kind: k, name, setup, updated, doc }) => ({ kind: k, name, setup, updated, doc }));
    if (await download(`Wherewolf ${today()}.json`, JSON.stringify({ wherewolf_saves: all }))) { S.lastExport = Date.now(); render(); }
  },
  import: () => $("file").click(),
  pictures: () => { closeSheet(); openSheet(picturesSheet); },
  picture: (d) => openSheet(() => pictureSheet(d.id)),
  addPictures: () => { picFor = null; $("pics").multiple = true; $("pics").click(); },
  addPicture: (d) => { picFor = d.id; $("pics").multiple = false; $("pics").click(); },
  dropPicture: async (d) => { await setPicture(d.id, byHand[d.id] ? null : false).catch(() => {}); render(); },
  backPicture: async (d) => { for (const id of d.id ? [d.id] : takenAway()) await setPicture(id, null).catch(() => {}); render(); },
  dropPictures: async () => {
    if (!await ask(tr("w_pictures_drop_q"))) return;
    for (const id of Object.keys(pictures)) await setPicture(id, false).catch(() => {});
    render();
  },
  findOpen: () => { S.ui.find.open = !S.ui.find.open; render(); },
  findGroup: (d) => {                     // any -> with -> without -> any
    const g = S.ui.find.groups;
    if (!(d.id in g)) g[d.id] = true; else if (g[d.id]) g[d.id] = false; else delete g[d.id];
    render();
  },
  findClear: () => { S.ui.find = { ...S.ui.find, q: "", players: 0, groups: {} }; render(); },
  remove: async (d) => {
    const x = library[d.id], games = x.kind === "setup" ? saved("game").filter((g) => g.setup === x.name) : [];
    if (!await ask(games.length ? tr("w_delete_setup_q", { name: x.name, n: games.length }) : tr("w_delete_q", { name: x.name || tr("w_untitled") }))) return;
    for (const y of [x, ...games]) {
      keep({ id: y.id, updated: Date.now(), gone: true });
      if (S.ids.game === y.id) S.ids.game = null;
      if (S.ids.setup === y.id) S.ids.setup = null;
    }
    render();
  },
};

const CHANGE = {
  pick: (d, el) => {
    const p = S.setup;
    p.random.delete(d.id);
    if (el.checked) { p.selected.add(d.id); p.excluded.delete(d.id); } else p.selected.delete(d.id);
    setupChanged();
  },
  exclude: (d, el) => { exclude(d.id, el.checked); setupChanged(); },
  group: (d, el) => { d.id.split(" ").forEach((r) => exclude(r, el.checked)); setupChanged(); },
  faction: (d, el) => {
    const p = S.setup;
    if (el.checked) { p.factions.add(d.id); for (const r of allIds) if (ROLES[r].faction === d.id) { p.selected.delete(r); p.random.delete(r); } } else p.factions.delete(d.id);
    setupChanged();
  },
  tell: (_d, el) => { S.setup.tell = el.checked; setupChanged(); },
  onlyM: (_d, el) => { S.ui.mystic = el.checked; filterRoles(); }, onlyD: (_d, el) => { S.ui.dark = el.checked; filterRoles(); },
  monaco: (d, el) => { el.checked ? S.setup.monaco.add(d.id) : S.setup.monaco.delete(d.id); render(); },
  seatRole: (d, el) => { table()[d.n].role = el.value; render(); },
  opt: (_d, el) => { pickFor(callNow().id).opt = el.checked; render(); },
  crimeWho: (_d, el) => { S.ui.crime.who = el.value; S.ui.crime.target = ""; render(); },
  crimeTarget: (_d, el) => { S.ui.crime.target = el.value; render(); },
  pname: (d, el) => { const v = plain(el.value); v ? change(() => { renamed(who(d).name, v); who(d).name = v; }) : render(); },
  pnote: (d, el) => change(() => { who(d).note = plain(el.value); }),
  prole: (d, el) => change(() => { const p = who(d), r = el.value || null; if (!p.first_role || p.first_role === p.role) p.first_role = r; p.role = r; }),
  pspirit: (d, el) => change(() => S.game.giveSpirit(who(d), el.value)),
  mark: (d, el) => change(() => {
    const p = who(d), n = S.game.s.number;
    if (el.checked) p.marks[d.k] = { infected: n, protected: n, cursed_megera: n, wolf: "lupi" }[d.k] ?? true; else delete p.marks[d.k];
  }),
  romeo: (d, el) => change(() => { const s = S.game.s; s.lovers = el.checked ? [s.players.find((q) => q.first_role === "giulietta").pid, d.id] : null; s.lovers_broken = false; }),
  holds: (d, el) => change(() => { const t = S.game.s.talismans; t[d.k] = { holder: el.checked ? d.id : null, past: [...(t[d.k]?.past || []), d.id], gone: !el.checked }; }),
  pointer: (d, el) => { const s = S.game.s, st = s.accused.length ? "runoff" : "accuse"; (s.pointers[st] ??= {})[d.id] = el.value ? [el.value] : []; render(); },
  orator: (d, el) => { const p = (S.game.s.pointers.runoff ??= {}), now = p.oratore || []; p.oratore = el.checked ? [...now, d.id] : now.filter((x) => x !== d.id); render(); },
  accused: (d, el) => change(() => { const s = S.game.s; s.accused = el.checked ? [...s.accused, d.id] : s.accused.filter((x) => x !== d.id); }),
  revenge: async (_d, el) => {
    const p = S.game.player(el.value || null);
    if (p && await ask(`${tr("live_monster")} ${p.name}?`)) { S.game.monsterRevenge(p.pid); touched(); } else render();
  },
  findPlayers: (_d, el) => { S.ui.find.players = Number(el.value); render(); }, findSort: (_d, el) => { S.sort = el.value; render(); },
  lobbySeat: (d, el) => { if (el.value) assignSeat(d.id, el.value); },
  theme: (_d, el) => { S.theme = el.value; render(); }, side: (_d, el) => { S.script = el.checked; render(); },
  lang: (_d, el) => { S.lang = Number(el.value); render(); },
};

// Typing: no redraw, or the keyboard would close
const INPUT = {
  q: (_d, el) => { S.ui.q = el.value; filterRoles(); },
  find: (_d, el) => { S.ui.find.q = el.value; refreshArchive(); },
  name: (_d, el) => {           // written either in the header or in the setup: keep the two alike
    S.setup.name = plain(el.value);
    for (const id of ["title", "name"]) if ($(id) && $(id) !== el) $(id).value = S.setup.name;
    autosave();
  },
  clock: () => {
    const n = (id, top) => Math.max(0, Math.min(top, Math.trunc(Number($(id).value)) || 0));
    clock.left = n("mins", 99) * 60 + n("secs", 59);
    if (clock.left) keepTalk(clock.left);
  },
  votes: (d, el) => { storeVotes(d.id, Number(el.value)); refreshVotes(); },
  target: (_d, el) => { S.ui.target = Math.max(1, Math.min(60, Number(el.value) || 1)); },
  seatName: (d, el) => { const row = table()[d.n]; renamed(row.name, el.value); row.name = el.value; },
};

async function run(fn, el) {
  try { await fn?.(el.dataset, el); } catch (e) {
    console.error(e);
    toast(tr("w_error", { error: e.message }));
    try { render(); } catch { /* the message is already on screen */ }
  }
}
document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-a]");
  if (el && !el.disabled) return run(CLICK[el.dataset.a], el);
  const call = e.target.closest("#side [data-key]");
  if (call && S.game && !isDay()) {
    const [sec, id] = call.dataset.key.split("/"), i = sec === section() ? steps().findIndex((x) => x.id === id) : -1;
    if (i >= 0) { S.game.s.step = i; S.tab = "calls"; render(); }
  }
});
document.addEventListener("change", (e) => { const el = e.target.closest("[data-c]");
  const field = e.target.matches("input:not([type=checkbox])");
  leavingField = field;
  if (el) run(CHANGE[el.dataset.c], el); else if (field) render();
  leavingField = false;
});
document.addEventListener("input", (e) => { const el = e.target.closest("[data-i]"); if (el) run(INPUT[el.dataset.i], el); });
// Touching a number selects it: typing replaces it
document.addEventListener("focusin", (e) => { if (e.target.matches("input[type=number]")) e.target.select(); });
document.addEventListener("toggle", (e) => { if (e.target.dataset?.t === "monaco") S.ui.monaco = e.target.open; }, true);
document.addEventListener("submit", (e) => {
  e.preventDefault();
  const text = plain($("lognote").value);
  if (text) { change(() => {}, [text, text]); $("lognote")?.focus(); }
});
$("pics").addEventListener("change", (e) => { const files = [...e.target.files]; e.target.value = ""; if (files.length) addPictures(files); });
$("file").addEventListener("change", async (e) => { const files = [...e.target.files]; e.target.value = ""; if (files.length) await importFiles(files); });
document.addEventListener("keydown", (e) => {
  if (!$("over").hidden) { if (e.key === "Escape" && $("over").onclick && !$("over").querySelector(".reveal")) $("over").click(); return; }
  if (!(e.ctrlKey || e.metaKey) || document.querySelector("dialog")) return;
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) && document.activeElement.type !== "checkbox", live = S.view === "live" && S.game && !S.ui.table && !S.announce;
  const act = { s: () => e.shiftKey ? S.game && saveGame() : saveSetup(), h: cover, z: live && !typing && S.game.canUndo() && CLICK.undo,
    ArrowRight: live && !typing && !isDay() && (() => CLICK.step({ n: 1 })), ArrowLeft: live && !typing && !isDay() && (() => CLICK.step({ n: -1 })) }[e.key.length === 1 ? e.key.toLowerCase() : e.key];
  if (act) { e.preventDefault(); run(act, document.body); }
});

/** The players in a new order. Those not on screen, such as the eliminated when hidden, keep their place. */
function reorder(list, keys) {
  if (list === "seats") { const t = table(); S.ui.table = keys.map((i) => t[i]); return render(); }
  const s = S.game.s, moved = keys.map((pid) => S.game.player(pid)).filter(Boolean);
  change(() => { s.players = s.players.map((p) => keys.includes(p.pid) ? moved.shift() : p); });
}
startDrag(reorder, render);
document.addEventListener("keydown", (e) => {                       // the same with the keyboard, on the handle
  const n = Number(e.target.dataset?.n), to = n + ({ ArrowUp: -1, ArrowDown: 1 }[e.key] || 0), t = S.ui.table;
  if (!e.target.closest?.("[data-grip]") || to === n || !t?.[to]) return;
  e.preventDefault();
  [t[n], t[to]] = [t[to], t[n]];
  render();
  $(`g-${to}`)?.focus();
});

// ------------------------------------------------------------------ start

{
  const prefs = store.get("prefs", null);
  if (prefs) {
    const { dark, ...rest } = prefs;                       // older versions only had dark or light
    Object.assign(S, rest);
    if (!rest.theme && dark === false) S.theme = "light";
    if (!THEMES.includes(S.theme)) S.theme = THEMES[0];
  }
  clock.left = clock.total = S.talk;
  if (!prefs) S.lang = (navigator.language || "it").startsWith("it") ? 1 : 0;
  const last = store.get("current", null);
  try {
    if (last?.doc) {
      const read = readDoc(last.doc);
      S.setup = read.setup;
      S.setup.random = new Set((last.random || []).filter((r) => S.setup.selected.has(r)));
      S.game = read.game; S.shown = read.shown;
      S.ids = last.ids || S.ids;
      S.base = last.base;
      S.setupBase = last.setupBase ?? null;
      S.announce = Boolean(S.game && last.announce);
      S.view = VIEWS.some((v) => v[0] === last.view) ? last.view : "setup";
      S.tab = last.tab || "calls";
      if (S.game) setTimeout(() => toast(tr("w_reopened")), 300);
    }
  } catch (e) { console.error(e); }
  if (S.base === null) S.base = fingerprint();
  if (S.setupBase === null) S.setupBase = setupPrint();
  render();
  resumeLobby();
  startOffline();
  loadPictures().then(() => { if (Object.keys(pictures).length) render(); });
}
