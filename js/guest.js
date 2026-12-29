// The players' page (join.html): one's name, then role, possible roles and votes.
// It keeps nothing of the game: it shows the last thing the Moderator's phone
// said, and if the connection is lost it looks for that phone again by itself.

import { emblem, pictures } from "./art.js";
import { D, FACTIONS, ROLES } from "./data.js";
import { cleanCode, listen, loadPeer, PREFIX, random, send, SERVER, simple, VERSION } from "./net.js";

const PLACE = `${location.pathname}guest`;            // where this page remembers who one is
const recall = () => { try { return JSON.parse(localStorage.getItem(PLACE)) || {}; } catch { return {}; } };
const remember = () => { try { localStorage.setItem(PLACE, JSON.stringify(me)); } catch { /* it will ask again */ } };

const linked = cleanCode(location.hash.slice(1)), last = recall();
const me = { code: linked || last.code || "", name: last.name || "", token: last.token || "", lang: last.lang ?? ((navigator.language || "it").startsWith("it") ? 1 : 0),
  symbols: Boolean(last.symbols), inside: Boolean(last.inside && last.name && (!linked || linked === last.code)) };

const esc = (x) => String(x ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const L = (pair) => pair?.[me.lang] ?? "";
const tr = (key, vars = {}) => Object.entries(vars).reduce((t, [k, v]) => t.replaceAll(`{${k}}`, v), L(D.texts[key]) || key);
const roleName = (r) => ROLES[r].group ? `${L(ROLES[r].group_name)} (${L(ROLES[r].name)})` : L(ROLES[r].name);

/** view: enter, search, taken, stop (with `why`), in */
const ui = { view: me.inside ? "search" : "enter", why: "", live: false, tab: "role", drew: false, seen: false, know: false, look: false, draft: [], changing: false, ballot: "", power: false, word: "", find: { q: "", faction: "", mystic: false, dark: false } };
const clock = { on: false, run: false, end: 0, ms: 0 };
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
    listen(conn, (msg) => { if (mine === attempt) receive(msg); });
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
  forgetPictures();
  Object.assign(ui, { view: "stop", why, live: false });
  state = null;
  draw();
}

// The pictures the Moderator has added: asked for one at a time, one's own role first
const got = {};                         // id of the card -> { stamp, data }
let asking = null, late = null;
const same = (data) => /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(data);
function askPicture() {
  if (!ui.live || me.symbols || !state?.pics || (asking && Date.now() - asking.at < 8000)) return;
  if (asking) { asking.stuck[asking.id] = (asking.stuck[asking.id] || 0) + 1; }
  const stuck = asking?.stuck || {}, mine = [state.card?.role, state.card?.spirit], missing = state.pics.filter(([id, stamp]) => got[id]?.stamp !== stamp && !(stuck[id] > 2)).map(([id]) => id);
  const id = missing.find((x) => mine.includes(x)) || missing[0];
  asking = id && send(conn, { t: "want", id }) ? { id, at: Date.now(), stuck } : null;
}
setInterval(askPicture, 3000);
function usePictures() {
  const now = new Map(state?.pics || []);
  for (const id of Object.keys(pictures)) delete pictures[id];
  if (!me.symbols) for (const [id, x] of Object.entries(got)) if (x.data && now.has(id)) pictures[id] = x.data;
}
function takePicture({ id, stamp, data }) {
  if (!(id in ROLES)) return;
  got[id] = { stamp, data: same(data) ? data : "" };
  if (asking?.id === id) asking = null;
  usePictures();
  askPicture();
  clearTimeout(late);
  if (id === state?.card?.role || !asking) draw(); else late = setTimeout(draw, 700);      // not one by one, while they are reading
}
const forgetPictures = () => { for (const id of Object.keys(got)) delete got[id]; asking = null; usePictures(); };

