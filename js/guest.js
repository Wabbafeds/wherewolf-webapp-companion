// The players' page (join.html): one's name, then role, possible roles and votes.
// It keeps nothing of the game: it shows the last thing the Moderator's phone
// said, and if the connection is lost it looks for that phone again by itself.

import { D, FACTIONS, ROLES } from "./data.js";
import { cleanCode, loadPeer, PREFIX, random, send, SERVER, VERSION } from "./net.js";

const PLACE = `${location.pathname}guest`;            // where this page remembers who one is
const recall = () => { try { return JSON.parse(localStorage.getItem(PLACE)) || {}; } catch { return {}; } };
const remember = () => { try { localStorage.setItem(PLACE, JSON.stringify(me)); } catch { /* it will ask again */ } };

const linked = cleanCode(location.hash.slice(1)), last = recall();
const me = { code: linked || last.code || "", name: last.name || "", token: last.token || "", lang: last.lang ?? ((navigator.language || "it").startsWith("it") ? 1 : 0),
  inside: Boolean(last.inside && last.name && (!linked || linked === last.code)) };

const esc = (x) => String(x ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const L = (pair) => pair?.[me.lang] ?? "";
const tr = (key, vars = {}) => Object.entries(vars).reduce((t, [k, v]) => t.replaceAll(`{${k}}`, v), L(D.texts[key]) || key);
const roleName = (r) => ROLES[r].group ? `${L(ROLES[r].group_name)} (${L(ROLES[r].name)})` : L(ROLES[r].name);

/** view: enter, search, taken, stop (with `why`), in */
const ui = { view: me.inside ? "search" : "enter", why: "", live: false, tab: "role", seen: false, look: false, draft: [], changing: false, ballot: "" };
let state = null, peer = null, conn = null, retry = null, tries = 0, heard = 0, greeted = false, attempt = 0;

// ------------------------------------------------------------- connection

async function connect(sure = false) {
  const mine = ++attempt;
  clearTimeout(retry);
  hangUp();
  if (!me.inside) return;
  greeted = false;
  const fail = (why) => { if (mine === attempt) again(why); };
  retry = setTimeout(() => fail(conn && !greeted ? "jn_no_direct" : "jn_not_found"), 15000);
  let Peer;
  try { Peer = await loadPeer(); } catch { return fail("jn_not_found"); }
  if (mine !== attempt) return;
  const p = peer = new Peer(`${PREFIX}g-${random(12)}`, { debug: 0, ...SERVER });
  p.on("error", (e) => {
    if (mine !== attempt) return;
    if (e.type === "browser-incompatible") return stop("jn_unsupported");
    if (!ui.live) fail("jn_not_found");              // once connected, the server is no longer needed
  });
  p.on("open", () => {
    if (mine !== attempt || conn) return;
    conn = p.connect(PREFIX + me.code, { reliable: true, serialization: "json" });
    conn.on("open", () => { greeted = true; send(conn, { t: "hi", v: VERSION, name: me.name, token: me.token, sure }); });
    conn.on("data", (msg) => { if (mine === attempt) receive(msg); });
    conn.on("close", () => { if (mine === attempt) { ui.live = false; fail("jn_not_found"); } });
    conn.on("error", () => fail("jn_no_direct"));
  });
}
function hangUp() {
  const old = peer;
  peer = conn = null;
  ui.live = false;
  old?.destroy();
}
function again(why) {
  attempt++;
  hangUp();
  ui.why = why;
  draw();
  clearTimeout(retry);
  retry = setTimeout(connect, Math.min(8000, 700 * 2 ** tries++));
}
function stop(why) {
  attempt++;
  clearTimeout(retry);
  me.inside = false;
  remember();
  setTimeout(hangUp, 300);
  Object.assign(ui, { view: "stop", why, live: false });
  state = null;
  draw();
}

function receive(msg) {
  heard = Date.now();
  if (msg.t === "pong") return;
  if (msg.t === "taken") { attempt++; clearTimeout(retry); hangUp(); Object.assign(ui, { view: "taken", why: msg.name }); return draw(); }
  if (msg.t === "replaced" || msg.t === "bye" || msg.t === "old") return stop({ replaced: "jn_replaced", bye: "jn_bye", old: "jn_old" }[msg.t]);
  if (msg.t !== "state") return;
  clearTimeout(retry);
  tries = 0;
  const before = state;
  state = msg;
  me.name = msg.name;                                 // the Moderator may have corrected it
  remember();
  Object.assign(ui, { view: "in", live: true, why: "" });
  if (msg.night && !before?.night) Object.assign(ui, { look: false, seen: false });
  if (before && JSON.stringify(before.card) !== JSON.stringify(msg.card)) ui.seen = false;
  if ((msg.ballot?.id || "") !== ui.ballot) {
    Object.assign(ui, { ballot: msg.ballot?.id || "", draft: [], changing: false });
    if (msg.ballot) { ui.tab = "vote"; if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(150); } else if (ui.tab === "vote" && !msg.result) ui.tab = "role";
  }
  if (msg.result && !before?.result) ui.tab = "vote";
  if (ui.tab === "vote" && !msg.ballot && !msg.result) ui.tab = "role";
  draw();
}

const checkIn = (patience) => {
  if (!ui.live || document.visibilityState !== "visible") return;
  const asked = Date.now();
  send(conn, { t: "ping" });
  setTimeout(() => { if (ui.live && heard < asked && document.visibilityState === "visible") again("jn_not_found"); }, patience);
};
setInterval(() => checkIn(9000), 5000);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") { if (ui.seen) { ui.seen = false; draw(); } return; }      // nobody finds the role on the screen
  if (ui.live) checkIn(2500); else if (me.inside && ui.view !== "taken") { tries = 0; connect(); }
});
addEventListener("online", () => { if (me.inside && !ui.live && ui.view !== "taken") { tries = 0; connect(); } });
addEventListener("hashchange", () => location.reload());

