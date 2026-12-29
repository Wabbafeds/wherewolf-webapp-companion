// The lobby, on the Moderator's side: players join with their own phones and
// find there their role, the possible roles and the votes.
//
// The game lives only here. Each phone is sent just what its player may know,
// and always in full, so coming back after a disconnection needs nothing more
// than saying one's name. Members and players are matched by name.

import { smallCopy, stamps } from "./art.js";
import { allIds, kind, ROLES } from "./data.js";
import { ALIVE, NIGHT, OUT, PEACE } from "./rules.js";
import { roleName, S, tr } from "./state.js";
import { store } from "./saves.js";
import { ask, closeSheet, esc, holdScreen, plain, toast } from "./ui.js";
import { clock, isDay } from "./live.js";
import { render } from "./app.js";
import { cleanCode, listen, loadPeer, PREFIX, random, sameName, send, SERVER, showCode, VERSION } from "./net.js";
import { renderSVG } from "../lib/uqr.js";

const SILENT = 15000;                    // without news for this long, a phone counts as disconnected
const KEEP = 12 * 3600e3;                // a lobby is opened again by itself only on the same evening

/** members: {name, token, waiting, conn, seen, sent}; poll: the vote in progress, or the last one. */
export const lobby = { code: "", state: "closed", members: [], poll: null, told: null, spied: null, recap: "" };
let peer = null, retry = null, tries = 0;

export const isOpen = () => lobby.state !== "closed";
const online = (m) => Boolean(m.conn?.open && Date.now() - m.seen < SILENT);
const byName = (name) => lobby.members.find((m) => !m.waiting && sameName(m.name, name));
const seating = () => !S.game || Boolean(S.ui.table);         // the players are still being seated
const playerOf = (m) => m.waiting ? null : S.game?.s.players.find((p) => sameName(p.name, m.name)) || null;
export const hasPhone = (name) => { const m = isOpen() && byName(name); return Boolean(m && online(m)); };

function remember() {
  store.set("lobby", isOpen() ? { code: lobby.code, at: Date.now(), poll: lobby.poll, told: lobby.told, spied: lobby.spied, recap: lobby.recap,
    members: lobby.members.map(({ name, token, waiting, saw }) => ({ name, token, waiting, saw })) } : null);
}

// ------------------------------------------------------------- connection

export async function openLobby(saved = null) {
  Object.assign(lobby, { code: saved?.code || random(8), state: "opening", poll: saved?.poll ? { points: {}, ...saved.poll } : null, told: saved?.told || null, spied: saved?.spied || null, recap: saved?.recap || "",
    members: (saved?.members || []).map((m) => ({ ...m, conn: null, seen: 0, sent: "" })) });
  tries = 0;
  remember();
  changed();
  await connect();
}

async function connect() {
  clearTimeout(retry);
  if (!isOpen()) return;
  let Peer;
  try { Peer = await loadPeer(); } catch { return again(); }
  if (!isOpen()) return;
  peer?.destroy();
  const mine = peer = new Peer(PREFIX + lobby.code, { debug: 0, ...SERVER });
  peer.on("open", () => { if (mine === peer) { tries = 0; lobby.state = "ready"; changed(); } });
  peer.on("connection", welcome);
  // Those who are already in stay in: only newcomers need the server
  peer.on("disconnected", () => { if (mine === peer && isOpen()) { lobby.state = "opening"; changed(); again(); } });
  peer.on("error", (e) => {
    if (mine !== peer || !isOpen() || e.type === "peer-unavailable") return;
    if (e.type === "browser-incompatible") { closeLobby(); toast(tr("lb_unsupported")); return; }
    if (e.type === "unavailable-id" && !lobby.members.length) { lobby.code = random(8); remember(); }      // otherwise it is ours, from before a reload: the server will free it
    lobby.state = "opening";
    changed();
    again();
  });
}

function again() {
  clearTimeout(retry);
  retry = setTimeout(() => {
    if (!isOpen()) return;
    if (peer?.open) return;
    if (peer && !peer.destroyed && peer.disconnected && lobby.members.some(online)) {
      try { peer.reconnect(); } catch { /* next time */ }
      again();
    } else connect();
  }, Math.min(15000, 1000 * 2 ** tries++));
}