function receive(msg) {
  heard = Date.now();
  if (msg.t === "art") return takePicture(msg);
  if (msg.t === "pong") return;
  if (msg.t === "taken") { attempt++; clearTimeout(retry); hangUp(); Object.assign(ui, { view: "taken", why: msg.name }); return draw(); }
  if (msg.t === "old" && !new URLSearchParams(location.search).has("again")) return location.replace(`${location.pathname}?again=${Date.now()}#${me.code}`);     // perhaps it is only this page that is old
  if (msg.t === "replaced" || msg.t === "bye" || msg.t === "old") return stop({ replaced: "jn_replaced", bye: "jn_bye", old: "jn_old" }[msg.t]);
  if (msg.t === "clock") { Object.assign(clock, { on: msg.on, run: msg.run, ms: msg.ms, end: Date.now() + msg.ms }); return draw(); }
  if (msg.t !== "state") return;
  clearTimeout(retry);
  tries = 0;
  const before = state;
  state = msg;
  if (!before || !ui.live) asking = null;
  usePictures();
  me.name = msg.name;                                 // the Moderator may have corrected it
  remember();
  Object.assign(ui, { view: "in", live: true, why: "" });
  if (msg.night && !before?.night) Object.assign(ui, { look: false, seen: false, know: false });
  if (before && JSON.stringify(before.card) !== JSON.stringify(msg.card)) { ui.seen = ui.drew; ui.drew = false; }
  if (msg.recap?.winners && !before?.recap?.winners) ui.tab = "recap"; else if (msg.draw && !before?.draw) ui.tab = "role"; else if (!msg.recap && ui.tab === "recap") ui.tab = "game";
  if ((msg.ballot?.id || "") !== ui.ballot) {
    Object.assign(ui, { ballot: msg.ballot?.id || "", draft: [], changing: false, power: false });
    if (msg.ballot) { ui.tab = "vote"; if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(150); } else if (ui.tab === "vote" && !msg.watch) ui.tab = "role";
  }
  if (msg.news?.length && !before?.news?.length && before && !msg.ballot && !msg.draw) ui.tab = "game";
  if (ui.tab === "vote" && !msg.ballot && !msg.watch) ui.tab = "role";
  draw();
  askPicture();
}

const checkIn = (patience) => {
  if (!ui.live || document.visibilityState !== "visible") return;
  const asked = Date.now();
  send(conn, { t: "ping" });
  setTimeout(() => { if (ui.live && heard < asked && document.visibilityState === "visible") again("jn_not_found"); }, patience);
};
setInterval(() => checkIn(9000), 5000);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") { if (ui.seen || ui.know) { ui.seen = ui.know = false; draw(); } return; }      // nobody finds the role on the screen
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

