// The live game: calls, players, votes and log.

import { emblem, scene } from "./art.js";
import { composeText, D, kind, ROLES, stepsFor } from "./data.js";
import { ACTIONS, ALIVE, CRIMINAL_POWERS, DAY, KILLED, MARKS, MYSTIC_CALLS, OUT, PEACE } from "./rules.js";
import { byName, facName, L, monacoShown, roleName, S, tr } from "./state.js";
import { autosave } from "./saves.js";
import { $, ask, askOne, dialog, esc, ICON, toast } from "./ui.js";
import { announceView, remindersFor } from "./setup.js";
import { playersView } from "./players.js";
import { render } from "./app.js";
import { lobbyButton, newsButton, pollPanel, recapButton, seenPanel, votedByHand } from "./lobby.js";

export const section = () => S.game.s.number === 1 ? "first_night" : "every_night";
export const steps = () => stepsFor(D.calls[section()], S.game.s.possible);
export const isDay = () => S.game.s.phase === DAY;

export function touched() {
  const g = S.game, s = g.s;
  if (!s.ended) {                       // the first time the game turns out to be over, propose to close it
    const over = isDay() ? g.gameOver() : null, key = over ? over[0][0] : "";
    if (key && key !== s.over_asked) setTimeout(offerEnd, 50);
    s.over_asked = key;
  }
  render();
}
export function change(fn, msg) {
  S.game.checkpoint();
  if (msg) S.game.log(msg);
  fn();
  touched();
}
const bullets = (title, rows) => rows.length ? [`${title}\n${rows.map((r) => `\u2022 ${r}`).join("\n")}`] : [];

export function winnersText(over) {
  return `${L(over[0])}\n\n${tr("live_winners")}\n${over[1].map((x) => `\u2022 ${L(x)}`).join("\n")}`;
}
async function offerEnd() {
  const g = S.game, over = g && isDay() && !g.s.ended ? g.gameOver() : null;
  if (!over) return;
  const more = g.pending().length ? `\n\n${tr("live_over_pending")}` : "";
  const v = await dialog({ text: winnersText(over) + more, buttons: [["no", tr("w_go_on")], ["yes", tr("live_end"), "main"]] });
  if (v === "yes" && S.game === g) { g.endGame(); touched(); }
}

function missingRows(list) {
  const ids = S.game.missingActions(list.map((x) => x.id));
  return list.map((x, i) => ids.includes(x.id) ? i : -1).filter((i) => i >= 0);
}

export async function nextPhase() {
  const g = S.game;
  if (g.s.ended) return;
  if (isDay()) {
    const issues = g.s.burned_today ? [] : [tr(g.s.accused.length ? "live_no_runoff_end" : "live_no_vote_today")];
    issues.push(...bullets(tr("live_missing_alerts"), g.pending().map(L)));
    if (issues.length && !await ask([...issues, tr("live_confirm_to_night")].join("\n\n"))) return;
    g.endDay();
    S.tab = "calls";
  } else {
    const list = steps(), missing = missingRows(list);
    const issues = [...g.nightWarnings().map(L), ...bullets(tr("live_missing_calls"), missing.map((i) => L(list[i].name)))];
    if (issues.length && !await ask([...issues, tr("live_confirm_night")].join("\n\n"))) {
      if (missing.length) { S.tab = "calls"; g.s.step = missing[0]; render(); }
      return;
    }
    g.endNight(monacoShown());
    S.tab = "morning";
  }
  S.ui.pick = {};
  scrollTo(0, 0);
  touched();
}

export function liveView() {
  if (!S.game || S.ui.table) return playersView();
  if (S.announce) return `<div class="stack">${seenPanel()}${announceView()}</div>`;
  const g = S.game, s = g.s, day = isDay(), alive = g.alive().length;
  const count = `<span class="alive">${esc(tr("live_in_play"))}: <b>${alive}</b>/${s.players.length}</span>`, bits = [];
  if (s.selected.includes("appestato")) bits.push(`${esc(tr("live_infected"))}: <b>${g.inPlay().filter((p) => g.isInfected(p)).length}</b> (${esc(tr("live_limit"))} ${Math.max(1, Math.floor(alive / 2))})`);
  if (s.templar_deadline) bits.push(`${esc(tr("live_templar"))}: <b>${Math.max(0, s.templar_deadline - s.number)}</b>`);
  const tabs = [...(day ? [["morning", "live_tab_morning"], ["votes", "live_tab_votes"]] : [["calls", "w_calls_tab"]]), ["players", "w_players_tab"], ["log", "live_tab_log"]];
  if (!tabs.some((t) => t[0] === S.tab)) S.tab = tabs[0][0];
  const narrowOnly = S.tab === "players", shown = narrowOnly ? tabs[0][0] : S.tab;     // on a wide screen the players are always there
  const body = (t) => ({ calls: callsTab, morning: morningTab, votes: votesTab, log: logTab, players: playersTab })[t]();
  return `<div class="live two-col">
    <div class="phase full${day ? " day" : ""}">${scene(day)}<h2>${esc(s.ended ? tr("live_ended") : `${tr(day ? "live_day" : "live_night")} ${s.number}`)}${count}</h2>${bits.length ? `<span class="bits">${bits.join(" &nbsp;\u00b7&nbsp; ")}</span>` : ""}<span class="gap"></span>
      ${lobbyButton()}<button class="small ic" data-a="excluded" aria-label="${esc(tr("w_excluded_btn"))}" title="${esc(tr("w_excluded_btn"))}">${ICON.ban}<span class="wide">${esc(tr("w_excluded_btn"))}</span></button><button class="small ic" data-a="undo" aria-label="${esc(tr("live_undo"))}" title="${esc(tr("live_undo"))}"${g.canUndo() ? "" : " disabled"}>${ICON.undo}<span class="wide">${esc(tr("live_undo"))}</span></button>
      <button class="main small" data-a="nextPhase"${s.ended ? " disabled" : ""} aria-label="${esc(tr(day ? "live_to_night" : "live_to_day"))}"><span class="narrow">${esc(tr(day ? "live_night" : "live_day"))} \u25b8</span><span class="wide">${esc(tr(day ? "live_to_night" : "live_to_day"))}</span></button></div>
    ${g.alerts().length ? `<div class="stack full" style="gap:6px">${g.alerts().map(alertCard).join("")}</div>` : ""}
    <section class="card wide">${playersTab()}</section>
    <div class="stack"><div class="tabs" role="tablist">${tabs.map(([t, k]) => `<button role="tab" data-a="tab" data-v="${t}" class="${t === "players" ? "narrow" : ""}"${t === S.tab ? ' aria-current="true"' : ""}>${esc(tr(k))}</button>`).join("")}</div>
      ${narrowOnly ? `<div class="narrow">${playersTab()}</div><div class="wide">${body(shown)}</div>` : body(shown)}</div></div>`;
}