export function closeLobby() {
  for (const m of lobby.members) send(m.conn, { t: "bye" });
  const old = peer;
  peer = null;
  clearTimeout(retry);
  setTimeout(() => old?.destroy(), 400);                       // let the goodbyes leave
  Object.assign(lobby, { code: "", state: "closed", members: [], poll: null, told: null, spied: null, recap: "" });
  remember();
  changed();
}

/** When the app is opened again, so is the lobby it had. */
export function resumeLobby() {
  const saved = store.get("lobby", null);
  if (saved?.code && Date.now() - saved.at < KEEP) openLobby({ ...saved, code: cleanCode(saved.code), members: Array.isArray(saved.members) ? saved.members : [] });
}

function welcome(conn) {
  listen(conn, (msg) => receive(conn, msg));
  const gone = () => { const m = lobby.members.find((x) => x.conn === conn); if (m) { m.conn = null; changed(); } };
  conn.on("close", gone);
  conn.on("error", gone);
}

function receive(conn, msg) {
  const m = lobby.members.find((x) => x.conn === conn);
  if (msg.t === "hi") return hello(conn, msg);
  if (!m) return;
  const back = !online(m);
  m.seen = Date.now();
  if (msg.t === "ping") send(conn, { t: "pong" });
  else if (msg.t === "want") {
    if (playerOf(m) && shownTo().includes(msg.id)) smallCopy(msg.id).then((data) => send(conn, { t: "art", id: msg.id, stamp: stamps[msg.id], data }));
  } else if (msg.t === "vote") return takeVote(m, msg);
  else if (msg.t === "draw") {
    const p = playerOf(m);
    if (!p || !knownOut(p) || !S.game.mustDraw(p)) return;
    S.game.checkpoint();
    const card = S.game.drawSpirit(p);
    toast(tr("lb_drew", { name: p.name, card: card === PEACE ? tr("live_peace") : roleName(card) }) + (p.peace && card !== PEACE ? ` ${tr("live_settled")}` : ""));
    return changed();
  } else if (msg.t === "seen") {
    const card = cardOf(playerOf(m));
    if (card && m.saw !== card) { m.saw = card; remember(); return changed(); }
  }
  else if (msg.t === "bye") { m.conn = null; if (seating() || m.waiting) remove(m); return changed(); }
  if (back) changed();
}

function hello(conn, msg) {
  if (msg.v !== VERSION) return send(conn, { t: "old" });
  const name = plain(msg.name).replace(/\s+/g, " ").slice(0, 40), token = plain(msg.token).slice(0, 40);
  if (!name || !token) return;
  let m = lobby.members.find((x) => x.token === token);
  if (!m) {
    m = byName(name);
    if (m && online(m) && !msg.sure) return send(conn, { t: "taken", name: m.name });
    if (m) { send(m.conn, { t: "replaced" }); m.token = token; }
    else {
      m = { name, token, waiting: !seating() && !S.game.s.players.some((p) => sameName(p.name, name)) };
      lobby.members.push(m);
      if (seating()) { if (S.ui.table) seat(m, S.ui.table); } else if (m.waiting) toast(tr("lb_wants_in", { name }));
    }
  }
  const old = m.conn;
  Object.assign(m, { conn, seen: Date.now(), sent: "", clock: null });
  if (old && old !== conn) old.close();
  remember();
  changed();
}

// ------------------------------------------------------- members and seats

/** Give a member a seat: the one with their name, or a nameless one, or a new one. */
function seat(m, rows) {
  if (rows.some((r) => sameName(r.name, m.name))) return;
  const free = rows.find((r) => !r.name.trim());
  if (free) free.name = m.name; else if (rows.length < 80) rows.push({ name: m.name, role: "" });
}
export const seatMembers = (rows) => { if (isOpen()) for (const m of lobby.members) seat(m, rows); return rows; };

function remove(m) {
  lobby.members = lobby.members.filter((x) => x !== m);
  const row = seating() && S.ui.table?.find((r) => sameName(r.name, m.name));
  if (row) row.name = "";
  remember();
}

/** The Moderator corrected a name: whoever has that phone keeps the seat. */
export function renamed(from, to) {
  const m = isOpen() && from.trim() && byName(from);
  if (m && to.trim() && !byName(to)) { m.name = plain(to); remember(); }
}