/** What a Peasant sees who does not know which one they are: the picture only if all of them share it. */
const peasant = () => {
  const all = Object.keys(ROLES).filter((r) => ROLES[r].group), given = new Map(state.pics || []);
  return all.every((r) => given.has(r) && given.get(r) === given.get(all[0])) ? all[0] : "contadino";
};
function cardView() {
  const c = state.card;
  if (state.draw) {
    return `<section class="card mine"><h2>${esc(tr("jn_draw"))}</h2><p>${esc(tr("jn_draw_info"))}</p><div class="deck">${[1, 2, 3].map((n) => `<button data-a="draw" aria-label="${esc(tr("jn_card"))} ${n}">\u2726</button>`).join("")}</div></section>`;
  }
  if (!ui.seen) return `<button class="card mine" data-a="see"><h2>${esc(state.name)}</h2><p>${esc(tr("jn_card_hidden"))}</p></button>`;
  const r = ROLES[c.role], kindLine = (x) => [tr("reveal_faction", { name: L(FACTIONS[c.faction || x.faction].names) }), tr(c.dark ? "aura_dark" : "aura_white"), tr(c.mystic ? "is_mystic" : "not_mystic")].join(" \u00b7 ");
  const spawn = c.marks.find((k) => k.startsWith("spawn_"));             // no longer their role, nor its powers
  let title, lines;
  const card = c.spirit || c.past, was = c.role ? `<p class="soft">${esc(tr("jn_was", { role: roleName(c.role) }))}</p>` : "";
  if (card || c.gone) {
    const text = c.spirit ? [L(ROLES[card].description), tr("jn_spirit_how"), tr("jn_spirit_lost")] : [card ? tr("jn_spirit_past", { name: L(ROLES[card].name), text: L(ROLES[card].description) }) : "", tr("jn_gone_info")];
    if (card && c.love) text.push(tr("jn_spirit_love"));
    return `<section class="card mine">${emblem(c.spirit || "pace", "big")}<h2>${esc(c.spirit ? L(ROLES[card].name) : tr(c.peace ? "live_peace" : "jn_you_are_out"))}</h2>${text.filter(Boolean).map((x) => `<p>${esc(x)}</p>`).join("")}${was}</section>${c.gone ? `<button data-a="tab" data-id="recap">${esc(tr("jn_follow"))}</button>` : ""}${button("see", tr("reveal_hide"), 'class="main big"')}`;
  }
  if (c.latent) {
    const any = Object.values(ROLES).find((x) => x.group);
    [title, lines] = [L(any.group_name), [kindLine(any), tr("reveal_latent")]];
  } else if (r && spawn) {
    [title, lines] = [tr("mark_" + spawn), [kindLine(r), tr("jn_spawn", { role: roleName(c.role) })]];
  } else if (r) {
    [title, lines] = [roleName(c.role), [kindLine(r), L(r.description)]];
  } else [title, lines] = ["?", [tr("jn_no_role")]];
  const marks = c.marks.filter((k) => k !== spawn).map((k) => `<p class="do"><b>${esc(tr("mark_" + k))}</b></p>`).join("");
  return `<section class="card mine">${c.role ? emblem(c.role, "big") : c.latent ? emblem(peasant(), "big") : ""}<h2>${esc(title)}</h2><i class="orn"></i>${marks}${lines.map((x) => `<p>${esc(x)}</p>`).join("")}</section>${button("see", tr("reveal_hide"), 'class="main big"')}`;
}

/** Time left to talk, as set by the Moderator. */
const timeLeft = () => Math.max(0, Math.ceil((clock.run ? clock.end - Date.now() : clock.ms) / 1000));
const clockText = () => { const t = timeLeft(); return t ? `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}${clock.run ? "" : ` \u00b7 ${tr("jn_paused")}`}` : tr("jn_time_up"); };
setInterval(() => {
  const el = document.getElementById("clock");
  if (!el || !clock.run) return;
  const text = clockText();
  if (el.textContent === text) return;
  el.textContent = text;
  if (!timeLeft() && navigator.userActivation?.hasBeenActive) navigator.vibrate?.([200, 100, 200]);
}, 250);

/** Notes grouped by night and day, the latest first. */
function byDay(notes) {
  const days = [];
  for (const [when, msg] of notes) { if (days.at(-1)?.[0] !== when) days.push([when, []]); days.at(-1)[1].push(msg); }
  return days.reverse().map(([when, list]) => `<div class="day"><p class="soft">${esc(tr(when[0] === "N" ? "live_night" : "live_day"))} ${esc(when.slice(1))}</p>${list.map((x) => `<p>${esc(L(x))}</p>`).join("")}</div>`).join("");
}
function glossaryView() {
  return `<input id="find-w" type="search" value="${esc(ui.word)}" placeholder="${esc(tr("jn_find_word"))}" aria-label="${esc(tr("jn_find_word"))}" autocomplete="off"><div id="words" class="stack">${wordList()}</div>`;
}
/** Terms that match come before those that only mention what is looked for. */
function wordList() {
  const words = simple(ui.word).split(" "), has = (pair) => words.every((w) => simple(L(pair)).includes(w));
  const all = D.glossary.filter((x) => !x.roles || x.roles.some((r) => state.possible.roles.includes(r)) || (state.possible.spirits && x.roles.some((r) => ROLES[r].kind === "spirit")));
  return [...all.filter((x) => has(x.term)), ...all.filter((x) => !has(x.term) && has(x.definition))].map((x) => `<section class="card"><h3>${esc(L(x.term))}</h3><p>${esc(L(x.definition))}</p></section>`).join("") || `<p class="soft">${esc(tr("jn_no_word"))}</p>`;
}