function alertCard({ tag, level, msg, action }, i) {
  const b = (a, key, cls = "") => `<button class="small ${cls}" data-a="${a}" data-n="${i}">${esc(tr(key))}</button>`;
  const buttons = tag.startsWith("over@") ? b("winners", "live_show_winners") + b("endGame", "live_end", "main")
    : tag === "ended" ? b("winners", "live_show_winners") + b("reopen", "live_reopen") + recapButton() : action ? b("applyAlert", tag.startsWith("draw@") ? "live_draw" : "live_apply", "main") : "";
  return `<div class="note ${level}"><p>${esc(L(msg))}</p>${tag === "ended" ? "" : `<button class="sq bare" data-a="hideAlert" data-n="${i}" aria-label="${esc(tr("live_hide"))}">\u2715</button>`}${buttons ? `<span class="row">${buttons}</span>` : ""}</div>`;
}

// calls

/** A call or a reminder as HTML, with what is to be done (not said) set apart. */
export const compose = (step, possible, selected = possible) => composeText(step, possible, selected, S.lang)
  .map(([action, text]) => action ? `<em class="do">[${text}]</em>` : text).join(" ");

function whoLine(step) {
  const g = S.game, bits = [], label = (rid) => L(step.name) === roleName(rid) ? "" : `${esc(roleName(rid))}: `;      // the title says it already
  for (const rid of [...step.roles, ...(step.also || [])]) {
    if (!g.s.selected.includes(rid)) continue;
    if (kind(rid) === "talisman") {
      const t = g.s.talismans[rid];
      bits.push(`${label(rid)}<b>${esc(t?.gone ? tr("live_destroyed") : g.player(t?.holder ?? null)?.name || "?")}</b>`);
      continue;
    }
    const owners = g.s.players.filter((p) => p.role === rid);
    if (!owners.length) bits.push(`${label(rid)}<b>?</b>`);
    for (const p of owners) bits.push(`${label(rid)}<b>${esc(p.name)}</b>${p.status === ALIVE ? "" : ` (${esc(statusText(p).toLowerCase())})`}${g.turned(p) ? ` (${esc(tr("live_lost_powers"))})` : ""}`);
  }
  return bits.join(" &nbsp;\u00b7&nbsp; ");
}

const playerOptions = (list, chosen, first = "live_choose") => `<option value="">${esc(tr(first))}</option>` + list.map((p) =>
  `<option value="${esc(p.pid)}"${p.pid === chosen ? " selected" : ""}>${esc(p.name)}${p.role ? ` (${esc(roleName(p.role))})` : ""}</option>`).join("");

const resultBox = (out, a) => out ? `<div class="res">${out.messages.map((m) => esc(L(m))).join("<br>")}</div>${out.effect && a ? `<button class="main" data-a="${a}">${esc(tr("live_apply"))}</button>` : ""}` : "";

export function pickFor(sid) {
  const key = `${S.game.when()}/${sid}/${S.game.s.attacks_done}`;
  if (S.ui.pick.key !== key) S.ui.pick = { key, pids: ["", ""], opt: false };
  return S.ui.pick;
}
export function outcome(sid) {
  const pick = pickFor(sid), pids = pick.pids.slice(0, ACTIONS[sid][1] === "curse" ? 2 : 1);
  return pids.every(Boolean) ? S.game.resolve(sid, pids, pick.opt) : null;
}
export function crimeOutcome(sid) {
  const c = S.ui.crime;
  if (c.key !== `${S.game.when()}/${sid}` || !c.who) return null;
  return S.game.criminalPower(c.who, sid, c.target || null);
}