export const lobbyActions = {
  lobbyOpen: async () => {
    const rows = seating() && S.ui.table;
    if (rows && rows.some((r) => r.name.trim()) && await ask(tr("lb_clear_names"))) rows.forEach((r) => { r.name = ""; });
    return openLobby();
  },
  lobbyNew: async () => {
    if (!await ask(tr("lb_new_q"))) return;
    if (seating()) for (const x of S.ui.table || []) if (byName(x.name)) x.name = "";
    closeLobby();
    return openLobby();
  },
  lobbyClose: async () => { if (await ask(tr("lb_close_q"))) closeLobby(); },
  lobbyShare: () => navigator.share({ title: "Wherewolf", url: address() }).catch(() => {}),
  lobbyKick: async (d) => {
    const m = lobby.members.find((x) => x.token === d.id);
    if (!m || (!m.waiting && !await ask(tr("lb_kick_q", { name: m.name })))) return;
    send(m.conn, { t: "bye" });
    remove(m);
    changed();
  },
  pollStart: async () => {
    const stage = stageNow(), votes = S.game.s.votes;
    if (!told()) tell();                  // if they vote, they have heard who is out
    if (Object.values(S.game.currentVotes(stage)).length && !await ask(tr("lb_poll_reset"))) return;
    votes[stage] = {};
    S.game.s.voters[stage] = {};
    for (const { rid } of Object.values(lobby.poll?.points || {})) delete S.game.s.pointers[stage]?.[rid];
    lobby.poll = { id: random(6), key: pollKey(), stage, to: pollVoters(stage).map((p) => p.pid), votes: {}, points: {}, open: true };
    const spy = stage === "accuse" && lobby.spied?.key === newsKey() ? lobby.spied.pid : null;
    if (lobby.poll.to.includes(spy)) { lobby.poll.spy = spy; count(spy, [spy]); }         // voting again does not make her forget what she saw
    remember();
    changed();
  },
  sendRecap: async () => {
    if (!await ask(tr("lb_recap_q"))) return;
    lobby.recap = names();
    const { message, winners } = S.game.recap();
    if (message) S.game.publish([message, ["Winners:", "Vincono:"], ...winners.map((x) => [`\u2022 ${x[0]}`, `\u2022 ${x[1]}`])], "end");
    remember();
    toast(tr("lb_recap_done"));
    changed();
  },
  lobbyFull: () => {
    closeSheet();
    holdScreen(`<p class="who1">${esc(tr("lb_scan"))}</p><div class="qr">${renderSVG(address(), { border: 2, ecc: "M" })}</div><p class="code">${esc(showCode(lobby.code))}</p><p class="joined" id="joined">${esc(joinedText())}</p>`);
  },
  tellNews: () => { tell(); toast(tr("lb_news_done")); changed(); },
  pollStop: () => { noteSpy(); for (const pid of Object.keys(lobby.poll.votes)) count(pid, []); lobby.poll = null; remember(); changed(); },
  pollClose: () => closePoll(),
};
/** Someone new, once the game has begun: the Moderator says whose seat it is. */
export function assignSeat(token, pid) {
  const m = lobby.members.find((x) => x.token === token), p = S.game?.player(pid);
  if (!m || !p) return render();
  const old = byName(p.name);
  if (old) { send(old.conn, { t: "replaced" }); lobby.members = lobby.members.filter((x) => x !== old); }
  Object.assign(m, { name: p.name, waiting: false });
  remember();
  changed();
}

// ------------------------------------------------------------------ votes

const stageNow = () => S.game.s.accused.length ? "runoff" : "accuse";
const names = () => S.game.s.players.map((p) => p.name).join("|");
const newsKey = () => `${S.game.when()}/${names()}`;
/** Today's announcements, if they have already been read and sent to the phones. */
const told = () => S.game && isDay() && lobby.told?.key === newsKey() ? lobby.told : null;
function tell() { lobby.told = { key: newsKey(), lines: S.game.announcements() }; S.game.publish(lobby.told.lines, "news"); remember(); }
/** Nobody learns from the phone who died, before the Moderator has said it. */
const knownOut = (p) => p.status === OUT && (p.out_when !== `N${S.game.s.number}` || Boolean(told()));
const cardOf = (p) => p?.role ? `${p.pid}/${p.role}/${names()}` : "";
/** A new game: nothing has been seen or told yet. */
export function freshLobby() { lobby.told = lobby.poll = lobby.spied = null; lobby.recap = ""; for (const m of lobby.members) m.saw = ""; if (isOpen()) remember(); }