/** The whole game told at the end: nothing is secret any more. */
function recapView() {
  const r = state.recap, on = (when) => `${tr(when[0] === "N" ? "live_night" : "live_day")} ${when.slice(1)}`, name = (x) => x in ROLES ? roleName(x) : "?";
  const player = (p) => {
    const more = [p.first && p.role !== p.first ? tr("jn_became", { role: name(p.role) }) : "", p.romeo ? "Romeo" : "", ...p.marks.map((k) => tr("mark_" + k)), p.cursed ? tr("mark_cursed") : "", p.spirit ? name(p.spirit) : "", p.peace ? tr("live_peace") : ""].filter(Boolean);
    return `<div class="whoswho"><b>${esc(p.name)}</b> <span>${esc(name(p.first || p.role))}</span><span class="hint">${esc([...more, p.out ? `${tr("jn_gone")}: ${on(p.out)}${p.burned ? `, ${tr("jn_burned")}` : ""}` : tr(r.winners ? "jn_survived" : "jn_there")].join(" \u00b7 "))}</span></div>`;
  };
  const days = [];
  for (const [when, msg] of r.log) { if (days.at(-1)?.[0] !== when) days.push([when, []]); days.at(-1)[1].push(msg); }
  if (!r.winners) days.reverse();                    // still going on: the latest first
  return `${r.winners ? `<section class="card stack"><h2>${esc(tr("jn_winners"))}</h2>${r.message ? `<p>${esc(L(r.message))}</p>` : ""}${r.winners.map((x) => `<p>\u2022 ${esc(L(x))}</p>`).join("")}</section>` : `<p class="note warn">${esc(tr("jn_hush"))}</p>`}
    <section class="card"><h2>${esc(tr(r.winners ? "jn_who_was" : "jn_who_is"))}</h2>${r.players.map(player).join("")}</section>
    <section class="card"><h2>${esc(tr("jn_what_happened"))}</h2>${days.map(([when, list]) => `<details><summary>${esc(on(when))}</summary>${list.map((x) => `<p>${esc(L(x))}</p>`).join("")}</details>`).join("")}</section>`;
}

/** What this player has come to know, covered like the role. */
function knownView() {
  if (!ui.know) return `<button class="card mine low" data-a="know"><h3>${esc(tr("jn_known"))}</h3><p>${esc(tr("jn_known_hidden"))}</p></button>`;
  return `<section class="card stack"><h3>${esc(tr("jn_known"))}</h3>${byDay(state.known) || `<p>${esc(tr("jn_known_none"))}</p>`}${button("know", tr("reveal_hide"), 'class="main big"')}</section>`;
}

/** What everybody knows: this morning's announcements and who is still in play. */
function gameView() {
  const group = (out) => state.people.filter((x) => x[1] === out).map((x) => x[0]), there = group(false), gone = group(true);
  return `${state.news.length ? `<section class="card stack"><h2>${esc(tr("jn_news", { n: state.day }))}</h2>${state.news.map((x) => `<p>${esc(L(x))}</p>`).join("")}</section>` : ""}
    <section class="card stack"><h3>${esc(tr("jn_there"))} <span class="soft">${there.length}</span></h3><p>${esc(there.join(", "))}</p>${gone.length ? `<h3>${esc(tr("jn_gone"))} <span class="soft">${gone.length}</span></h3><p class="soft">${esc(gone.join(", "))}</p>` : ""}</section>${knownView()}
    <details class="card diary"><summary>${esc(tr("jn_diary"))}</summary>${byDay(state.diary) || `<p class="soft">${esc(tr("jn_diary_none"))}</p>`}</details>`;
}