/** The players to point to, as buttons. Once chosen, only they stay: another tap brings all of them back. */
function aimButtons(list, pids, label) {
  const full = pids.every(Boolean), people = full ? pids.map((x) => S.game.player(x)).filter(Boolean) : list;
  return `<div class="aims" role="group" aria-label="${esc(label)}">${people.map((p) => {
    const on = pids.includes(p.pid);
    return `<button id="aim-${esc(p.pid)}" data-a="aim" data-id="${esc(p.pid)}" aria-pressed="${on}"><b>${esc(p.name)}</b><small>${p.role ? esc(roleName(p.role)) : "?"}</small></button>`;
  }).join("")}${full ? `<button class="bare soft" data-a="aim" data-id="">${esc(tr("live_aim_again"))}</button>` : ""}</div>`;
}

const canAct = (sid) => ACTIONS[sid][1] === "attack" ? S.game.s.attacks_done < S.game.attacksAllowed() : !(sid in S.game.s.done);
function actionPanel(step) {
  const g = S.game, s = g.s, sid = step.id, what = ACTIONS[sid][1], attack = what === "attack";
  let head = "";
  if (attack) {
    const total = g.attacksAllowed();
    if (s.attacks_done >= total) return "";
    if (total > 1) head = `<b>${esc(tr("live_attack_n", { n: s.attacks_done + 1, total }))}</b>`;
  } else if (sid in s.done && what !== "talisman") return "";
  const pick = pickFor(sid), targets = g.targets(sid);
  if (sid === "velo_ogni" && !pick.pids[0] && !pick.changed) pick.pids[0] = g.nextVeilHolder()?.pid || "";
  const label = tr(["medium", "nosferatu", "heal"].includes(what) ? "live_target_dead" : "live_target");
  const option = what === "curse" && g.roleActive("becchino") ? "live_opt_gravedigger" : attack && g.roleActive("bracconiere") ? "live_opt_poacher" : "";
  const nobody = ["aura", "village", "mystic", "medium", "protect", "attack", "vampire", "nosferatu", "heal"].includes(what);
  return `<div class="card stack">${head}<span class="soft">${esc(label)}</span>
    ${aimButtons(targets, pick.pids.slice(0, what === "curse" ? 2 : 1), label)}
    ${option ? `<label class="row" style="flex-wrap:nowrap"><input type="checkbox" id="opt" data-c="opt"${pick.opt ? " checked" : ""}>${esc(tr(option))}</label>` : ""}
    ${resultBox(outcome(sid), sid in s.done && !attack ? "applyCall" : "")}
    ${nobody && !pick.pids[0] ? `<button data-a="nobody">${esc(tr("live_point_nobody_tip").split(":")[0])}</button>` : ""}</div>`;
}

function crimePanel(sid) {
  const g = S.game, ready = CRIMINAL_POWERS.filter((r) => g.holder(r) && !g.s.used.includes(r));
  if (!ready.length) return "";
  const key = `${g.when()}/${sid}`;
  if (S.ui.crime.key !== key) S.ui.crime = { key, who: "", target: "" };
  const c = S.ui.crime, needs = c.who && c.who !== "ladra" && !g.holder(MYSTIC_CALLS[sid]);
  return `<div class="card stack"><label class="stack" style="gap:6px"><span class="soft">${esc(tr("live_criminal"))}</span><select id="crime" data-c="crimeWho"><option value="">${esc(tr("live_nobody"))}</option>
    ${ready.map((r) => `<option value="${r}"${r === c.who ? " selected" : ""}>${esc(roleName(r))} (${esc(g.holder(r).name)})</option>`).join("")}</select></label>
    ${needs ? `<select id="crimet" data-c="crimeTarget" aria-label="${esc(tr("live_target"))}">${playerOptions(g.inPlay().filter((p) => p !== g.holder(c.who)), c.target)}</select>` : ""}${resultBox(crimeOutcome(sid), "applyCrime")}</div>`;
}

export function callsList(list, row) {
  const g = S.game, missing = missingRows(list), far = S.ui.far[1];
  return `<div class="calls">${list.map((x, i) => {
    const on = g.anyActive(x.roles), skip = missing.includes(i) && i < far;
    return `<button data-a="call" data-n="${i}" class="${on ? "on" : "off"}${skip ? " skip" : ""}${i === row ? " now" : ""}" title="${esc(skip ? tr("live_skipped_tip") : on ? "" : tr("live_not_in_play"))}">
      <span class="n">${skip ? "!" : x.id in g.s.done ? "\u2713" : i + 1}</span><span>${esc(L(x.name))}</span></button>`;
  }).join("")}</div>`;
}