/** The Spy may keep her eyes open during the Accusations: then she votes for herself, and sees who votes for whom. */
const isSpy = (stage, p) => stage === "accuse" && p.status === ALIVE && S.game.has(p, "spia");

const pollKey = () => { const s = S.game?.s; return s ? [S.game.when(), s.accused.join(), s.burned_today, names()].join("/") : ""; };
/** Whom this player may choose: at the Accusations anyone but themselves, at the Runoff any of the Accused. */
const peopleFor = (stage, p) => stage === "runoff" ? S.game.s.accused.map((x) => S.game.player(x)).filter(Boolean) : S.game.alive().filter((x) => x !== p);
const pollVoters = (stage) => S.game.voters(stage).filter((p) => byName(p.name));
const nameOf = (pid) => S.game.player(pid)?.name || "?";

/** A vote, or a pointing, takes effect at once, like those written by the Moderator. */
function count(pid, to, points = null) {
  const poll = lobby.poll, aimed = (S.game.s.pointers[poll.stage] ??= {}), before = poll.points[pid];
  if (before) delete aimed[before.rid];
  if (points) { aimed[points.rid] = [...points.to]; poll.points[pid] = points; } else delete poll.points[pid];
  S.game.setVoter(poll.stage, pid, to, true);
  poll.votes[pid] = to;
}
/** The Moderator wrote down whom someone votes for: if they have a phone, it will show it. */
export function votedByHand(pid, to) {
  const poll = isOpen() && lobby.poll;
  if (poll?.open && poll.to.includes(pid) && pid !== poll.spy) { delete poll.points[pid]; if (to.length) poll.votes[pid] = to; else delete poll.votes[pid]; remember(); }
}

function takeVote(m, msg) {
  const poll = lobby.poll, p = playerOf(m);
  if (!poll?.open || poll.id !== msg.id || !p || !poll.to.includes(p.pid) || !Array.isArray(msg.for)) return;
  if (poll.spy === p.pid) return;                     // she has seen the votes: no second thoughts
  if (msg.power && isSpy(poll.stage, p)) {
    poll.spy = p.pid;
    count(p.pid, [p.pid]);
    lobby.spied = { key: newsKey(), pid: p.pid };
    remember();
    if (poll.to.every((pid) => poll.votes[pid])) closePoll(); else changed();
    return;
  }
  const people = peopleFor(poll.stage, p).map((x) => x.pid), chosen = [...new Set(msg.for)].filter((x) => people.includes(x));
  const power = msg.power && chosen.length ? S.game.pointingPower(poll.stage, p) : null, onlyPoints = power && !power.votes;
  if (chosen.length > 1 && !(onlyPoints ? power.many : S.game.votesForMany(p))) return;
  count(p.pid, onlyPoints ? [] : chosen, power && { rid: power.rid, to: chosen });
  remember();
  if (poll.to.every((pid) => poll.votes[pid])) closePoll(); else changed();
}

/** No more votes from the phones. They have been counted as they came. */
function closePoll() {
  const poll = lobby.poll;
  if (!poll?.open) return;
  poll.open = false;
  noteSpy();
  toast(tr("lb_poll_done"));
  remember();
  changed();
}

const seenBySpy = (poll) => Object.entries(poll.votes).filter(([pid, to]) => pid !== poll.spy && to.length).map(([pid, to]) => [nameOf(pid), to.map(nameOf)]);

/** What the Spy saw stays with her, whether the vote is counted or cancelled. */
function noteSpy() {
  const poll = lobby.poll, spy = poll?.spy && S.game.player(poll.spy), seen = spy ? seenBySpy(poll).map(([name, to]) => `${name} \u2192 ${to.join(", ")}`).join("; ") : "";
  if (seen) S.game.learn(spy, [`Votes you saw: ${seen}.`, `Voti che hai visto: ${seen}.`]);
}

/** Who voted for whom, as [name, [voters]], the most voted first. */
function ballots(poll) {
  const rows = {};
  for (const [pid, to] of Object.entries(poll.votes)) for (const x of to) (rows[x] ??= []).push(nameOf(pid));
  return Object.entries(rows).map(([pid, by]) => [nameOf(pid), by]).sort((a, b) => b[1].length - a[1].length);
}

// ----------------------------------------------------- what each phone gets