const matches = (r) => { const f = ui.find; return simple(f.q).split(" ").every((word) => simple(roleName(r)).includes(word)) && (!f.faction || ROLES[r].faction === f.faction) && (!f.mystic || ROLES[r].mystical) && (!f.dark || ROLES[r].dark_aura); };
function possibleView() {
  const f = ui.find, here = Object.keys(FACTIONS).filter((x) => state.possible.roles.some((r) => ROLES[r]?.faction === x));
  const chip = (key, text) => `<button class="small" data-a="only" data-id="${key}" aria-pressed="${f[key]}">${esc(text)}</button>`;
  return `<section class="card stack"><input id="find" type="search" value="${esc(f.q)}" placeholder="${esc(tr("jn_find"))}" aria-label="${esc(tr("jn_find"))}" autocomplete="off">
    <div class="row"><select id="find-f" class="grow" aria-label="${esc(tr("jn_faction"))}"><option value="">${esc(tr("jn_all_factions"))}</option>${here.map((x) => `<option value="${x}"${x === f.faction ? " selected" : ""}>${esc(L(FACTIONS[x].names))}</option>`).join("")}</select>${chip("mystic", tr("jn_mystics"))}${chip("dark", tr("jn_dark"))}</div>${state.pics?.length ? button("symbols", tr(me.symbols ? "jn_pictures" : "jn_symbols"), 'class="bare small soft"') : ""}</section>
    <div id="roles" class="stack">${possibleList()}</div>`;
}
function possibleList() {
  const p = state.possible, item = (r) => `<details><summary>${emblem(r)} ${esc(roleName(r))}${ROLES[r].mystical ? ' <span class="tag m">M</span>' : ""}${ROLES[r].dark_aura ? ` <span class="tag o">${me.lang ? "O" : "D"}</span>` : ""}</summary><p class="hint">${esc(L(ROLES[r].description))}</p></details>`;
  const known = (list) => list.filter((r) => r in ROLES).sort((a, b) => roleName(a).localeCompare(roleName(b)));
  const f = ui.find, all = !f.q.trim() && !f.faction && !f.mystic && !f.dark, shown = known(p.roles).filter(matches);
  const factions = Object.keys(FACTIONS).map((x) => [x, shown.filter((r) => ROLES[r].faction === x)]).filter((x) => x[1].length);
  return (factions.map(([x, list]) => `<section class="card"><h3>${esc(L(FACTIONS[x].names))} <span class="soft">${list.length}</span></h3>${FACTIONS[x].win_conditions ? `<p class="hint">${esc(L(FACTIONS[x].win_conditions))}</p>` : ""}${list.map(item).join("")}</section>`).join("") || `<p class="soft">${esc(tr("jn_none"))}</p>`)
    + (all ? `<section class="card"><p>${esc(tr(p.spirits ? "jn_spirits_yes" : "jn_spirits_no"))}</p>${p.talismans.length ? `<h3>${esc(tr("jn_talismans"))}</h3>${known(p.talismans).map(item).join("")}` : ""}</section>` : "");
}

