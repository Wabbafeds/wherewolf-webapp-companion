import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { ACTIONS, ALIVE, CRIMINAL_POWERS, DAY, Game, KILLED, MYSTIC_CALLS, newPlayer, newState, OUT, PEACE, readState } from "../js/rules.js";

const read = (name) => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url)));
const ROLES = read("roles"), FACTIONS = read("factions");
const { equal, deepEqual, ok } = assert;

/** A game with one player per role, seated in this order. Each player's id and name is their role. */
function make(roles, { extra = [], night = 2, day = false } = {}) {
  roles = roles.split(" ");
  const s = newState([...roles, ...extra], [...roles, ...extra]);
  s.players = roles.map((r) => newPlayer(r, r, r));
  s.number = night;
  if (day) s.phase = DAY;
  return new Game(s, ROLES, FACTIONS);
}
function act(g, step, ...pids) {
  const out = g.resolve(step, pids);
  g.apply(out, ["test", "test"]);
  return out;
}
const answer = (g, step, pid) => g.resolve(step, [pid]).answer;
const status = (g, ...pids) => pids.map((x) => g.player(x).status);
const alert = (g, tag) => g.alerts().find((a) => a.tag.startsWith(tag));
const pidsOf = (players) => players.map((p) => p.pid);
const sameSet = (a, b) => deepEqual([...a].sort(), [...b].sort());
const out = (g, ...pids) => pids.forEach((x) => g.eliminate(g.player(x), "burned"));
const mark = (g, pid, name, value = true) => { g.player(pid).marks[name] = value; };
/** Who wins, or null while the game goes on. */
const winners = (g) => g.gameOver()?.[1].map((line) => line[1]) ?? null;

describe("infection", () => {
  test("it skips the seats of the eliminated", () => {
    const g = make("appestato oste bardo capo_branco veggente");
    out(g, "oste");
    sameSet(pidsOf(g.spreadInfection()), ["bardo", "veggente"]);
  });
  test("the Undead and the Healer are immune", () => {
    deepEqual(make("appestato nosferatu oste guaritore").spreadInfection(), []);
    deepEqual(pidsOf(make("appestato vampiro oste bardo").spreadInfection()), ["bardo"]);
  });
  test("becoming Undead cures it", () => {
    const g = make("appestato oste vampiro bardo monaco");
    g.infect(g.player("oste"));
    act(g, "vampiro_ogni", "oste");
    ok(!g.isInfected(g.player("oste")));
  });
  test("an Infected Werewolf only loses the first attack of the next night", () => {
    const g = make("capo_branco appestato oste bardo monaco");
    g.infect(g.player("capo_branco"));
    equal(g.attackStatus(), null);
    g.s.number = 3;
    ok(g.attackStatus());
    g.s.attacks_done = 1;
    equal(g.attackStatus(), null);
  });
  test("the plague spares the Undead", () => {
    const g = make("appestato oste nosferatu capo_branco", { day: true });
    g.infect(g.player("oste"));
    alert(g, "plague").action();
    deepEqual(pidsOf(g.alive()), ["nosferatu"]);
  });
  test("pointing to the Plague Bearer infects", () => {
    const g = make("appestato oste veggente bardo capo_branco");
    act(g, "veggente_ogni", "appestato");
    ok(g.isInfected(g.player("veggente")));
  });
});