/** The cards whose pictures every player may ask for: all those that may be in the game, so that they give nothing away. */
const shownTo = () => {
  const s = S.game.s, spirits = s.selected.some((r) => kind(r) === "spirit");
  return allIds.filter((r) => stamps[r] && (kind(r) === "spirit" ? spirits : kind(r) === "role" ? s.possible.includes(r) : s.selected.includes(r)));
};

function stateFor(m) {
  const base = { t: "state", v: VERSION, name: m.name };
  if (m.waiting) return { ...base, stage: "waiting" };
  if (!S.game) return { ...base, stage: "lobby" };
  const s = S.game.s, p = playerOf(m), poll = lobby.poll, out = p && knownOut(p), gone = out && S.game.isGone(p);
  if (!p) return { ...base, stage: S.ui.table ? "lobby" : "waiting" };
  const role = ROLES[p.role], latent = Boolean(role?.group && !S.setup.tell && !p.marks.wolf);
  const state = {
    ...base, stage: s.ended ? "over" : "game", night: s.phase === NIGHT && !S.announce && !s.ended, day: s.number,
    // Only what the player has been told: never curses, infection or protections
    card: { role: latent ? null : p.role, latent, faction: S.game.faction(p), spirit: out ? p.spirit : null, past: out ? p.past_spirit : null, peace: Boolean(out && p.peace), gone, love: Boolean(S.game.loveOf(p)),
      marks: ["spawn_vampiri", "spawn_nosferatu", "wolf", "criminal"].filter((k) => p.marks[k]),
      dark: S.game.naturalDark(p), mystic: S.game.isMystic(p) },
    known: S.game.knownBy(p),
    draw: out && S.game.mustDraw(p),
    // Whoever is out for good follows the game as the Moderator does; who wins, like everyone else, only at the end
    recap: recapSent() ? S.game.recap() : gone ? { ...S.game.recap(), message: null, winners: null } : null,
    diary: s.public.map(([when, , msg]) => [when, msg]),
    // Whether there are Spirits is told, which ones is not
    possible: { roles: s.possible.filter((r) => kind(r) === "role"), spirits: s.selected.some((r) => kind(r) === "spirit"),
      talismans: s.selected.filter((r) => kind(r) === "talisman") },
  };
  state.pics = shownTo().map((r) => [r, stamps[r]]);
  state.people = s.players.map((x) => [x.name, knownOut(x)]);
  state.news = told()?.lines || [];
  if (poll?.open && poll.to.includes(p.pid)) {
    const points = poll.points[p.pid];
    state.ballot = { id: poll.id, stage: poll.stage, many: S.game.votesForMany(p), people: peopleFor(poll.stage, p).map((x) => [x.pid, x.name]),
      power: isSpy(poll.stage, p) ? { spy: true } : S.game.pointingPower(poll.stage, p), mine: points?.to || poll.votes[p.pid] || null, used: Boolean(points) };
  }
  if (poll?.spy === p.pid) state.watch = seenBySpy(poll);
  return state;
}

/** Follow the game: a vote is over once it has moved on, and whoever has no seat in it waits for one. */
export function tidyLobby() {
  if (!isOpen()) return;
  if (lobby.poll && lobby.poll.key !== pollKey()) { lobby.poll = null; remember(); }
  if (told() && !S.game.s.public.some(([when, tag]) => when === S.game.when() && tag === "news")) S.game.publish(told().lines, "news");      // "Undo" took it away, but they have heard it
  for (const m of lobby.members) m.waiting = !seating() && !playerOf({ name: m.name });
}

/** Send every phone its state, if it has changed. Called whenever the page is drawn. */
export function syncPhones() {
  if (!isOpen()) return;
  tidyLobby();
  for (const m of lobby.members) {
    if (!m.conn?.open) continue;
    const state = stateFor(m), text = JSON.stringify(state);
    if (text !== m.sent && send(m.conn, state)) m.sent = text;
    // The time left and not the hour, since no two phones agree on it
    const on = Boolean(S.game) && isDay() && !S.game.s.ended && Boolean(clock.until || clock.left !== clock.total), now = on ? `${clock.until}/${clock.left}` : "";
    if (now !== m.clock && send(m.conn, { t: "clock", on, run: Boolean(clock.until), ms: clock.until ? Math.max(0, clock.until - Date.now()) : clock.left * 1000 })) m.clock = now;
  }
}