const severalAllowed = () => { const b = state.ballot; return ui.power && b.power && !b.power.votes ? b.power.many : b.many; };
const watchHtml = () => `<section class="card stack"><h3>${esc(tr("jn_watch"))}</h3>${state.watch.map(([name, to]) => `<p>${esc(name)} \u2192 <b>${esc(to.join(", "))}</b></p>`).join("") || `<p class="soft">${esc(tr("jn_watch_none"))}</p>`}</section>`;
function voteView() {
  if (state.watch) return `<p>${esc(tr("jn_spied"))}</p>${watchHtml()}`;
  const b = state.ballot, nameOf = (pid) => b.people.find((x) => x[0] === pid)?.[1] || "?", power = b?.power;
  if (b?.mine && !ui.changing) {
    return `<section class="card mine"><h2>${esc(b.mine.length ? b.mine.map(nameOf).join(", ") : tr("jn_voted_none"))}</h2><p>${esc(!b.used ? tr("jn_voted") : tr(power?.votes ? "jn_voted_pointed" : "jn_pointed"))}</p>${button("change", tr("jn_change"))}</section>`;
  }
  if (b) {
    // The same for everyone, and no role is named: the neighbours can see this page
    const points = ui.power && !power?.votes && !power?.spy, spying = ui.power && power?.spy, title = tr(points ? "jn_point" : b.stage === "runoff" ? "jn_runoff" : "jn_accuse");
    return `<section class="stack"><h2>${esc(title)}</h2><label class="card row"><input type="checkbox" id="power"${ui.power ? " checked" : ""}><span class="grow">${esc(tr("jn_power"))}</span></label>
      ${ui.power ? `<p class="do">${esc(tr(!power ? "jn_power_none" : power.spy ? "jn_power_spy" : power.votes ? "jn_power_too" : "jn_power_instead"))}</p>` : ""}${severalAllowed() ? `<p class="hint">${esc(tr("jn_many"))}</p>` : ""}
      ${spying ? button("vote", tr("jn_spy_go"), 'class="main big"') : b.people.map(([pid, name]) => `<button class="pickone" data-a="pick" data-id="${esc(pid)}" aria-pressed="${ui.draft.includes(pid)}">${esc(name)}</button>`).join("")}
      ${spying ? "" : button("vote", tr(points ? "jn_send_point" : "jn_send"), `class="main big"${ui.draft.length && !(ui.power && !power) ? "" : " disabled"}`)}${button("abstain", tr("jn_nobody"))}</section>`;
  }
  return "";
}

function insideView() {
  const bar = `<div class="bar"><div class="row"><span class="dot${ui.live ? " on" : ""}"></span><span class="grow soft">${esc(state.name)} \u00b7 ${esc(tr(ui.live ? "jn_online" : "jn_offline"))}</span>${button("lang", me.lang ? "EN" : "IT", 'class="bare small soft"')}${button("leave", tr("jn_leave"), 'class="bare small soft"')}</div>${clock.on && state.stage === "game" ? `<p class="soft">${esc(tr("jn_timer"))} <b id="clock" class="clock">${esc(clockText())}</b></p>` : ""}</div>`;
  if (state.stage === "lobby" || state.stage === "waiting") return `${bar}<section class="card mine"><h2>${esc(tr("jn_in", { name: state.name }))}</h2><p>${esc(tr(state.stage === "lobby" ? "jn_wait_start" : "jn_wait_seat"))}</p></section>`;
  if (state.night && !ui.look && !state.card.gone) return `<section class="darkroom">${emblem("night", "big")}<h2>${esc(tr("jn_night"))}</h2><p class="soft">${esc(tr("jn_night_info"))}</p>${button("look", tr("jn_night_look"), 'class="bare soft"')}</section>`;
  const tabs = [...(state.recap ? [["recap", "jn_recap"]] : []), ...(state.ballot || state.watch ? [["vote", "jn_vote"]] : []), ["role", "jn_role"], ["possible", "jn_possible"], ["game", "jn_game"], ["words", "jn_words"]];
  return `${bar}${state.stage === "over" ? `<p class="note info">${esc(tr("jn_over"))}</p>` : ""}<div class="tabs">${tabs.map(([k, t]) => `<button data-a="tab" data-id="${k}"${ui.tab === k ? ' aria-current="true"' : ""}>${esc(tr(t))}</button>`).join("")}</div>
    ${{ role: cardView, possible: possibleView, game: gameView, words: glossaryView, recap: recapView, vote: voteView }[ui.tab]()}`;
}