// ------------------------------------------------------------------- page

const button = (a, text, more = "") => `<button data-a="${a}" ${more}>${esc(text)}</button>`;

function enterView() {
  return `<h1>Wherewolf</h1><section class="card stack"><h2>${esc(tr("jn_title"))}</h2>
    ${linked ? "" : `<label><span class="soft">${esc(tr("jn_code"))}</span><input id="code" value="${esc(me.code)}" autocapitalize="characters" autocomplete="off" spellcheck="false" maxlength="12"></label>`}
    <label><span class="soft">${esc(tr("jn_name"))}</span><input id="who" value="${esc(me.name)}" autocomplete="off" maxlength="40" enterkeyhint="go"></label>
    ${button("enter", tr("jn_enter"), 'class="main big"')}<p class="hint">${esc(tr("jn_back_info"))}</p></section>${button("lang", me.lang ? "English" : "Italiano", 'class="bare small soft"')}`;
}

function cardView() {
  const c = state.card;
  if (!ui.seen) return `<button class="card mine" data-a="see"><h2>${esc(state.name)}</h2><p>${esc(tr("jn_card_hidden"))}</p></button>`;
  const r = ROLES[c.role], faction = (x) => tr("reveal_faction", { name: L(FACTIONS[x.faction].names) });
  let title, lines;
  if (c.latent) {
    const any = Object.values(ROLES).find((x) => x.group);
    [title, lines] = [L(any.group_name), [faction(any), tr("reveal_latent")]];
  } else if (r) {
    [title, lines] = [roleName(c.role), [[faction(r), r.mystical && tr("w_mystic_short"), r.dark_aura && tr("w_dark_short")].filter(Boolean).join(" \u00b7 "), L(r.description)]];
  } else [title, lines] = ["?", [tr("jn_no_role")]];
  const marks = c.marks.map((k) => `<p class="do"><b>${esc(tr("mark_" + k))}</b></p>`).join("");
  const spirit = ROLES[c.spirit] ? `<p class="do"><b>${esc(L(ROLES[c.spirit].name))}</b></p><p>${esc(L(ROLES[c.spirit].description))}</p>` : "";
  const absent = c.absent.length ? `<p><b>${esc(tr("jn_absent"))}:</b> ${esc(c.absent.filter((x) => x in ROLES).map(roleName).join(", "))}</p>` : "";
  return `<section class="card mine"><h2>${esc(title)}</h2>${marks}${lines.map((x) => `<p>${esc(x)}</p>`).join("")}${absent}${spirit}</section>${button("see", tr("reveal_hide"), 'class="main big"')}`;
}