function callsTab() {
  const g = S.game, s = g.s, list = steps();
  if (!list.length) return `<p>${esc(tr("no_roles_with_every_night"))}</p>`;
  const row = Math.min(Math.max(0, s.step), list.length - 1), step = list[row], sid = step.id;
  S.ui.far = [g.when(), S.ui.far[0] === g.when() ? Math.max(S.ui.far[1], row) : row];
  const active = g.anyActive(step.roles), sel = s.selected;
  let info = "";
  if (["guaritore_prima", "guaritore_ogni"].includes(sid) && sel.includes("appestato")) {
    const carrier = g.holder("appestato"), sick = g.infectedPlayers();
    if (carrier) for (const q of g.neighbours(carrier)) if (!sick.includes(q) && !g.immuneToInfection(q)) sick.push(q);
    info = `<div class="card">${esc(tr("live_infected_show"))}: <b>${sick.length}</b> (${esc(sick.map((p) => p.name).join(", ") || tr("live_none"))})</div>`;
  }
  let monk = "";
  if (sid === "monaco" && sel.includes("monaco")) monk = `<div class="card">${esc(tr("monaco_roles_shown_label"))}: <b>${esc(monacoShown().map(roleName).join(", ") || tr("monaco_no_roles_picked_label"))}</b>${monacoShown().length ? `<div class="row" style="margin-top:10px"><button class="main grow" data-a="showMonk">${esc(tr("monk_show"))}</button></div>` : ""}</div>`;
  const notes = remindersFor(section(), sel).filter((n) => (n.roles || []).some((r) => step.roles.includes(r)))
    .map((n) => [L(n.name), compose(n, sel)]).filter((n) => n[1]);
  const crew = [...step.roles, ...(step.also || [])];
  const roster = crew.some((r) => !sel.includes(r)) && crew.length > 1 ? `<p class="hint">${crew.map((r) => sel.includes(r) ? `<b>${esc(L(ROLES[r].name))}</b>` : `<s>${esc(L(ROLES[r].name))}</s>`).join(", ")}</p>` : "";
  const last = row === list.length - 1;
  const panel = sid in ACTIONS && active ? actionPanel(step) : "";
  const ready = sid in ACTIONS && active && canAct(sid) && outcome(sid)?.effect;        // chosen but not applied yet: the big button does that first
  return `<div class="night"><div class="card wide" style="padding:6px">${callsList(list, row)}</div><div class="stack">
    <section class="card stack call1${active ? "" : " idle"}"><div class="callhead">${emblem(step.roles.find((r) => sel.includes(r)) || step.roles[0], "mid")}<div class="grow"><h2>${esc(L(step.name))}</h2><p class="who">${whoLine(step) || `<span class="do">${esc(tr("live_not_in_play"))}</span>`}</p></div>
      <button class="narrow small" data-a="calls" aria-label="${esc(tr("w_call_of", { n: row + 1, total: list.length }))}. ${esc(tr("w_all_calls"))}">${row + 1}/${list.length}${missingRows(list).some((i) => i < S.ui.far[1]) ? ' <b class="do">!</b>' : ""} \u25be</button></div>
      <p class="say">${compose(step, s.possible, sel)}</p>${roster}</section>
    ${monk}${sid in MYSTIC_CALLS && s.number > 1 ? crimePanel(sid) : ""}${info}
    ${panel}
    ${sid in s.done ? `<div class="ok">\u2713 ${s.done[sid].map((m) => esc(L(m))).join("<br>")}</div>` : ""}
    ${notes.map(([n, t]) => `<p class="hint"><b>${esc(n)}</b>: ${t}</p>`).join("")}
    <div class="step"><button data-a="step" data-n="-1"${row ? "" : " disabled"}>${esc(tr("live_prev_call"))}</button>${ready ? `<button class="main" data-a="applyCall">${esc(tr("live_apply"))}</button>` : `<button class="main" data-a="step" data-n="1"${last && s.ended ? " disabled" : ""}>${esc(tr(last ? "live_to_day" : "live_next_call"))}</button>`}</div>
  </div></div>`;
}

// players

export const statusText = (p) => tr({ [ALIVE]: "live_st_alive", [KILLED]: "live_st_killed", [OUT]: "live_st_out" }[p.status]) + (p.status === OUT && p.out_when ? ` (${p.out_when})` : "");

function marksOf(p) {
  const g = S.game, s = g.s, out = [];
  if (s.selected.includes("appestato") && p.status !== OUT && g.isInfected(p)) out.push(tr("mark_infected"));
  if (p.status !== OUT && p.role && g.isCursed(p)) out.push(tr("mark_cursed"));
  if (p.marks.protected === s.number && !isDay()) out.push(tr("mark_protected"));
  if (s.lovers && !s.lovers_broken && s.lovers[1] === p.pid) out.push("Romeo");
  for (const k of ["beloved", "criminal", "sided_negromante", "shield_used"]) if (p.marks[k]) out.push(tr("mark_" + k));
  if (p.marks.wolf) out.push(tr("mark_wolf"));
  if (g.turned(p)) out.push(tr(p.marks.spawn_vampiri ? "mark_spawn_vampiri" : "mark_spawn_nosferatu"));
  if (s.winners.some((w) => w[1] === p.pid)) out.push(tr("mark_won"));
  if (p.marks.dies_night) out.push(tr("mark_dies_night"));
  if (p.first_role && p.role !== p.first_role) out.push(`${tr("live_was")} ${roleName(p.first_role)}`);
  for (const [t, d] of Object.entries(s.talismans)) if (d.holder === p.pid && !d.gone) out.push(roleName(t));
  if (p.spirit) out.push(`${tr("live_spirit")}: ${roleName(p.spirit)}`);
  if (p.past_spirit && !p.spirit) out.push(tr("live_past_spirit", { name: roleName(p.past_spirit) }));
  if (p.peace) out.push(tr("live_peace"));
  if (p.note) out.push(p.note);
  return out;
}

// What a player's card can tell besides name, role and marks, and the roles that make it worth seeing at a glance
export const INFO = {
  faction: ["azzeccagarbugli", "oratore", "borgomastro", "mercante"],
  village: ["sensitiva"],
  aura: ["veggente", "medium", "velo_del_destino", "presenza"],
  mystic: ["mago", "boia", "inquisitore", "templare", "vampiro", "nosferatu"],
  shadow: ["boia", "spada"],
  out: null,
};
const suggested = () => Object.keys(INFO).filter((k) => !INFO[k] || INFO[k].some((r) => S.game.s.selected.includes(r)));
export const shownNow = () => S.shown || suggested();