describe("answers", () => {
  test("auras", () => {
    const g = make("veggente capo_branco oste contadino_mostro bocca_di_rosa", { night: 1 });
    deepEqual(["capo_branco", "oste", "contadino_mostro", "bocca_di_rosa"].map((x) => answer(g, "veggente", x)), [true, false, true, true]);
  });
  test("thumbs up means yes to the question on the card, and never comes to the Cursed", () => {
    const g = make("sensitiva mago strega megera negromante oste capo_branco contadino_mostro");
    mark(g, "oste", "cursed_negromante");
    deepEqual([answer(g, "sensitiva_ogni", "capo_branco"), answer(g, "sensitiva_ogni", "oste"), answer(g, "mago_ogni", "strega"),
      answer(g, "strega", "oste"), answer(g, "strega", "capo_branco")], [true, false, true, true, false]);
    for (const pid of ["sensitiva", "mago", "strega"]) mark(g, pid, "cursed_megera", 1);
    deepEqual([answer(g, "sensitiva_ogni", "capo_branco"), answer(g, "mago_ogni", "strega"), act(g, "strega", "oste").answer], [false, false, false]);
    ok(!("protected" in g.player("oste").marks));
  });
  test("the Hag twists answers from the next night, until she is out", () => {
    const g = make("veggente megera capo_branco oste");
    ok(act(g, "veggente_ogni", "megera").answer);
    ok(g.isCursed(g.player("veggente")));
    g.s.number = 3;
    equal(act(g, "veggente_ogni", "capo_branco").answer, false);
    equal(g.s.seer_result.at(-1), "white");
    out(g, "megera");
    ok(!g.isCursed(g.player("veggente")));
    ok(answer(g, "veggente_ogni", "capo_branco"));
  });
  test("so does the Necromancer", () => {
    const g = make("veggente negromante oste capo_branco");
    mark(g, "veggente", "cursed_negromante");
    equal(answer(g, "veggente_ogni", "capo_branco"), false);
    out(g, "negromante");
    ok(answer(g, "veggente_ogni", "capo_branco"));
  });
  test("both curses count for the Necromancer, even if the Hag dies together with those she cursed", () => {
    const g = make("megera strega veggente medium negromante oste capo_branco guardia", { night: 1 });
    mark(g, "veggente", "cursed_negromante");
    mark(g, "strega", "cursed_megera", 1);
    ok(answer(g, "veggente", "capo_branco"));            // the same night, still the truth
    g.s.number = 2;
    for (const pid of ["megera", "strega", "veggente"]) g.kill(g.player(pid), "wolves");
    g.endNight();
    ok(g.player("strega").died_cursed && g.player("veggente").died_cursed);
    ok(alert(g, "necro@"));
  });
  test("the Fair Folk stop Mystics, but not the Medium", () => {
    const g = make("mago medium goblin sidhe capo_branco");
    equal(answer(g, "mago_ogni", "goblin"), null);
    out(g, "goblin");
    ok(answer(g, "medium", "goblin"));
  });
  test("the Medium does not see curses", () => {
    const g = make("medium negromante oste bardo");
    mark(g, "oste", "cursed_negromante");
    ok(g.isDark(g.player("oste")));
    deepEqual(g.darkReasons(g.player("oste")), ["mark_cursed"]);
    out(g, "oste");
    equal(answer(g, "medium", "oste"), false);
    deepEqual(g.darkReasons(g.player("oste")), []);
    ok(g.player("oste").died_cursed);
  });
  test("the Monster kills Mystics, but not on the first night", () => {
    const g = make("veggente contadino_mostro capo_branco oste", { night: 1 });
    act(g, "veggente", "contadino_mostro");
    deepEqual(status(g, "veggente"), [ALIVE]);
    g.s.number = 2;
    act(g, "veggente_ogni", "contadino_mostro");
    deepEqual(status(g, "veggente"), [KILLED]);
  });
  test("the tavern hears of both the Seer and the Clairvoyant", () => {
    const g = make("veggente sensitiva bardo oste capo_branco");
    act(g, "veggente_ogni", "bardo");
    act(g, "sensitiva_ogni", "capo_branco");
    g.endNight();
    const said = g.announcements().map((m) => m[0]);
    ok(said.includes("A White Aura was discovered last night."));
    ok(said.includes("A Faction other than Village was discovered last night."));
    g.endDay();
    deepEqual(g.s.seer_result, []);
  });
  test("calls left without an action", () => {
    const g = make("veggente medium guaritore capo_branco oste guardia");
    const missing = () => g.missingActions(["veggente_ogni", "medium", "mago_ogni", "lupi_mannari", "guaritore_ogni"]);
    deepEqual(missing(), ["veggente_ogni", "lupi_mannari"]);              // no one is dead yet
    act(g, "lupi_mannari", "oste");
    g.pointToNobody("veggente_ogni", ["Seer", "Veggente"]);
    deepEqual(missing(), ["guaritore_ogni"]);
    g.s.used.push("guaritore");
    deepEqual(missing(), []);
    g.s.double_attack = g.s.number;
    deepEqual(missing(), ["lupi_mannari"]);
    g.pointToNobody("lupi_mannari", ["Werewolves", "Lupi"]);
    deepEqual(missing(), []);
  });
});

