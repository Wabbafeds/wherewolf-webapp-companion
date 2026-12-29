// Seating the players and dealing the roles.

import { emblem } from "./art.js";
import { FACTIONS, ROLES } from "./data.js";
import { Game, newPlayer, newState } from "./rules.js";
import { byName, facName, L, monacoShown, playerRoles, possibleIds, roleName, S, selectedIds, tr } from "./state.js";
import { $, ask, esc, plain, tell } from "./ui.js";
import { shuffle } from "./setup.js";
import { touched } from "./live.js";
import { go } from "./app.js";
import { freshLobby, hasPhone, isOpen, lobbyCard, seatMembers } from "./lobby.js";

export function table() {
  if (!S.ui.table) {
    const roles = playerRoles(), old = S.game ? S.game.s.players.map((p) => p.name) : S.names;
    S.ui.table = seatMembers(roles.map((_, i) => ({ name: old[i] || "", role: "" })));
  }
  return S.ui.table;
}
const seatName = (row, i) => plain(row.name) || `${tr("live_player")} ${i + 1}`;

export function playersView() {
  const roles = playerRoles(), rows = table(), ok = rows.length === roles.length;
  if (!roles.length) return `<section class="card stack"><h2>${esc(tr("live_players_title"))}</h2><p>${esc(tr("w_no_roles"))}</p><button class="main" data-a="go" data-v="setup">${esc(tr("view_setup"))}</button></section>`;
  const options = [...roles].sort(byName);
  return `<div class="stack" style="max-width:760px;margin:auto">${S.game ? `<button data-a="backToGame">\u25c2 ${esc(tr("w_back_to_game"))}</button>` : ""}<h2>${esc(tr("live_players_title"))}</h2>${lobbyCard()}<p class="hint">${esc(tr("w_seats"))}</p>
    <div class="row"><span class="grow">${esc(tr("live_players_number"))} <b>${rows.length}</b> <span class="${ok ? "soft" : "do"}">${esc(tr(ok ? "live_players_match" : "live_players_mismatch", { n: roles.length }))}</span></span>
      <button class="sq" data-a="seat" data-n="-1" aria-label="${esc(tr("w_more_less"))}">\u2212</button><button class="sq" data-a="seat" data-n="1" aria-label="${esc(tr("live_add_player"))}">+</button></div>
    <div class="stack" style="gap:6px">${rows.map((r, i) => `<div class="seatrow"><span class="soft${hasPhone(r.name) ? " on" : ""}">${i + 1}</span>
      <input id="n-${i}" data-i="seatName" data-n="${i}" value="${esc(r.name)}" placeholder="${esc(seatName({}, i))}" maxlength="60" autocomplete="off" aria-label="${esc(tr("live_player"))} ${i + 1}" enterkeyhint="next">
      <select id="s-${i}" data-c="seatRole" data-n="${i}" aria-label="${esc(tr("live_col_role"))} ${i + 1}"><option value="">${esc(tr("live_role_later"))}</option>${options.map((x) => `<option value="${x}"${x === r.role ? " selected" : ""}>${esc(roleName(x))}</option>`).join("")}</select>
      <button class="sq bare" data-a="seatUp" data-n="${i}" aria-label="${esc(tr("w_up"))}"${i ? "" : " disabled"}>\u25b2</button></div>`).join("")}</div>
    <div class="row"><button class="grow" data-a="deal">${esc(tr("live_deal_random"))}</button><button class="grow" data-a="undeal">${esc(tr("live_deal_clear"))}</button></div>
    <button class="main" style="min-height:52px" data-a="dealSecret">${esc(tr("live_deal_secret").replace("...", ""))}</button>
    <p class="hint">${esc(tr(isOpen() ? "lb_deal_info" : "live_deal_secret_tip"))}</p>
    <button data-a="startGame">${esc(tr("live_start"))}</button></div>`;
}

/** Names and roles must not repeat. Returns the seats, or null after saying what is wrong. */
export function seats() {
  const rows = table().map((r, i) => ({ name: seatName(r, i), role: r.role || null }));
  for (const [key, field, show] of [["live_dup_role", "role", roleName], ["live_dup_name", "name", (x) => x]]) {
    const all = rows.map((r) => r[field]).filter(Boolean), twice = [...new Set(all.filter((x, i) => all.indexOf(x) !== i))];
    if (twice.length) { tell(tr(key, { what: twice.map(show).join(", ") })); return null; }
  }
  return rows;
}

export async function startGame(rows) {
  const s = newState(selectedIds(), possibleIds());
  s.players = rows.map((r, i) => newPlayer(`p${i + 1}`, r.name, r.role));
  S.game = new Game(s, ROLES, FACTIONS);
  S.game.log(["The game begins: night 1.", "Inizia la partita: notte 1."]);
  S.names = rows.map((r) => r.name);
  S.shown = null;
  S.announce = true;
  freshLobby();
  S.ids.game = null;
  S.ui.table = null;
  S.ui.far = ["", 0];
  S.tab = "calls";
  go("live");
  scrollTo(0, 0);
  touched();
}