function draw() {
  document.documentElement.lang = me.lang ? "it" : "en";
  const open = [...document.querySelectorAll("details[open] summary")].map((x) => x.textContent), y = scrollY, field = document.activeElement, caret = field?.selectionStart;
  document.getElementById("guest").innerHTML = ui.view === "enter" ? enterView()
    : ui.view === "taken" ? `<section class="card stack"><p>${esc(tr("jn_taken", { name: ui.why }))}</p>${button("sure", tr("jn_its_me"), 'class="main big"')}${button("rename", tr("jn_other_name"))}</section>`
    : ui.view === "stop" ? `<section class="card stack"><p>${esc(tr(ui.why))}</p>${button("rename", tr("jn_retry"), 'class="main big"')}</section>`
    : state ? insideView()
    : `<section class="card stack"><h2>${esc(me.name)}</h2><p>${esc(tr(ui.why || "jn_searching"))}</p>${button("rename", tr("w_cancel"))}</section>`;
  for (const s of document.querySelectorAll("summary")) if (open.includes(s.textContent)) s.parentElement.open = true;
  if (field?.id) {                                    // something arrived while writing: go on from there
    const same = document.getElementById(field.id);
    same?.focus({ preventScroll: true });
    if (same?.type === "search") same.setSelectionRange(caret, caret);
  }
  document.querySelector(".tabs [aria-current]")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  scrollTo(0, y);
}

const vote = (to, power = false) => { if (send(conn, { t: "vote", id: state.ballot.id, for: to, power })) { ui.changing = false; Object.assign(state.ballot, { mine: to, used: power }); draw(); } };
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
  rename: () => { attempt++; clearTimeout(retry); hangUp(); me.inside = false; state = null; forgetPictures(); remember(); ui.view = "enter"; draw(); },
  leave: () => { if (confirm(tr("jn_leave_q"))) { send(conn, { t: "bye" }); setTimeout(CLICK.rename, 200); } },
  lang: () => { me.lang = me.lang ? 0 : 1; remember(); draw(); },
  symbols: () => { me.symbols = !me.symbols; remember(); usePictures(); draw(); askPicture(); },
  look: () => { ui.look = true; draw(); },
  know: () => { ui.know = !ui.know; draw(); },
  draw: () => { ui.drew = true; send(conn, { t: "draw" }); },
  see: () => { ui.seen = !ui.seen; if (ui.seen) send(conn, { t: "seen" }); scrollTo(0, 0); draw(); },
  tab: (id) => { Object.assign(ui, { tab: id, seen: false, know: false }); scrollTo(0, 0); draw(); },
  pick: (id) => { ui.draft = ui.draft.includes(id) ? ui.draft.filter((x) => x !== id) : severalAllowed() ? [...ui.draft, id] : [id]; draw(); },
  only: (id) => { ui.find[id] = !ui.find[id]; draw(); },
  vote: () => { if (ui.power && state.ballot.power?.spy) send(conn, { t: "vote", id: state.ballot.id, for: [], power: true }); else vote(ui.draft, ui.power); }, abstain: () => vote([]),
  change: () => { Object.assign(ui, { changing: true, draft: [...state.ballot.mine], power: state.ballot.used }); draw(); },
};
function begin(sure = false) {
  Object.assign(ui, { view: "search", why: "" });
  tries = 0;
  draw();
  connect(sure);
}
document.addEventListener("click", (e) => { const b = e.target.closest("[data-a]"); if (b) CLICK[b.dataset.a](b.dataset.id); });
document.addEventListener("input", (e) => { if (e.target.id === "find") { ui.find.q = e.target.value; document.getElementById("roles").innerHTML = possibleList(); }
  if (e.target.id === "find-w") { ui.word = e.target.value; document.getElementById("words").innerHTML = wordList(); } });
document.addEventListener("change", (e) => {
  if (e.target.id === "find-f") { ui.find.faction = e.target.value; draw(); }
  if (e.target.id === "power") { ui.power = e.target.checked; if (!severalAllowed()) ui.draft = ui.draft.slice(0, 1); draw(); }
});
document.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.id === "who") CLICK.enter(); });

if (me.inside) begin(); else draw();