/** Something arrived: phones at once, the page as soon as the Moderator is not typing. */
let later = null;
function changed(waited = 0) {
  syncPhones();
  clearTimeout(later);
  const field = document.activeElement?.tagName;
  if (field === "INPUT" && document.activeElement.type !== "checkbox" || (field === "SELECT" && waited < 6)) later = setTimeout(() => changed(waited + 1), 700);
  else render();
}
let before = "";
setInterval(() => {                       // phones that fell silent without a goodbye
  if (!isOpen()) return;
  const now = lobby.members.map((m) => online(m) ? 1 : 0).join("");
  if (now !== before) { before = now; changed(); }
}, 3000);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && isOpen() && !peer?.open) { tries = 0; again(); } });

// ------------------------------------------------------------------- page

const address = () => new URL(`join.html?${VERSION}#${lobby.code}`, location.href).href;
const PHONE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2"/></svg>';

/** The small button with how many phones are connected. */
export function lobbyButton() {
  if (!isOpen()) return "";
  const n = lobby.members.filter((m) => online(m)).length, ask1 = lobby.members.some((m) => m.waiting);
  return `<button class="small exb phones${lobby.state === "ready" ? "" : " off"}" data-a="lobby" aria-label="${esc(`${tr("lb_title")}: ${n}/${lobby.members.length}`)}">${PHONE}${n}/${lobby.members.length}${ask1 ? ' <i class="dirty"></i>' : ""}</button>`;
}

const sawRole = (m) => Boolean(m.saw && m.saw === cardOf(playerOf(m)));

/** After dealing: who has already looked at their role on the phone. */
export function seenPanel() {
  const mine = isOpen() ? lobby.members.filter((m) => playerOf(m)) : [], missing = mine.filter((m) => !sawRole(m)).map((m) => m.name);
  return mine.length ? `<p class="note ${missing.length ? "warn" : "info"}">${esc(missing.length ? tr("lb_seen_some", { n: mine.length - missing.length, total: mine.length, names: missing.join(", ") }) : tr("lb_seen_all"))}</p>` : "";
}

const recapSent = () => S.game.s.ended && lobby.recap === names();
/** Once the game is closed: the very last thing the players receive. */
export function recapButton() {
  if (!isOpen() || !lobby.members.some((m) => playerOf(m))) return "";
  return recapSent() ? `<span class="hint">\u2713 ${esc(tr("lb_recap_sent"))}</span>` : `<button class="small main" data-a="sendRecap">${esc(tr("lb_recap"))}</button>`;
}

/** Under the morning announcements. */
export function newsButton() {
  if (!isOpen() || !lobby.members.some((m) => playerOf(m))) return "";
  const now = told();
  if (now && JSON.stringify(now.lines) === JSON.stringify(S.game.announcements())) return `<p class="hint">\u2713 ${esc(tr("lb_news_shown"))}</p>`;
  return `<button data-a="tellNews">${esc(tr(now ? "lb_news_again" : "lb_news"))}</button>`;
}

function memberRow(m) {
  const on = online(m);
  const free = m.waiting && S.game ? S.game.s.players.filter((p) => !hasPhone(p.name)) : [];
  return `<div class="row saved"><span class="dot${on ? " on" : ""}" title="${esc(tr(on ? "lb_on" : "lb_off"))}"></span><span class="grow">${esc(m.name)}<br><span class="hint">${esc(tr(m.waiting ? "lb_waiting" : on ? "lb_on" : "lb_off"))}${sawRole(m) ? ` \u00b7 ${esc(tr("lb_saw"))}` : ""}</span></span>
    ${m.waiting && S.game ? `<select id="as-${esc(m.token)}" data-c="lobbySeat" data-id="${esc(m.token)}" class="seatfor" aria-label="${esc(tr("lb_assign"))}"><option value="">${esc(tr("lb_assign"))}</option>${free.map((p) => `<option value="${esc(p.pid)}">${esc(p.name)}</option>`).join("")}</select>` : ""}
    <button class="sq bare" data-a="lobbyKick" data-id="${esc(m.token)}" aria-label="${esc(tr("lb_remove"))} ${esc(m.name)}">\u2715</button></div>`;
}