describe("what players know", () => {
  const known = (g, pid) => g.knownBy(g.player(pid)).map((x) => x[1][1]);
  test("answers as they were given, twisted ones too, without a hint", () => {
    const g = make("veggente megera capo_branco oste strega");
    act(g, "veggente_ogni", "capo_branco");
    act(g, "veggente_ogni", "megera");
    g.s.number = 3;
    act(g, "veggente_ogni", "capo_branco");
    deepEqual(known(g, "veggente"), ["capo_branco: pollice su, Aura Oscura.", "megera: pollice su, Aura Oscura.", "capo_branco: pollice giù, niente Aura Oscura."]);
    ok(!g.s.known.some(([, , m]) => /Maledetto anche|alterata/.test(m[1])));
    g.undo();
    equal(known(g, "veggente").length, 2);
  });
  test("the first night: who sees whom, and only what is shown", () => {
    const g = make("guardia altra_guardia guardia_corrotta assassino capo_branco lupo traditore inquisitore boia templare monaco becchino mago oste megera", { extra: ["negromante"], night: 1 });
    g.endNight(["veggente"]);
    deepEqual(known(g, "guardia"), ["Le altre Guardie: altra_guardia, guardia_corrotta.", "Criminali in gioco: 2."]);
    deepEqual(known(g, "assassino"), ["Gli altri Criminali: guardia_corrotta."]);
    ok(known(g, "guardia_corrotta").includes("Le altre Guardie: guardia, altra_guardia."));
    deepEqual(known(g, "lupo").slice(0, 2), ["Gli altri Lupi del Branco: capo_branco.", "Il Traditore: traditore."].map((x) => x.replace("Il Traditore", ROLES.traditore.name[1])));
    ok(known(g, "lupo")[2].endsWith("megera."));
    ok(known(g, "inquisitore")[0].endsWith("boia, templare.") && known(g, "inquisitore")[1] === "Mistici in gioco: 3.");
    ok(known(g, "monaco")[0].includes(ROLES.veggente.name[1]));
    deepEqual(known(g, "becchino"), [`${ROLES.negromante.name[1]}: in gioco.`]);
    for (const pid of ["traditore", "boia", "templare", "oste", "megera"]) deepEqual(known(g, pid), []);
  });
  test("those who are cursed or infected are never told", () => {
    const g = make("negromante appestato oste bardo mago megera guaritore capo_branco", { night: 1 });
    act(g, "negromante", "oste", "bardo");
    act(g, "mago_prima", "megera");
    g.endNight();
    for (const pid of ["oste", "bardo", "megera"]) deepEqual(known(g, pid), []);
    equal(known(g, "mago").length, 1);
    ok(known(g, "guaritore").some((x) => x.startsWith("Contagiati in gioco: ")));
  });
  test("Gravedigger and Necromancer, and a second answer beside the first", () => {
    const g = make("negromante becchino oste bardo veggente capo_branco", { night: 1 });
    g.apply(g.resolve("negromante", ["oste", "veggente"], true), ["", ""]);
    ok(known(g, "becchino")[0].startsWith("Il Negromante è negromante") && known(g, "negromante").some((x) => x.startsWith("Il Becchino è becchino")));
    g.s.number = 2;
    act(g, "veggente_ogni", "capo_branco");
    out(g, "negromante");
    g.s.number = 3;
    act(g, "veggente_ogni", "capo_branco");
    deepEqual(known(g, "veggente"), ["capo_branco: pollice giù, niente Aura Oscura.", "capo_branco: pollice su, Aura Oscura."]);
  });
  test("at night, both sides of a meeting", () => {
    const g = make("vampiro ghoul oste mago capo_branco lupo contadino_discendente_lupi traditore");
    act(g, "vampiro_ogni", "oste");
    ok(known(g, "vampiro")[0].includes("Progenie") && known(g, "ghoul")[0].includes("Progenie") && known(g, "oste")[0].startsWith("vampiro è"));
    act(g, "lupi_mannari", "contadino_discendente_lupi");
    ok(known(g, "lupo").includes("contadino_discendente_lupi ora è un Lupo Mannaro.") && known(g, "contadino_discendente_lupi")[0] === "I Lupi Mannari: capo_branco, lupo.");
    act(g, "lupi_mannari", "traditore");
    equal(known(g, "traditore")[0], "I Lupi Mannari: capo_branco, contadino_discendente_lupi, lupo.".replace("contadino_discendente_lupi, lupo", "lupo, contadino_discendente_lupi"));
  });
});