function possibleView() {
  const p = state.possible, item = (r) => `<details><summary>${esc(roleName(r))}${ROLES[r].mystical ? ' <span class="tag m">M</span>' : ""}${ROLES[r].dark_aura ? ` <span class="tag o">${me.lang ? "O" : "D"}</span>` : ""}</summary><p class="hint">${esc(L(ROLES[r].description))}</p></details>`;
  const known = (list) => list.filter((r) => r in ROLES).sort((a, b) => roleName(a).localeCompare(roleName(b)));
  const factions = Object.keys(FACTIONS).map((f) => [f, known(p.roles).filter((r) => ROLES[r].faction === f)]).filter((x) => x[1].length);
  return factions.map(([f, list]) => `<section class="card"><h3>${esc(L(FACTIONS[f].names))} <span class="soft">${list.length}</span></h3>${FACTIONS[f].win_conditions ? `<p class="hint">${esc(L(FACTIONS[f].win_conditions))}</p>` : ""}${list.map(item).join("")}</section>`).join("")
    + `<section class="card"><p>${esc(tr(p.spirits ? "jn_spirits_yes" : "jn_spirits_no"))}</p>${p.talismans.length ? `<h3>${esc(tr("jn_talismans"))}</h3>${known(p.talismans).map(item).join("")}` : ""}</section>`;
}

function voteView() {
  const b = state.ballot, nameOf = (pid) => b.people.find((x) => x[0] === pid)?.[1] || "?";
  if (b?.mine && !ui.changing) {
    return `<section class="card mine"><h2>${esc(b.mine.length ? b.mine.map(nameOf).join(", ") : tr("jn_voted_none"))}</h2><p>${esc(tr("jn_voted"))}</p>${button("change", tr("jn_change"))}</section>`;
  }
  if (b) {
    return `<section class="stack"><h2>${esc(tr(b.stage === "runoff" ? "jn_runoff" : "jn_accuse"))}</h2>${b.many ? `<p class="hint">${esc(tr("jn_many"))}</p>` : ""}
      ${b.people.map(([pid, name]) => `<button class="pickone" data-a="pick" data-id="${esc(pid)}" aria-pressed="${ui.draft.includes(pid)}">${esc(name)}</button>`).join("")}
      ${button("vote", tr("jn_send"), `class="main big"${ui.draft.length ? "" : " disabled"}`)}${button("abstain", tr("jn_nobody"))}</section>`;
  }
  return `<section class="card stack"><h2>${esc(tr("jn_result"))}</h2>${state.result.rows.map(([name, by]) => `<p><b>${esc(name)}</b> (${by.length}): ${esc(by.join(", "))}</p>`).join("")}</section>`;
}