function pillsOf(p) {
  const g = S.game, on = shownNow(), out = [], pill = (text, cls = "") => out.push(`<span class="pill ${cls}">${esc(text)}</span>`);
  if (p.role) {
    const faction = g.faction(p), village = faction === "villaggio";
    if (on.includes("faction")) pill(faction === "nessuna" ? tr("w_no_faction") : facName(faction));
    if (on.includes("village") && !(village && on.includes("faction"))) pill(tr(village ? "w_village" : "w_not_village"), village ? "" : "v");
    if (on.includes("aura") && g.darkReasons(p).length) pill(tr("w_dark_short"), "a");
    if (on.includes("mystic") && g.isMystic(p)) pill(tr("w_mystic_short"), "m");
    if (on.includes("shadow") && g.isShadow(p)) pill(tr("w_shadow"), "s");
  }
  for (const m of marksOf(p)) pill(m, "mk");
  return out.join("");
}

function playersTab() {
  const g = S.game, on = shownNow(), day = isDay(), auto = JSON.stringify(on) === JSON.stringify(suggested());
  const list = g.s.players.map((p, i) => [p, i]).filter(([p]) => p.status !== OUT || on.includes("out"));
  const names = on.map((k) => tr("w_info_" + k)).join(", ") || tr("live_none");
  return `<button class="showbar" data-a="showInfo" aria-expanded="${Boolean(S.ui.showInfo)}"><span><span class="soft">${esc(tr("w_show"))}:</span> ${esc(names)}</span><span class="soft">${S.ui.showInfo ? "\u25b4" : "\u25be"}</span></button>
  ${S.ui.showInfo ? `<div class="shown" role="group" aria-label="${esc(tr("w_show"))}">${Object.keys(INFO).map((k) =>
    `<button data-a="shown" data-id="${k}" aria-pressed="${on.includes(k)}">${esc(tr("w_info_" + k))}</button>`).join("")}${auto ? "" : `<button class="bare" data-a="shownAuto">${esc(tr("w_suggested"))}</button>`}</div>` : ""}
  <div class="cards" data-drag="players">${list.map(([p, i]) => {
    const id = esc(p.pid), pills = pillsOf(p), quick = p.status !== ALIVE ? [ALIVE, "w_back"] : day ? [OUT, "w_eliminate"] : [KILLED, "w_kill"];
    return `<article class="pc ${esc(p.status)}" data-key="${id}"><button class="body" data-a="player" data-id="${id}" title="${esc(tr("w_edit"))}" aria-label="${esc(tr("w_edit"))} ${esc(p.name)}">${p.role ? emblem(p.role, "med") : `<span class="emb med">?</span>`}<span><b class="nm"><span class="seat">${i + 1}</span> ${esc(p.name)}</b><span class="r">${p.role ? esc(roleName(p.role)) : esc(tr("w_role_unknown"))}</span></span></button>
      <span class="acts"><button data-nodrag data-a="quick" data-id="${id}" data-v="${quick[0]}">${esc(tr(quick[1]))}</button></span>
      ${pills || p.status !== ALIVE ? `<p class="pills">${p.status === ALIVE ? "" : `<span class="pill x">${esc(statusText(p))}</span>`}${pills}</p>` : ""}</article>`;
  }).join("")}</div>${list.length > 1 ? `<p class="hint" style="margin-top:10px">${esc(tr("w_hold_move"))}</p>` : ""}${g.spiritsOn() ? `<p class="hint" style="margin-top:10px">${esc(tr("live_deck", { cards: g.deck().map((r) => r === PEACE ? tr("live_peace") : roleName(r)).sort().join(", ") }))}</p>` : ""}<button style="margin-top:12px;width:100%" data-a="addPlayer">${esc(tr("live_add_player"))}</button>`;
}