describe("attacks", () => {
  test("the Witch protects", () => {
    const g = make("strega oste capo_branco bardo");
    act(g, "strega", "oste");
    act(g, "lupi_mannari", "oste");
    deepEqual(status(g, "oste"), [ALIVE]);
  });
  test("the Guardian Angel dies for the Beloved", () => {
    const g = make("angelo_custode oste capo_branco bardo", { night: 1 });
    act(g, "angelo_custode", "oste");
    g.s.number = 2;
    act(g, "lupi_mannari", "oste");
    deepEqual(status(g, "oste", "angelo_custode"), [ALIVE, KILLED]);
  });
  test("Romeo is Protected, and the Lovers die together", () => {
    const g = make("giulietta oste capo_branco bardo", { night: 1 });
    act(g, "giulietta", "oste");
    g.s.number = 2;
    act(g, "lupi_mannari", "oste");
    deepEqual(status(g, "oste"), [ALIVE]);
    act(g, "lupi_mannari", "giulietta");
    deepEqual(status(g, "giulietta", "oste"), [KILLED, KILLED]);
  });
  test("hierarchy of the Werewolves", () => {
    const g = make("giovane_lupo lupo_del_branco lupo lupo_reietto capo_branco lupo_solitario oste");
    deepEqual(pidsOf(g.pack()), ["capo_branco", "lupo_reietto", "lupo", "lupo_del_branco", "giovane_lupo"]);
    out(g, "capo_branco", "lupo_reietto", "lupo", "lupo_del_branco");
    equal(g.attacker(), null);                           // the Young Wolf never attacks
    out(g, "giovane_lupo");
    equal(g.attacker().pid, "lupo_solitario");
  });
  test("Wolf-Kin, Grandmother and Hero", () => {
    const g = make("capo_branco contadino_discendente_lupi nonna contadino_eroe oste");
    act(g, "lupi_mannari", "contadino_discendente_lupi");
    equal(g.baseFaction(g.player("contadino_discendente_lupi")), "lupi_mannari");
    act(g, "lupi_mannari", "nonna");
    deepEqual([...status(g, "capo_branco"), g.player("nonna").role], [OUT, "capo_branco"]);
    act(g, "lupi_mannari", "contadino_eroe");
    deepEqual(status(g, "contadino_eroe", "nonna"), [KILLED, KILLED]);
  });
  test("the Thief is Protected once", () => {
    const g = make("capo_branco ladra oste bardo");
    act(g, "lupi_mannari", "ladra");
    deepEqual(status(g, "ladra"), [ALIVE]);
    act(g, "lupi_mannari", "ladra");
    deepEqual(status(g, "ladra"), [KILLED]);
  });
  test("Vampire", () => {
    const g = make("vampiro ghoul capo_branco oste mago nosferatu becchino");
    act(g, "vampiro_ogni", "mago");
    ok(!g.undead(g.player("mago")));
    act(g, "vampiro_ogni", "nosferatu");
    equal(g.baseFaction(g.player("nosferatu")), "nosferatu");
    for (const pid of ["oste", "becchino"]) {
      act(g, "vampiro_ogni", pid);
      equal(g.faction(g.player(pid)), "vampiro");
      ok(g.isShadow(g.player(pid)));
    }
    act(g, "vampiro_ogni", "capo_branco");
    deepEqual(status(g, "vampiro", "ghoul"), [ALIVE, KILLED]);
  });
  test("Nosferatu", () => {
    const g = make("nosferatu capo_branco oste cacciatore_di_vampiri mago");
    for (const pid of ["oste", "mago", "cacciatore_di_vampiri"]) g.kill(g.player(pid), "wolves");
    act(g, "nosferatu_ogni", "oste");
    act(g, "nosferatu_ogni", "mago");
    deepEqual(status(g, "oste", "mago"), [ALIVE, ALIVE]);
    deepEqual(["oste", "mago"].map((x) => g.faction(g.player(x))), ["nosferatu", "villaggio"]);
    act(g, "nosferatu_ogni", "cacciatore_di_vampiri");
    deepEqual(status(g, "cacciatore_di_vampiri", "nosferatu"), [KILLED, KILLED]);
  });
  test("the Possessed moves on, but not into the Hermit or the Priest", () => {
    const g = make("posseduto prete eremita oste capo_branco"), call = "posseduto_peccatore_ogni";
    g.kill(g.player("posseduto"), "wolves");
    equal(g.resolve(call, ["eremita"]).effect, null);
    act(g, call, "oste");
    deepEqual([g.player("oste").role, ...status(g, "posseduto")], ["posseduto", OUT]);
    g.kill(g.player("oste"), "wolves");
    act(g, call, "prete");
    deepEqual([...status(g, "oste"), g.player("prete").role], [OUT, "prete"]);
  });
  test("the Healer saves once", () => {
    const g = make("guaritore oste bardo capo_branco");
    for (const pid of ["oste", "bardo"]) {
      g.kill(g.player(pid), "wolves");
      act(g, "guaritore_ogni", pid);
    }
    deepEqual(status(g, "oste", "bardo"), [ALIVE, KILLED]);
  });
  test("the Madman wins and cancels the next attack", () => {
    const g = make("pazzo capo_branco oste bardo");
    act(g, "lupi_mannari", "pazzo");
    g.endNight();
    deepEqual(g.s.winners, [["madman", "pazzo"]]);
    g.endDay();
    act(g, "lupi_mannari", "oste");
    deepEqual(status(g, "oste"), [ALIVE]);
  });
  test("Criminals", () => {
    const g = make("assassino capo_gilda mago guardia oste eremita capo_branco", { extra: ["medium"] });
    g.apply(g.criminalPower("assassino", "mago_ogni"), ["", ""]);
    deepEqual(status(g, "mago"), [KILLED]);
    g.s.players.push(newPlayer("medium", "medium", "medium"));
    out(g, "medium");
    g.apply(g.criminalPower("capo_gilda", "medium", "guardia"), ["", ""]);
    deepEqual(status(g, "capo_gilda"), [KILLED]);
  });
  test("the Amulet saves once", () => {
    const g = make("capo_branco oste bardo monaco", { extra: ["amuleto"], night: 1 });
    act(g, "amuleto_prima", "oste");
    g.s.number = 2;
    act(g, "lupi_mannari", "oste");
    deepEqual(status(g, "oste"), [ALIVE]);
    act(g, "lupi_mannari", "oste");
    deepEqual(status(g, "oste"), [KILLED]);
  });
});