function roleCard(rid) {
  const r = ROLES[rid], faction = tr("reveal_faction", { name: facName(r.faction) });
  const more = [tr(r.dark_aura ? "aura_dark" : "aura_white"), tr(r.mystical ? "is_mystic" : "not_mystic")];
  if (r.group && !S.setup.tell) return [L(r.group_name), `${[faction, ...more].map(esc).join(" &nbsp;\u00b7&nbsp; ")}<br><br>${esc(tr("reveal_latent"))}`];     // which identity it is stays secret
  return [roleName(rid), `${[faction, ...more].map(esc).join(" &nbsp;\u00b7&nbsp; ")}<br><br>${esc(L(r.description))}`];
}

/** Players come one at a time and see only their own role. Resolves to true once everyone has. */
export function reveal(rows, single = false) {
  const queue = [...rows], total = rows.length, box = $("over");
  let showing = false, armed = 0;
  return new Promise((resolve) => {
    const end = (v) => { box.hidden = true; box.innerHTML = ""; box.onclick = null; document.exitFullscreen?.().catch(() => {}); resolve(v); };
    const draw = () => {
      const name = queue[0]?.name, done = !queue.length;
      let html;
      if (done) html = `<p class="who1">${esc(tr("reveal_done"))}</p><p class="txt">${esc(tr("reveal_done_info"))}</p><button class="main" data-r="on">${esc(tr("reveal_start"))}</button>`;
      else if (showing) {
        const [title, text] = roleCard(queue[0].role);
        html = `<p class="who1">${esc(tr("reveal_you_are", { name }))}</p>${emblem(queue[0].role, "big")}<p class="card1">${esc(title)}</p><i class="orn"></i><p class="txt">${text}</p><button class="main" data-r="on">${esc(tr("reveal_hide"))}</button>`;
      } else html = `${single ? "" : `<p>${esc(tr("reveal_progress", { n: total - queue.length + 1, total }))}</p>`}<p class="who1">${esc(tr("reveal_call", { name }))}</p>
        <button class="main" data-r="on">${esc(tr("reveal_show"))}</button><div class="row">${queue.length > 1 ? `<button data-r="later">${esc(tr("reveal_later"))}</button>` : ""}
        <button data-r="stop">${esc(tr(single ? "reveal_close" : "btn_cancel"))}</button></div>`;
      box.innerHTML = `<div class="reveal">${html}</div>`;
      box.scrollTop = 0;
      armed = Date.now() + 600;                     // a double tap must not skip a page
    };
    box.onclick = async (e) => {
      const what = e.target.closest("[data-r]")?.dataset.r;
      if (!what || Date.now() < armed) return;
      if (what === "stop") { if (single || await ask(tr("reveal_stop_q"))) end(false); return; }
      if (what === "later") queue.push(queue.shift());
      else if (!queue.length) return end(true);
      else {
        if (showing) queue.shift();
        showing = !showing;
        if (single && !showing) return end(true);
      }
      draw();
    };
    box.hidden = false;
    draw();
    document.documentElement.requestFullscreen?.().catch(() => {});
  });
}

export async function dealInSecret() {
  const rows = seats(), roles = playerRoles();
  if (!rows) return;
  if (rows.length !== roles.length) { tell(tr("live_deal_count", { players: rows.length, roles: roles.length })); return; }
  const left = shuffle(roles.filter((r) => !rows.some((x) => x.role === r)));
  const dealt = rows.map((r) => ({ name: r.name, role: r.role || left.pop() }));
  const byHand = dealt.filter((r) => !hasPhone(r.name));             // the others read theirs on their own phone
  if (!byHand.length || await reveal(byHand)) startGame(dealt);
}

const HOLD = 1000;
/** The roles for the Monk, full screen. Only a long press closes it: a stray tap must not show him the calls. */
export function showMonk() {
  const box = $("over");
  let timer = 0;
  const end = () => {
    clearTimeout(timer);
    box.hidden = true;
    box.innerHTML = "";
    document.exitFullscreen?.().catch(() => {});
  };
  box.onclick = null;
  box.innerHTML = `<div class="reveal"><p class="who1">${esc(tr("monk_title"))}</p><i class="orn"></i>${monacoShown().map((r) => `<div class="shownrole">${emblem(r, "med")}<p class="card1">${esc(roleName(r))}</p></div>`).join("")}<button class="hold">${esc(tr("monk_hold"))}</button></div>`;
  const hold = box.querySelector(".hold"), stop = () => { clearTimeout(timer); hold.classList.remove("on"); };
  hold.onpointerdown = () => { stop(); hold.classList.add("on"); timer = setTimeout(end, HOLD); };
  hold.onpointerup = hold.onpointerleave = hold.onpointercancel = stop;
  hold.oncontextmenu = (e) => e.preventDefault();
  hold.onclick = (e) => { if (!e.detail) end(); };                // from the keyboard
  box.hidden = false;
  box.scrollTop = 0;
  document.documentElement.requestFullscreen?.().catch(() => {});
}