export function playerSheet(pid) {
  const g = S.game, s = g.s, p = g.player(pid), id = esc(pid);
  if (!p) return "";
  const check = (c, key, on, label) => `<label><input type="checkbox" id="pm-${key}" data-c="${c}" data-id="${id}" data-k="${key}"${on ? " checked" : ""}>${esc(label)}</label>`;
  const marks = Object.keys(MARKS).filter((k) => MARKS[k].some((r) => s.selected.includes(r)) && !(k === "shield_used" && p.role !== "ladra")
    && !(k === "sided_negromante" && (p.role !== "becchino" || !s.selected.includes("negromante")))).map((k) => check("mark", k, p.marks[k], tr("mark_" + k)));
  const juliet = s.players.find((q) => q.first_role === "giulietta");
  if (juliet && juliet !== p) marks.push(check("romeo", "romeo", s.lovers && s.lovers[1] === pid, "Romeo"));
  for (const t of s.selected.filter((r) => kind(r) === "talisman")) marks.push(check("holds", t, s.talismans[t]?.holder === pid && !s.talismans[t].gone, `${tr("live_holds")} ${roleName(t)}`));
  const spirits = s.selected.filter((r) => kind(r) === "spirit");
  const roles = [...new Set([...s.selected.filter((r) => kind(r) === "role"), ...s.players.map((q) => q.role).filter(Boolean)])].sort(byName);
  const why = g.darkReasons(p).map((k) => k.startsWith("mark_") ? tr(k).toLowerCase() : tr(k)).join(", ");
  const st = (v, key) => `<button data-a="status" data-id="${id}" data-v="${v}"${p.status === v ? " disabled" : ""}>${esc(tr(key))}</button>`;
  return `<div class="stack"><div class="row">${p.role ? emblem(p.role, "mid") : ""}<h2 class="grow">${esc(p.name)}</h2><button class="sq bare" data-a="closeSheet" aria-label="${esc(tr("w_close"))}">\u2715</button></div>
    <p class="hint">${esc(statusText(p))}${why ? ` \u00b7 <span class="au">\u25cf ${esc(tr("aura_tip"))}: ${esc(why)}</span>` : ""}</p>
    <div class="row even">${isDay() ? "" : st(KILLED, "live_kill")}${st(OUT, "live_eliminate")}${st(ALIVE, "live_restore")}</div>
    <div class="two"><label><span class="soft">${esc(tr("live_col_name"))}</span><input id="pname" data-c="pname" data-id="${id}" value="${esc(p.name)}" maxlength="60" autocomplete="off"></label>
    <label><span class="soft">${esc(tr("live_col_role"))}</span><select id="prole" data-c="prole" data-id="${id}"><option value="">\u2014</option>${roles.map((r) => `<option value="${r}"${r === p.role ? " selected" : ""}>${esc(roleName(r))}</option>`).join("")}</select></label></div>
    <label><span class="soft">${esc(tr("w_note"))}</span><input id="pnote" data-c="pnote" data-id="${id}" value="${esc(p.note)}" autocomplete="off"></label>
    ${spirits.length && p.status === OUT ? `<label><span class="soft">${esc(tr("live_spirit"))}</span><select id="pspirit" data-c="pspirit" data-id="${id}"><option value="">${esc(tr(p.past_spirit ? "live_discarded" : "live_to_draw"))}</option><option value="${PEACE}"${p.peace ? " selected" : ""}>${esc(tr("live_peace"))}</option>${g.isSettled(p) ? "" : spirits.filter((r) => r === p.spirit || !s.players.some((q) => q.spirit === r)).map((r) => `<option value="${r}"${r === p.spirit ? " selected" : ""}>${esc(roleName(r))}</option>`).join("")}</select></label>${g.isSettled(p) ? `<p class="hint">${esc(tr("live_settled"))}</p>` : ""}` : ""}
    ${marks.length ? `<div><span class="soft">${esc(tr("live_col_marks"))}</span><div class="toggles">${marks.join("")}</div></div>` : ""}
    ${g.knownBy(p).length ? `<details><summary style="min-height:44px;padding-top:10px">${esc(tr("live_knows"))} (${g.knownBy(p).length})</summary>${g.knownBy(p).map(([when, msg]) => `<p class="hint"><b>${esc(tr(when[0] === "N" ? "live_night" : "live_day"))} ${when.slice(1)}</b>: ${esc(L(msg))}</p>`).join("")}</details>` : ""}
    <div class="row"><button class="grow" data-a="moveUp" data-id="${id}">\u25b2 ${esc(tr("w_up"))}</button><button class="grow" data-a="moveDown" data-id="${id}">\u25bc ${esc(tr("w_down"))}</button></div>
    <div class="row">${p.role ? `<button class="grow" data-a="showAgain" data-id="${id}">${esc(tr("reveal_again").replace("...", ""))}</button>` : ""}<button class="bad" data-a="removePlayer" data-id="${id}">${esc(tr("live_remove_player"))}</button></div></div>`;
}

// morning, votes, log

function morningTab() {
  const g = S.game, notes = stepsFor(D.reminders.morning, g.s.selected).map((n) => [L(n.name), compose(n, g.s.selected)]).filter((n) => n[1]);
  return `<section class="card stack"><h2>${esc(tr("live_say_aloud"))}</h2>${g.announcements().map((x) => `<p class="say">${esc(L(x))}</p>`).join("")}${newsButton()}</section>
    ${notes.length ? `<section class="stack" style="gap:6px"><h3>${esc(tr("live_reminders"))}</h3>${notes.map(([n, t]) => `<p class="hint"><b>${esc(n)}</b>: ${t}</p>`).join("")}</section>` : ""}
    <button data-a="tab" data-v="votes">${esc(tr("live_tab_votes"))} \u25b8</button>`;
}

function votesText(stage) {
  const g = S.game, [of, many] = g.expectedVotes(stage), gap = g.votesGap(stage);
  const n = Object.values(g.currentVotes(stage)).reduce((a, b) => a + b, 0);
  return [tr(many ? "live_votes_count_min" : "live_votes_count", { n, of }), gap ? tr(gap > 0 ? "live_votes_missing" : "live_votes_extra", { n: Math.abs(gap) }) : ""];
}
export const votesOk = async (stage) => !S.game.votesGap(stage) || await ask(`${votesText(stage).join(", ")}.\n\n${tr("live_go_on")}`);