describe("votes", () => {
  test("Accused and ties", () => {
    const g = make("oste bardo monaco capo_branco", { day: true });
    for (const [votes, want] of [[{ oste: 2, bardo: 1 }, ["oste", "bardo"]], [{ oste: 2, bardo: 1, monaco: 1 }, ["oste", "bardo", "monaco"]],
      [{ oste: 2, bardo: 2, monaco: 1 }, ["oste", "bardo"]], [{ oste: 4 }, ["oste"]]]) {
      g.s.votes.accuse = votes;
      sameSet(g.computeAccused()[0], want);
    }
  });
  test("the Guardian Angel is Accused instead of the Beloved", () => {
    const g = make("angelo_custode oste bardo capo_branco", { day: true });
    mark(g, "oste", "beloved");
    g.s.votes.accuse = { oste: 3, bardo: 1 };
    sameSet(g.computeAccused()[0], ["angelo_custode", "bardo"]);
  });
  test("extra votes, discounts and halving", () => {
    const g = make("bocca_di_rosa mercante borgomastro contadino_mostro capo_branco", { day: true });
    g.s.votes.accuse = { bocca_di_rosa: 3, mercante: 3, contadino_mostro: 1 };
    const t = g.tally("accuse");
    deepEqual([t.bocca_di_rosa[0], t.mercante[0], t.contadino_mostro[0]], [2, 1, 2]);
  });
  test("Pettifogger and Inquisitor", () => {
    const g = make("azzeccagarbugli mercante oste inquisitore mago capo_branco", { day: true });
    g.s.votes.accuse = { mercante: 4, oste: 1 };
    g.s.pointers.accuse = { azzeccagarbugli: ["mercante"], inquisitore: ["mago"] };
    sameSet(g.computeAccused()[0], ["oste", "mago"]);
  });
  test("Runoff, with Executioner and Orator", () => {
    const g = make("oratore boia oste mago capo_branco mercante", { day: true }), burned = () => g.computeBurned()[0];
    g.s.accused = ["oste", "mago"];
    g.s.votes.runoff = { oste: 3, mago: 1 };
    equal(burned(), "oste");
    g.s.pointers.runoff = { boia: ["mago"] };
    equal(burned(), "mago");
    g.s.pointers.runoff.oratore = ["mago"];
    equal(burned(), null);
    g.s.votes.runoff = { oste: 2, mago: 2 };
    g.s.pointers.runoff = { oratore: ["mago"] };
    equal(burned(), "oste");                             // a tie, but one of them is protected
    g.s.pointers.runoff = {};
    equal(burned(), null);
    g.s.accused = ["mercante", "oste"];
    g.s.votes.runoff = { mercante: 5 };
    equal(burned(), null);                               // the City is safe while the Orator lives
  });
  test("Jester and Young Wolf", () => {
    const g = make("giullare giovane_lupo capo_branco oste bardo", { day: true });
    g.burn("giullare");
    g.endDay(); g.endNight();
    g.s.accused = ["oste", "bardo"];
    g.s.votes.runoff = { oste: 3 };
    equal(g.computeBurned()[0], null);
    g.endDay(); g.endNight();
    g.burn("giovane_lupo");
    g.endDay();
    equal(g.attacksAllowed(), 2);
  });
  test("a lover left behind dies the next night", () => {
    const g = make("giulietta oste capo_branco bardo", { day: true });
    g.s.lovers = ["giulietta", "oste"];
    g.burn("oste");
    deepEqual(status(g, "giulietta"), [ALIVE]);
    g.endDay();
    deepEqual(status(g, "giulietta"), [KILLED]);
  });
  test("how many votes to expect", () => {
    const g = make("oste guardia boia oratore capo_branco eremita", { day: true });
    deepEqual(g.expectedVotes("accuse"), [6, false]);
    g.s.votes.accuse = { oste: 3, oratore: 2 };
    equal(g.votesGap("accuse"), 1);
    g.setAccused(["oste", "oratore"]);
    deepEqual(g.expectedVotes("runoff"), [5, false]);    // the Orator is of the City: still votes
    g.s.pointers.runoff = { boia: ["oste"] };
    deepEqual(g.expectedVotes("runoff"), [4, false]);
    g.s.votes.runoff = { oste: 5 };
    equal(g.votesGap("runoff"), -1);
    g.s.accused = ["oste"];
    equal(g.votesGap("runoff"), 0);
  });
  test("who may point, and how", () => {
    const g = make("oratore boia borgomastro inquisitore azzeccagarbugli oste capo_branco", { extra: ["fantasma"], day: true });
    const power = (stage, pid) => g.pointingPower(stage, g.player(pid));
    deepEqual(["inquisitore", "azzeccagarbugli", "oratore", "oste"].map((x) => power("accuse", x)?.rid), ["inquisitore", "azzeccagarbugli", undefined, undefined]);
    out(g, "oste");
    g.player("oste").spirit = "fantasma";
    equal(power("accuse", "oste").rid, "fantasma");
    g.s.accused = ["boia", "capo_branco"];
    equal(power("runoff", "boia"), null);                // Accused: cannot
    ok(power("runoff", "oratore").many && power("runoff", "borgomastro").votes);
  });
  test("who votes for whom", () => {
    const g = make("oste bardo guardia capo_branco", { day: true }), n = (pid) => g.s.votes.accuse[pid] || 0;
    g.setVotes("accuse", "oste", 2);
    g.setVoter("accuse", "bardo", ["oste"]);
    g.setVoter("accuse", "guardia", ["oste"]);
    equal(n("oste"), 2);                                 // names given to votes already written
    g.setVoter("accuse", "capo_branco", ["oste"]);
    equal(n("oste"), 3);
    g.setVoter("accuse", "guardia", ["bardo"]);          // changes target
    deepEqual([n("oste"), n("bardo")], [2, 1]);
    g.setVotes("accuse", "oste", 1);                     // one name too many
    deepEqual(g.votersFor("accuse", "oste"), ["bardo"]);
    g.setVoter("accuse", "capo_branco", ["oste"], true); // from a phone: one more
    equal(n("oste"), 2);
    g.setAccused(["oste", "bardo"]);
    ok(g.s.log.some((x) => x[1][1].startsWith("Chi ha votato chi: ")));
  });
  test("the public diary holds only what was said aloud", () => {
    const g = make("oste contadino_mostro guardia capo_branco bardo", { day: true });
    g.publish([["News.", "Notizie."]], "news");
    g.setAccused(["contadino_mostro", "oste"]);
    g.setAccused(["contadino_mostro", "bardo"], true);
    g.publish([["Newer.", "Aggiornate."]], "news");
    g.setVoter("runoff", "guardia", ["contadino_mostro"]);
    g.burn("contadino_mostro");
    deepEqual(g.s.public.map((x) => x[2][1]), ["Aggiornate.", "Accusati: contadino_mostro, bardo.", "contadino_mostro viene messo al rogo."]);
    ok(g.knownBy(g.player("contadino_mostro")).some((x) => x[1][1] === "Ti hanno votato: guardia."));
  });
  test("they are written in the log", () => {
    const g = make("oste contadino_mostro guardia capo_branco", { day: true });
    g.s.votes.accuse = { oste: 2, contadino_mostro: 2 };
    g.setAccused(["contadino_mostro", "oste"]);
    g.s.votes.runoff = { oste: 2 };
    g.burn("oste");
    const log = g.s.log.map((x) => x[1][1]).join("\n");
    ok(log.includes("Accuse, voti: contadino_mostro 3 (voti: 2; +1 Maledetto), oste 2."));
    ok(log.includes("Ballottaggio, voti: oste 2, contadino_mostro 1"));
  });
  test("decisions of the Moderator, closing the game and undo", () => {
    const g = make("oste guardia capo_branco", { day: true });
    g.burn(null, true);
    equal(g.alive().length, 3);
    ok(g.s.burned_today);
    g.undo();
    g.burn("capo_branco", true);
    deepEqual(status(g, "capo_branco"), [OUT]);
    g.endGame();
    deepEqual(g.alerts().map((a) => a.tag), ["ended"]);
    g.undo();
    ok(!g.s.ended && g.gameOver());
  });
});