function body() {
  if (!isOpen()) return `<p class="hint">${esc(tr("lb_info"))}</p><button class="main" data-a="lobbyOpen">${esc(tr("lb_open"))}</button><p class="hint">${esc(tr("lb_privacy"))}</p>`;
  const local = /^(localhost|127\.|\[::1\])/.test(location.hostname), members = [...lobby.members].sort((a, b) => Number(b.waiting || 0) - Number(a.waiting || 0));
  return `${lobby.state === "ready" ? "" : `<p class="note warn">${esc(tr("lb_connecting"))}</p>`}${local ? `<p class="note warn">${esc(tr("lb_localhost"))}</p>` : ""}
    <div class="qr">${renderSVG(address(), { border: 2, ecc: "M" })}</div><button class="main" data-a="lobbyFull">${esc(tr("lb_full"))}</button><p class="code">${esc(showCode(lobby.code))}</p><p class="hint link">${esc(address())}</p>
    ${navigator.share ? `<button data-a="lobbyShare">${esc(tr("lb_share"))}</button>` : ""}
    <div><h3>${esc(tr("lb_members"))} (${lobby.members.filter((m) => online(m)).length}/${lobby.members.length})</h3>${members.map(memberRow).join("") || `<p class="hint">${esc(tr("lb_nobody"))}</p>`}</div>
    <p class="hint">${esc(tr("lb_awake"))}</p><div class="row"><button class="grow" data-a="lobbyNew">${esc(tr("lb_new"))}</button><button class="grow bad" data-a="lobbyClose">${esc(tr("lb_close"))}</button></div>`;
}
/** Who is in, for the full screen code: kept up to date by the page. */
export const joinedText = () => { const on = lobby.members.filter((m) => online(m)).map((m) => m.name); return `${tr("lb_members")} (${on.length}/${lobby.members.length})${on.length ? `: ${on.join(", ")}` : ""}`; };
export const lobbySheet = () => `<div class="stack"><div class="row"><h2 class="grow">${esc(tr("lb_title"))}</h2><button class="sq bare" data-a="closeSheet" aria-label="${esc(tr("w_close"))}">\u2715</button></div>${body()}</div>`;

/** Above the list of the players, before the game. */
export const lobbyCard = () => `<section class="card row"><span class="grow">${esc(tr(isOpen() ? "lb_card_open" : "lb_card"))}</span>${lobbyButton()}<button class="small${isOpen() ? "" : " main"}" data-a="lobby">${esc(tr(isOpen() ? "lb_show_qr" : "lb_title"))}</button></section>`;

/** Among the votes. */
export function pollPanel(stage) {
  if (!isOpen() || (stage === "runoff" && S.game.s.accused.length === 1)) return "";
  const poll = lobby.poll, able = pollVoters(stage);
  if (!poll) return able.length ? `<button data-a="pollStart">${esc(tr("lb_poll_start", { n: able.length }))}</button>` : "";
  const missing = poll.to.filter((pid) => !poll.votes[pid]).map(nameOf);
  if (poll.open) {
    return `<div class="card stack poll"><p><b>${esc(tr("lb_poll_open", { n: poll.to.length - missing.length, total: poll.to.length }))}</b>${missing.length ? `<br><span class="hint">${esc(tr("lb_poll_missing", { names: missing.join(", ") }))}</span>` : ""}</p>
      <div class="row"><button class="grow" data-a="pollStop">${esc(tr("w_cancel"))}</button><button class="grow main" data-a="pollClose">${esc(tr("lb_poll_close"))}</button></div></div>`;
  }
  const none = Object.entries(poll.votes).filter(([pid, to]) => !to.length && !poll.points[pid]).map(([pid]) => nameOf(pid));
  const powers = Object.entries(poll.points).map(([pid, x]) => `<p class="do">${esc(tr("lb_poll_points", { name: nameOf(pid), role: roleName(x.rid), names: x.to.map(nameOf).join(", ") }))}</p>`).join("");
  return `<div class="card stack poll"><h3>${esc(tr("lb_poll_result"))}</h3><div>${ballots(poll).map(([name, by]) => `<p><b>${esc(name)}</b> (${by.length}): ${esc(by.join(", "))}</p>`).join("")}${powers}${none.length ? `<p class="hint">${esc(tr("lb_poll_none", { names: none.join(", ") }))}</p>` : ""}${missing.length ? `<p class="hint">${esc(tr("lb_poll_missing", { names: missing.join(", ") }))}</p>` : ""}</div>
    <div class="row"><button class="grow" data-a="pollStart">${esc(tr("lb_poll_again"))}</button></div></div>`;
}