function insideView() {
  const bar = `<div class="row"><span class="dot${ui.live ? " on" : ""}"></span><span class="grow soft">${esc(state.name)} \u00b7 ${esc(tr(ui.live ? "jn_online" : "jn_offline"))}</span>${button("lang", me.lang ? "EN" : "IT", 'class="bare small soft"')}${button("leave", tr("jn_leave"), 'class="bare small soft"')}</div>`;
  if (state.stage === "lobby" || state.stage === "waiting") return `${bar}<section class="card mine"><h2>${esc(tr("jn_in", { name: state.name }))}</h2><p>${esc(tr(state.stage === "lobby" ? "jn_wait_start" : "jn_wait_seat"))}</p></section>`;
  if (state.night && !ui.look) return `<section class="darkroom"><h2>${esc(tr("jn_night"))}</h2><p class="soft">${esc(tr("jn_night_info"))}</p>${button("look", tr("jn_night_look"), 'class="bare soft"')}</section>`;
  const tabs = [["role", "jn_role"], ["possible", "jn_possible"], ...(state.ballot || state.result ? [["vote", "jn_vote"]] : [])];
  return `${bar}${state.stage === "over" ? `<p class="note info">${esc(tr("jn_over"))}</p>` : ""}<div class="tabs">${tabs.map(([k, t]) => `<button data-a="tab" data-id="${k}"${ui.tab === k ? ' aria-current="true"' : ""}>${esc(tr(t))}</button>`).join("")}</div>
    ${{ role: cardView, possible: possibleView, vote: voteView }[ui.tab]()}`;
}

function draw() {
  document.documentElement.lang = me.lang ? "it" : "en";
  const open = [...document.querySelectorAll("details[open] summary")].map((x) => x.textContent), y = scrollY;
  document.getElementById("guest").innerHTML = ui.view === "enter" ? enterView()
    : ui.view === "taken" ? `<section class="card stack"><p>${esc(tr("jn_taken", { name: ui.why }))}</p>${button("sure", tr("jn_its_me"), 'class="main big"')}${button("rename", tr("jn_other_name"))}</section>`
    : ui.view === "stop" ? `<section class="card stack"><p>${esc(tr(ui.why))}</p>${button("rename", tr("jn_retry"), 'class="main big"')}</section>`
    : state ? insideView()
    : `<section class="card stack"><h2>${esc(me.name)}</h2><p>${esc(tr(ui.why || "jn_searching"))}</p>${button("rename", tr("w_cancel"))}</section>`;
  for (const s of document.querySelectorAll("summary")) if (open.includes(s.textContent)) s.parentElement.open = true;
  scrollTo(0, y);
}

const vote = (to) => { if (send(conn, { t: "vote", id: state.ballot.id, for: to })) { ui.changing = false; state.ballot.mine = to; draw(); } };
const CLICK = {
  enter: () => {
    const name = document.getElementById("who").value.trim(), code = linked || cleanCode(document.getElementById("code").value);
    if (!name || !code) return document.getElementById(code ? "who" : "code").focus();
    if (name !== me.name || code !== me.code || !me.token) me.token = random(16);      // another name is another player
    Object.assign(me, { name, code, inside: true });
    remember();
    begin();
  },
  sure: () => begin(true),
  rename: () => { attempt++; clearTimeout(retry); hangUp(); me.inside = false; state = null; remember(); ui.view = "enter"; draw(); },
  leave: () => { if (confirm(tr("jn_leave_q"))) { send(conn, { t: "bye" }); setTimeout(CLICK.rename, 200); } },
  lang: () => { me.lang = me.lang ? 0 : 1; remember(); draw(); },
  look: () => { ui.look = true; draw(); },
  see: () => { ui.seen = !ui.seen; scrollTo(0, 0); draw(); },
  tab: (id) => { Object.assign(ui, { tab: id, seen: false }); scrollTo(0, 0); draw(); },
  pick: (id) => { ui.draft = ui.draft.includes(id) ? ui.draft.filter((x) => x !== id) : state.ballot.many ? [...ui.draft, id] : [id]; draw(); },
  vote: () => vote(ui.draft), abstain: () => vote([]),
  change: () => { Object.assign(ui, { changing: true, draft: [...state.ballot.mine] }); draw(); },
};
function begin(sure = false) {
  Object.assign(ui, { view: "search", why: "" });
  tries = 0;
  draw();
  connect(sure);
}
document.addEventListener("click", (e) => { const b = e.target.closest("[data-a]"); if (b) CLICK[b.dataset.a](b.dataset.id); });
document.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.id === "who") CLICK.enter(); });

if (me.inside) begin(); else draw();