test("nobody points to themselves, but for the wolves", () => {
  const g = make("veggente sensitiva mago strega giulietta angelo_custode negromante vampiro capo_branco oste", { extra: ["amuleto"] });
  const has = (step, pid) => g.targets(step).some((p) => p.pid === pid);
  for (const [step, pid] of [["veggente_ogni", "veggente"], ["sensitiva_ogni", "sensitiva"], ["mago_ogni", "mago"], ["strega", "strega"], ["giulietta", "giulietta"], ["angelo_custode", "angelo_custode"], ["negromante", "negromante"], ["vampiro_ogni", "vampiro"]]) {
    ok(!has(step, pid) && has(step, "oste"), step);
  }
  ok(has("lupi_mannari", "capo_branco") && has("amuleto_prima", "oste"));
  act(g, "amuleto_prima", "oste");
  ok(!has("amuleto_ogni", "oste") && has("amuleto_ogni", "mago"));
  const h = make("guaritore oste capo_branco");
  for (const pid of ["guaritore", "oste"]) h.kill(h.player(pid), "wolves");
  deepEqual(pidsOf(h.targets("guaritore_ogni")), ["oste"]);
});

describe("Spirits", () => {
  const start = (roles, extra = ["fantasma", "presenza"]) => make(roles, { extra, day: true });
  test("three cards; a drawn Spirit is replaced at night, a Rest in Peace stays", () => {
    const g = start("oste bardo guardia monaco capo_branco");
    deepEqual(g.deck(), ["fantasma", "presenza", PEACE]);
    out(g, "oste", "bardo", "guardia");
    ok(alert(g, "draw@") && g.mustDraw(g.player("oste")));
    equal(g.drawSpirit(g.player("oste"), 0.9), PEACE);
    ok(g.isGone(g.player("oste")));
    equal(g.drawSpirit(g.player("bardo"), 0), "fantasma");
    deepEqual(g.deck(), ["presenza", PEACE]);
    equal(g.drawSpirit(g.player("guardia"), 0), "presenza");
    ok(!alert(g, "draw@") && !g.isGone(g.player("bardo")));
    g.endDay();
    deepEqual(g.deck(), [PEACE, PEACE, PEACE]);
    ok(alert(g, "refill@"));
  });
  test("those who have already won or lost, and the Possessed, get a Rest in Peace; the card stays", () => {
    const g = start("pazzo giullare viaggiatore posseduto oste capo_branco");
    for (const pid of ["pazzo", "giullare", "viaggiatore", "posseduto"]) {
      out(g, pid);
      equal(g.drawSpirit(g.player(pid), 0), "fantasma");
      ok(g.isGone(g.player(pid)) && !g.player(pid).spirit);
    }
    deepEqual(g.deck(), ["fantasma", "presenza", PEACE]);
  });
  test("discarded because of the Medium: back in the deck, but it still wins as the card said", () => {
    const g = start("medium oste guardia capo_branco");
    out(g, "oste");
    g.drawSpirit(g.player("oste"), 0);
    g.endDay();
    act(g, "medium", "oste");
    equal(g.player("oste").spirit, "fantasma");
    g.s.number++;
    act(g, "medium", "oste");
    ok(g.isGone(g.player("oste")) && g.deck().includes("fantasma") && g.deck().length === 3);
    g.s.phase = DAY;
    out(g, "medium", "guardia");
    ok(winners(g).includes("oste (Fantasma)"));          // burned: with the Shadow
  });
  test("the old role no longer wins", () => {
    const g = start("traditore oste guardia capo_branco");
    g.kill(g.player("traditore"), "wolves");
    g.eliminate(g.player("traditore"), "wolves");
    g.drawSpirit(g.player("traditore"), 0);
    out(g, "oste", "guardia");
    const lines = winners(g);
    ok(lines.includes("Lupi Mannari") && !lines.some((x) => x.includes("(Traditore)")) && lines.some((x) => x.startsWith("traditore (Fantasma) perde")));
  });
  test("the Lovers stay so: the Angel's Spirit wins with the Beloved", () => {
    for (const lives of [true, false]) {
      const g = start("angelo_custode oste guardia capo_branco");
      mark(g, "oste", "beloved");
      out(g, "angelo_custode");
      g.drawSpirit(g.player("angelo_custode"), 0);
      out(g, "capo_branco");
      if (!lives) out(g, "oste");
      equal(winners(g).some((x) => x.startsWith("angelo_custode (Fantasma), degli Amanti")), lives);
    }
  });
  test("without Spirits, or put back in play", () => {
    let g = make("oste guardia capo_branco", { day: true });
    out(g, "oste");
    ok(g.isGone(g.player("oste")) && !alert(g, "draw@"));
    g = start("oste guardia capo_branco");
    out(g, "oste");
    g.drawSpirit(g.player("oste"), 0);
    g.restore(g.player("oste"));
    ok(!g.player("oste").spirit && g.deck().includes("fantasma"));
  });
});