export const clock = { left: 300, total: 300, until: 0 };
const clockText = () => { const t = clock.until ? Math.max(0, Math.ceil((clock.until - Date.now()) / 1000)) : clock.left; return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`; };
export function tick() { const el = $("clock"); if (el) el.textContent = clockText(); }
export const keepTalk = (t) => { S.talk = clock.total = t; };
setInterval(() => {
  if (!clock.until) return;
  if (Date.now() >= clock.until) {
    clock.until = 0; clock.left = 0;
    navigator.vibrate?.([300, 150, 300]);
    toast(tr("w_time_up"));
    if (S.view === "live") render();
  }
  tick();
}, 250);

function votesTab() {
  const g = S.game, s = g.s;
  const timer = `<div class="row card timer"><span class="soft wide">${esc(tr("live_timer"))}</span>${clock.until ? `<span id="clock" class="clock grow">${clockText()}</span>`
    : `<span class="clock grow set"><input id="mins" data-i="clock" type="number" inputmode="numeric" min="0" max="99" value="${Math.floor(clock.left / 60)}" aria-label="${esc(tr("w_minutes"))}">:<input id="secs" data-i="clock" type="number" inputmode="numeric" min="0" max="59" value="${String(clock.left % 60).padStart(2, "0")}" aria-label="${esc(tr("w_seconds"))}"></span>`}
    <button class="sq" data-a="time" data-n="-60" aria-label="-1 ${esc(tr("w_minutes"))}">\u22121</button><button class="sq" data-a="time" data-n="60" aria-label="+1 ${esc(tr("w_minutes"))}">+1</button>
    <button data-a="clock">${esc(tr(clock.until ? "live_timer_pause" : "live_timer_start"))}</button><button class="ic" data-a="clockReset" aria-label="${esc(tr("live_timer_reset"))}" title="${esc(tr("live_timer_reset"))}">${ICON.undo}</button></div>`;
  if (s.burned_today) {
    const revenge = g.burnedMonster()
      ? `<div class="card stack"><label class="stack"><span>${esc(tr("live_monster"))}</span><select id="revenge" data-c="revenge">${playerOptions(g.alive(), "")}</select></label></div>` : "";
    return `${timer}<p>${esc(tr("live_votes_done"))}</p>${revenge}<button class="main" data-a="nextPhase"${s.ended ? " disabled" : ""}>${esc(tr("live_to_night"))}</button>`;
  }
  const runoff = s.accused.map((x) => g.player(x)).filter(Boolean), stage = runoff.length ? "runoff" : "accuse", people = runoff.length ? runoff : g.alive();
  const tally = g.tally(stage);
  const rows = people.map((p) => {
    const [total, why] = tally[p.pid] || [0, []], n = Number(s.votes[stage]?.[p.pid]) || 0, pid = esc(p.pid);
    return `<div class="vote"><span>${esc(p.name)}<br><button class="bare who" id="who-${pid}" data-a="whoVoted" data-id="${pid}" aria-expanded="${S.ui.who === p.pid}" aria-label="${esc(`${tr("live_who_voted")}: ${p.name}`)}">${esc(tr("live_who_voted"))} ${S.ui.who === p.pid ? "\u25b4" : "\u25be"}</button></span><span class="num"><button class="sq" data-a="vote" data-id="${pid}" data-n="-1" id="less-${pid}" aria-label="\u2212 ${esc(p.name)}"${n ? "" : " disabled"}>\u2212</button>
      <input id="v-${pid}" type="number" inputmode="numeric" min="0" max="99" data-i="votes" data-id="${pid}" value="${n}" aria-label="${esc(tr("live_votes"))}: ${esc(p.name)}"><button class="sq" data-a="vote" data-id="${pid}" data-n="1" aria-label="+ ${esc(p.name)}">+</button></span><b id="tot-${pid}">${total}</b>
      <span class="why" id="why-${pid}"${why.length ? "" : " hidden"}>${esc(why.map(L).join(", "))}</span><span class="why" id="names-${pid}"${g.votersFor(stage, p.pid).length ? "" : " hidden"}>${namedHtml(stage, p.pid)}</span>${S.ui.who === p.pid ? voterPicker(stage, p) : ""}</div>`;
  }).join("");
  const pointers = g.pointerRoles(stage).map((rid) => {
    const now = g.pointer(stage, rid), label = esc(tr("live_points", { role: roleName(rid) }));
    if (rid === "oratore") return `<div><span class="soft">${label}</span><div class="opts">${people.map((p) => `<label><input type="checkbox" id="or-${esc(p.pid)}" data-c="orator" data-id="${esc(p.pid)}"${now.includes(p.pid) ? " checked" : ""}>${esc(p.name)}</label>`).join("")}</div></div>`;
    return `<label class="stack" style="gap:4px"><span class="soft">${label}</span><select id="pt-${rid}" data-c="pointer" data-id="${rid}">${playerOptions(people, now[0], "live_nobody")}</select></label>`;
  }).join("");
  let title, info = "", ends;
  const direct = `<button data-a="directBurn">${esc(tr("live_burn_direct"))}</button>`;
  if (stage === "accuse") {
    title = "live_accuse";
    ends = `<button class="main grow" data-a="toRunoff">${esc(tr("live_to_runoff"))}</button>`;
    info = `<div class="row accusing"><button class="grow" data-a="pickAccused">${esc(tr("live_pick_accused"))}</button>${direct}</div>`;
  } else {
    const city = g.cityAlive(), silent = runoff.filter((p) => !city.includes(p)).map((p) => p.name).join(", ") || tr("live_none");
    title = "live_runoff";
    ends = `<button data-a="backAccuse">${esc(tr("live_back_accuse"))}</button><button data-a="editAccused">${esc(tr("live_edit_accused"))}</button>${direct}<button class="main grow" data-a="confirmBurn">${esc(tr("live_confirm_burn"))}</button>`;
    info = `<p class="hint">${esc(runoff.length === 1 ? tr("live_single_accused") : tr("live_cannot_vote", { names: silent }))}</p>`;
  }
  return `${timer}<section class="stack"><h2>${esc(tr(title))}</h2>${info}${stage === "runoff" && runoff.length === 1 ? "" : `<p id="vcount">${countHtml(stage)}</p>`}${pollPanel(stage)}
    <div class="votes">${rows}</div>${pointers}<div class="res" id="vresult">${resultHtml(stage)}</div><div class="row">${ends}</div></section>`;
}

const stageNow = () => S.game.s.accused.length ? "runoff" : "accuse";
function countHtml(stage) {
  const [count, gap] = votesText(stage);
  return `${esc(count)}${gap ? ` \u00b7 <b class="do">${esc(gap)}</b>` : ""}`;
}
function resultHtml(stage) {
  const g = S.game;
  if (stage === "runoff") return esc(L(g.computeBurned()[1]));
  const [accused, notes] = g.computeAccused();
  return [`${esc(tr("live_accused"))}: <b>${esc(accused.map((x) => g.player(x).name).join(", ") || tr("live_none"))}</b>`, ...notes.map((n) => esc(L(n)))].join("<br>");
}
export function storeVotes(pid, n) { S.game.setVotes(stageNow(), pid, Math.max(0, Math.min(99, Math.trunc(n) || 0))); }

/** Who voted for this player: the Moderator ticks the names. One vote each, but for the roles that may cast more. */
export function toggleVoter(pid, voter) {
  const g = S.game, stage = stageNow(), now = g.s.voters[stage]?.[voter] || [];
  const to = now.includes(pid) ? now.filter((x) => x !== pid) : g.votesForMany(g.player(voter)) ? [...now, pid] : [pid];
  g.setVoter(stage, voter, to);
  votedByHand(voter, to);
}
const namedHtml = (stage, pid) => esc(S.game.votersFor(stage, pid).map((x) => S.game.player(x)?.name).filter(Boolean).join(", "));
function voterPicker(stage, p) {
  const g = S.game, named = g.s.voters[stage] || {}, able = g.voters(stage).filter((v) => v !== p || stage === "runoff" || g.has(v, "spia"));
  const all = [...able, ...Object.keys(named).map((x) => g.player(x)).filter((v) => v && named[v.pid].includes(p.pid) && !able.includes(v))];
  return `<div class="voters">${all.map((v) => { const to = named[v.pid] || [], on = to.includes(p.pid), other = !on && to.length ? ` \u2192 ${to.map((x) => g.player(x)?.name).join(", ")}` : ""; return `<button class="small" id="vo-${esc(v.pid)}" data-a="voter" data-id="${esc(p.pid)}" data-v="${esc(v.pid)}" aria-pressed="${on}">${on ? "\u2713 " : ""}${esc(v.name)}<span class="soft">${esc(other)}</span></button>`; }).join("")}</div>`;
}

/** Update every total while a number is being typed, leaving the field alone. */
export function refreshVotes() {
  const stage = stageNow();
  for (const [pid, [total, why]] of Object.entries(S.game.tally(stage))) {
    if (!$("tot-" + pid)) continue;
    $("tot-" + pid).textContent = total;
    $("why-" + pid).textContent = why.map(L).join(", ");
    $("why-" + pid).hidden = !why.length;
    $("names-" + pid).innerHTML = namedHtml(stage, pid);
    $("names-" + pid).hidden = !$("names-" + pid).innerHTML;
    $("less-" + pid).disabled = !S.game.s.votes[stage]?.[pid];
  }
  if ($("vcount")) $("vcount").innerHTML = countHtml(stage);
  $("vresult").innerHTML = resultHtml(stage);
  autosave();
}

export async function directBurn() {
  const g = S.game, s = g.s, first = g.alive().filter((p) => s.accused.includes(p.pid)), rest = g.alive().filter((p) => !first.includes(p));
  const pid = await askOne(tr("live_burn_direct"), [...[...first, ...rest].map((p) => [p.pid, p.name]), ["nobody", tr("live_nobody")]]);
  if (pid === "no") return;
  let text = tr("live_burn_nobody_q");
  if (pid !== "nobody") {
    const amulet = s.talismans.amuleto;
    text = tr("live_burn_direct_q", { name: g.player(pid).name });
    if (s.no_burn === s.number) text += `\n\n${tr("live_burn_jester")}`;
    if (amulet?.holder === pid && !amulet.gone) text += `\n\n${tr("live_burn_amulet")}`;
  }
  if (await ask(text)) { g.burn(pid === "nobody" ? null : pid, true); touched(); }
}

function logTab() {
  let last = "";
  return `<div class="log">${S.game.s.log.map(([when, msg]) => {
    const head = when === last ? "" : `<h4>${esc(tr(when[0] === "N" ? "live_night" : "live_day"))} ${esc(String(when).slice(1))}</h4>`;
    last = when;
    return `${head}<p>${esc(L(msg))}</p>`;
  }).join("")}</div><form class="row" data-f="log"><input id="lognote" class="grow" style="width:auto" placeholder="${esc(tr("live_log_hint"))}" aria-label="${esc(tr("live_log_hint"))}" autocomplete="off" enterkeyhint="send"><button>${esc(tr("w_ok"))}</button></form>`;
}