describe("end of the game", () => {
  test("Village", () => {
    const g = make("capo_branco oste bardo");
    equal(winners(g), null);
    out(g, "capo_branco");
    ok(winners(g).includes("Villaggio"));
  });
  test("Criminals win if there are no Guards", () => {
    const g = make("ladra guardia oste mercante");
    ok(winners(g).includes("Villaggio"));
    out(g, "guardia");
    ok(winners(g).includes("Criminali") && winners(g).includes("Città"));
  });
  test("it goes on with a Cursed player, or with two Factions of the Shadow", () => {
    let g = make("contadino_mostro oste");
    equal(winners(g), null);
    out(g, "contadino_mostro");
    ok(winners(g));
    g = make("capo_branco vampiro");
    equal(winners(g), null);
    out(g, "vampiro");
    ok(winners(g).includes("Lupi Mannari"));
  });
  test("players without a Faction do not keep it going", () => {
    const lines = winners(make("capo_branco traditore giullare"));
    ok(lines.includes("Lupi Mannari") && lines.some((x) => x.includes("Traditore")));
  });
  test("the Lovers, with Romeo in the Shadow", () => {
    const g = make("capo_branco giulietta oste");
    g.s.lovers = ["giulietta", "capo_branco"];
    equal(winners(g), null);
    out(g, "oste");
    ok(winners(g).some((x) => x.includes("Amanti")));
  });
  test("Necromancer", () => {
    const g = make("negromante oste bardo monaco strega capo_branco", { night: 1 });
    equal(g.resolve("negromante", ["oste", "oste"]).effect, null);
    act(g, "negromante", "oste", "bardo");
    g.endNight(); g.burn("oste"); g.endDay();
    act(g, "lupi_mannari", "bardo");
    g.endNight();
    alert(g, "necro").action();
    g.endDay(); g.endNight();
    alert(g, "massacre").action();
    deepEqual(pidsOf(g.alive()), ["negromante"]);
  });
  test("Templar", () => {
    const g = make("templare inquisitore mago oste capo_branco bardo", { day: true });
    g.burn("inquisitore"); g.endDay(); g.endNight();
    alert(g, "templar").action();
    equal(g.s.templar_deadline, 4);
  });
  test("those who win on their own are listed whoever wins", () => {
    for (const last of ["oste", "capo_branco"]) {
      const g = make("pazzo giullare viaggiatore oste capo_branco guardia");
      g.kill(g.player("pazzo"), "wolves");
      g.s.traveler_leaves = g.s.number;
      g.endNight(); g.burn("giullare");
      equal(winners(g), null);
      out(g, ...pidsOf(g.alive()).filter((x) => x !== last));
      for (const who of ["pazzo (Pazzo)", "giullare (Giullare)", "viaggiatore (Viaggiatore)"]) equal(winners(g).filter((x) => x === who).length, 1);
    }
  });
  test("a Protected Madman does not win", () => {
    const g = make("pazzo oste capo_branco");
    mark(g, "pazzo", "protected", 2);
    act(g, "lupi_mannari", "pazzo");
    g.endNight(); g.burn("capo_branco", true);
    ok(!winners(g).some((x) => x.includes("Pazzo")));
  });
  test("Sinner", () => {
    for (const [gone, wins] of [[["posseduto"], true], [["peccatore", "posseduto"], false], [["peccatore", "oste"], true]]) {
      const g = make("peccatore posseduto oste");
      out(g, ...gone);
      equal(winners(g).includes("peccatore (Peccatore)"), wins);
    }
  });
  test("Spirits", () => {
    for (const [spirit, cause, role, shadow] of [["spettro", "wolves", "oste", true], ["fantasma", "burned", "oste", true], ["fantasma", "wolves", "oste", false],
      ["presenza", "burned", "assassino", true], ["presenza", "burned", "oste", false]]) {
      for (const last of ["capo_branco", "guardia"]) {
        const g = make(`${role} guardia capo_branco`, { extra: [spirit] });
        g.eliminate(g.player(role), cause);
        g.player(role).spirit = spirit;
        out(g, last === "guardia" ? "capo_branco" : "guardia");
        equal(winners(g).some((x) => x.startsWith(`${role} (`) && !x.includes("perde")), shadow === (last === "capo_branco"));
      }
    }
  });
});

test("random games: previews change nothing, undo restores, saves can be read back", () => {
  let n = 7;
  const roll = (k) => (n = (n * 1103 + 12345) % 1000003) % k, pick = (list) => list[roll(list.length)];
  const take = (list, k) => { const left = [...list]; return Array.from({ length: Math.min(k, left.length) }, () => left.splice(roll(left.length), 1)[0]); };
  const cards = Object.keys(ROLES).filter((r) => ROLES[r].kind === "role"), others = Object.keys(ROLES).filter((r) => ROLES[r].kind !== "role");
  for (let game = 0; game < 250; game++) {
    const g = make(take(cards, 5 + roll(14)).join(" "), { extra: take(others, roll(4)), night: 1 });
    for (let turn = roll(5); turn >= 0; turn--) {
      const first = g.s.number === 1;
      for (const [step, [acting, kind]] of Object.entries(ACTIONS)) {
        if ((step.endsWith("_ogni") || ["medium", "strega", "lupi_mannari"].includes(step)) === first || !g.anyActive(acting)) continue;
        if (step in MYSTIC_CALLS && roll(2)) {
          for (const c of CRIMINAL_POWERS.filter((r) => g.holder(r))) {
            const o = g.criminalPower(c, step, pick(g.inPlay()).pid);
            if (o.effect) g.apply(o, ["", ""]);
          }
        }
        const pool = g.targets(step);
        if (!pool.length) continue;
        const before = structuredClone(g.s), o = g.resolve(step, pidsOf(take(pool, kind === "curse" ? 2 : 1)), roll(3) === 0);
        deepEqual(g.s, before);
        if (!o.effect) continue;
        g.apply(o, ["", ""]);
        if (!roll(5)) { g.undo(); deepEqual(g.s, before); }
      }
      g.endNight();
      g.announcements();
      for (const a of g.alerts()) if (a.action && roll(3)) a.action();
      const spirits = g.s.selected.filter((r) => ROLES[r].kind === "spirit");
      for (const p of g.s.players) if (p.status === OUT && !roll(3)) p.spirit = spirits.length ? pick(spirits) : null;
      const alive = pidsOf(g.alive());
      if (alive.length < 2) break;
      g.s.votes.accuse = Object.fromEntries(alive.map((x) => [x, roll(5)]));
      for (const r of g.pointerRoles("accuse")) if (roll(2)) (g.s.pointers.accuse ??= {})[r] = [pick(alive)];
      const [accused] = g.computeAccused();
      if (accused.length) {
        g.setAccused(accused);
        g.s.votes.runoff = Object.fromEntries(accused.map((x) => [x, roll(5)]));
        for (const r of g.pointerRoles("runoff")) if (roll(2)) (g.s.pointers.runoff ??= {})[r] = [pick(accused)];
        g.burn(g.computeBurned()[0]);
      }
      deepEqual(readState(JSON.parse(JSON.stringify(g.s))), JSON.parse(JSON.stringify(g.s)));
      g.endDay();
    }
  }
});
