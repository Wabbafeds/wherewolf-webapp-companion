// Rules engine for the live game. It knows nothing about the page, so it can
// be tested on its own (see test/).
//
// Game wraps a plain, JSON-ready state and offers:
//  - queries (aura, faction, protections, who is Infected...)
//  - resolve(): what a night call means for a given target, as messages for
//    the Moderator plus the function that applies it
//  - vote counting, phase changes, alerts and the end-of-game check
//
// Messages are [english, italian] pairs, so the log follows the language.
// Nothing is ever forced: every result is a suggestion the Moderator applies,
// and each mark can also be edited by hand.

export const ALIVE = "alive";
export const KILLED = "killed";         // tonight: can still be saved
export const OUT = "out";
export const NIGHT = "night";
export const DAY = "day";

const WOLVES = ["capo_branco", "lupo_reietto", "lupo", "lupo_del_branco"];      // strongest first
const PACK = [...WOLVES, "giovane_lupo"];
const FAIR_FOLK = ["goblin", "leprecauno", "sidhe"];
const MADMEN = ["pazzo", "altro_pazzo"];
const JESTERS = ["giullare", "altro_giullare"];
const UNDEAD = ["vampiro", "nosferatu"];
const GUARDS = ["guardia", "altra_guardia"];
const SPIRITS = ["fantasma", "presenza", "spettro"];
export const PEACE = "pace";            // the Rest in Peace card
// Out of the game they have already won or lost (and the Possessed has moved on): for them any Spirit card is a Rest in Peace
const SETTLED = ["posseduto", ...MADMEN, ...JESTERS, "viaggiatore"];
const SHADOW_FACTIONS = ["lupi_mannari", "lupo_solitario", "vampiro", "nosferatu", "negromante", "posseduto"];
const HUMAN_FACTIONS = ["villaggio", "citta", "criminali", "inquisizione", "amanti"];

// Marks a player can carry. Each is offered only when one of these roles is
// in the game: no Plague Bearer, no "Infected".
export const MARKS = {
  infected: ["appestato"],
  cursed_negromante: ["negromante"],
  cursed_megera: ["megera"],
  protected: ["strega"],
  beloved: ["angelo_custode"],
  spawn_vampiri: ["vampiro"],
  spawn_nosferatu: ["nosferatu"],
  wolf: ["contadino_discendente_lupi"],
  criminal: ["capo_gilda"],
  sided_negromante: ["becchino"],
  shield_used: ["ladra"],
};

// Night call -> [roles that act, kind of action]. Calls not listed only need reading.
export const ACTIONS = {
  veggente: [["veggente"], "aura"], veggente_ogni: [["veggente"], "aura"],
  sensitiva: [["sensitiva"], "village"], sensitiva_ogni: [["sensitiva"], "village"],
  mago_prima: [["mago"], "mystic"], mago_ogni: [["mago"], "mystic"],
  giulietta: [["giulietta"], "romeo"], angelo_custode: [["angelo_custode"], "beloved"],
  negromante: [["negromante"], "curse"], medium: [["medium"], "medium"],
  strega: [["strega"], "protect"], lupi_mannari: [[...PACK, "lupo_solitario"], "attack"],
  vampiro_ogni: [["vampiro"], "vampire"], nosferatu_ogni: [["nosferatu"], "nosferatu"],
  guaritore_ogni: [["guaritore"], "heal"],
  posseduto_peccatore_ogni: [["posseduto"], "possess"],
  amuleto_prima: [["amuleto"], "talisman"], amuleto_ogni: [["amuleto"], "talisman"],
  spada_prima: [["spada"], "talisman"], spada_ogni: [["spada"], "talisman"],
  velo_prima: [["velo_del_destino"], "talisman"], velo_ogni: [["velo_del_destino"], "talisman"],
};
export const CRIMINAL_POWERS = ["assassino", "capo_gilda", "ladra"];
// Calls during which a Criminal may use their power (from the second night)
export const MYSTIC_CALLS = {
  veggente_ogni: "veggente", sensitiva_ogni: "sensitiva", medium: "medium",
  mago_ogni: "mago", strega: "strega", guaritore_ogni: "guaritore",
};

// Powers used by pointing at someone during the votes
const ACCUSE_POINTERS = ["azzeccagarbugli", "inquisitore", "fantasma", "spettro"];
const RUNOFF_POINTERS = ["borgomastro", "boia", "oratore", "spettro"];

// ------------------------------------------------------------------ state

/** One seat at the table. Players are kept in seating order (clockwise). */
export function newPlayer(pid, name, role = null) {
  return {
    pid, name,
    role,                   // current role id, null while still unknown
    first_role: role,       // role dealt at the start (they can change)
    status: ALIVE,
    marks: {},              // see MARKS
    note: "",
    spirit: null,           // Spirit card held once eliminated
    past_spirit: null,      // Spirit discarded because of the Medium: its victory condition stays
    peace: false,           // drew a Rest in Peace
    cause: "",              // why they were killed or eliminated
    out_when: "",           // e.g. "N2" / "D3"
    died_cursed: false,
  };
}

/** The whole live game. `selected` is the real roster, `possible` what players may expect. */
export function newState(selected = [], possible = []) {
  return {
    selected: [...selected], possible: [...possible], players: [],
    number: 1,              // current night / day number
    phase: NIGHT,
    step: 0,                // position in the night's call list
    done: {},               // call id -> outcome messages already applied tonight
    used: [],               // once-per-game powers already spent
    seer_result: [],        // any of "white"/"dark"/"village"/"other", for Bard and Innkeeper
    double_attack: 0,       // night in which the Werewolves attack twice
    attacks_done: 0,        // Werewolf attacks already resolved this night
    no_attack: 0,           // night in which the Madman cancels the attacks
    no_burn: 0,             // day in which the Jester cancels the burning
    burned_today: false,
    templar_deadline: 0,    // day of the Templar's massacre
    necro_announced: 0,     // day the Necromancer's announcement was made
    traveler_leaves: 0,     // night at the end of which the Traveler leaves
    traveler_threshold: 6,
    possessed_past: [],     // pids that have held the Possessed card
    lovers: null,           // [Juliet pid, Romeo pid]
    lovers_broken: false,
    winners: [],            // [reason, pid] for victories that do not end the game
    deck: null,             // the three cards Spirits are drawn from, once needed
    refilled: 0,            // night in which the deck was brought back to three cards
    talismans: {},          // id -> {holder, past, gone}
    votes: {},              // "accuse"/"runoff" -> {pid: votes}
    voters: {},             // "accuse"/"runoff" -> {voter pid: [pids]}, for the votes whose author is known
    pointers: {},           // "accuse"/"runoff" -> {role id: [pids]}
    accused: [],
    dismissed: [],          // alerts hidden by the Moderator
    log: [],                // [when, [en, it]]
    public: [],             // [when, tag, [en, it]]: what everyone at the table has heard, for the players' diary
    known: [],              // [pid, when, [en, it]]: what each player has been told or has seen
    over_asked: "",         // end of the game already proposed to the Moderator
    ended: false,
  };
}

/** Read a saved state, ignoring anything unknown and filling in anything missing. */
export function readState(data) {
  const pick = (blank) => (saved) => Object.fromEntries(
    Object.entries(blank).map(([k, v]) => [k, saved && k in saved ? clone(saved[k]) : v]));
  const s = pick(newState())(data);
  s.players = (data.players || []).map((p) => pick(newPlayer(p.pid, p.name))(p));
  return s;
}

const clone = (x) => x === undefined ? undefined : JSON.parse(JSON.stringify(x));
const namesOf = (players) => players.map((p) => p.name).join(", ");
const without = (list, x) => list.filter((y) => y !== x);

/** What an action means: messages to show, and what to do if applied (null when there is nothing to change). */
const outcome = (messages, effect = null, answer = null) => ({
  messages, effect,
  answer,                   // true = thumbs up, false = thumbs down, null = no answer
});

const TWO_TOUCHES = ["Two touches: they keep their eyes closed.", "Due tocchi: tiene gli occhi chiusi."];
const ONE_TOUCH = ["One touch: they open their eyes.", "Un tocco: apre gli occhi."];
const NO_TOUCH = ["Do not touch anyone.", "Non toccare nessuno."];
const TWISTED = ["(answer twisted by the curse)", "(risposta alterata dalla maledizione)"];
const noEffect = (why) => [`No effect: ${why[0]}.`, `Nessun effetto: ${why[1]}.`];

export class Game {
  #undo = [];

  constructor(state, roles, factions) {
    this.s = state;
    this.roles = roles;
    this.factions = factions;
  }

  // ---------------------------------------------------------------- basics

  roleName(rid) { return this.roles[rid]?.name || [rid, rid]; }
  factionName(fid) { return this.factions[fid]?.names || [fid, fid]; }

  /** "N2" or "D3". */
  when() { return `${this.s.phase === NIGHT ? "N" : "D"}${this.s.number}`; }

  log(msg) { this.s.log.push([this.when(), msg]); }

  /**
   * Note down what a player comes to know, exactly as they were told: a
   * cursed Seer gets the twisted answer and no hint of it. Nothing they were
   * not told belongs here.
   */
  learn(p, msg) {
    if (p && !this.s.known.some(([pid, when, m]) => pid === p.pid && when === this.when() && m[0] === msg[0])) this.s.known.push([p.pid, this.when(), msg]);
  }
  /** Something said to the whole table. With a tag, it replaces what the same day held under it. */
  publish(msgs, tag = "") {
    const now = this.when(), s = this.s;
    if (tag) s.public = s.public.filter(([when, t]) => when !== now || t !== tag);
    const rows = msgs.map((m) => [now, tag, m]), today = s.public.findIndex(([when]) => when === now);
    if (tag === "news" && today >= 0) s.public.splice(today, 0, ...rows); else s.public.push(...rows);        // the morning comes first
  }
  knownBy(p) { return this.s.known.filter((x) => x[0] === p.pid).map(([, when, msg]) => [when, msg]); }

  /** Remember the current state, so that undo() can come back to it. */
  checkpoint() {
    this.#undo.push(clone(this.s));
    this.#undo = this.#undo.slice(-60);
  }
  canUndo() { return this.#undo.length > 0; }
  undo() { if (this.canUndo()) this.s = this.#undo.pop(); }

  player(pid) { return this.s.players.find((p) => p.pid === pid) || null; }
  alive() { return this.s.players.filter((p) => p.status === ALIVE); }
  /** Everyone not eliminated: those killed tonight are still in play until dawn. */
  inPlay() { return this.s.players.filter((p) => p.status !== OUT); }
  killed() { return this.s.players.filter((p) => p.status === KILLED); }

  /** The player in play who currently has this role and its powers. */
  holder(rid) { return this.inPlay().find((p) => this.has(p, rid)) || null; }
  has(p, ...rids) { return rids.includes(p.role) && !this.turned(p); }
  assigned(rid) { return this.s.players.some((p) => [p.role, p.first_role, p.spirit].includes(rid)); }

  /** In the game, and not known to be gone (nobody assigned yet counts as active). */
  roleActive(rid) {
    if (!this.s.selected.includes(rid)) return false;
    if (SPIRITS.includes(rid)) return this.s.players.some((p) => p.spirit === rid);
    return Boolean(this.holder(rid)) || !this.assigned(rid);
  }
  anyActive(rids) { return rids.some((r) => this.roleActive(r)); }

  // --------------------------------------------------------------- queries

  /** Vampire Spawn: lost their role and powers. */
  turned(p) { return Boolean(p.marks.spawn_vampiri || p.marks.spawn_nosferatu); }
  undead(p) { return this.turned(p) || UNDEAD.includes(p.role); }
  isWolf(p) { return !this.undead(p) && (PACK.includes(p.role) || p.role === "lupo_solitario" || Boolean(p.marks.wolf)); }
  isMystic(p) { return Boolean(this.roles[p.role]?.mystical) && !this.turned(p); }

  /** Faction ignoring the Lovers, which is what the end of the game looks at. */
  baseFaction(p) {
    if (p.marks.spawn_vampiri) return "vampiro";
    if (p.marks.spawn_nosferatu) return "nosferatu";
    if (p.marks.wolf) return p.marks.wolf === "solitario" ? "lupo_solitario" : "lupi_mannari";
    if (p.marks.sided_negromante && p.role === "becchino") return "negromante";
    if (p.marks.criminal) return "criminali";
    return this.roles[p.role]?.faction || null;
  }
  isRomeo(p) { return this.s.lovers?.[1] === p.pid && !this.s.lovers_broken; }
  faction(p) { return this.isRomeo(p) ? "amanti" : this.baseFaction(p); }
  isShadow(p) { return SHADOW_FACTIONS.includes(this.baseFaction(p)); }

  /** Cursed right now: the curse ends when whoever caused it is out. */
  isCursed(p) {
    const marked = p.marks.cursed_negromante || p.marks.cursed_megera;
    if (this.undead(p) && !marked) return false;
    if (this.has(p, "contadino_mostro") && p.status !== OUT) return true;
    if (this.has(p, "medium") && this.roleActive("spettro")) return true;
    return ["negromante", "megera"].some((who) => p.marks["cursed_" + who] && this.roleActive(who));
  }

  naturalDark(p) { return this.undead(p) || Boolean(p.marks.wolf) || Boolean(this.roles[p.role]?.dark_aura); }
  isDark(p) {
    const dark = this.naturalDark(p) || this.isCursed(p);
    return this.holds(p, "velo_del_destino") ? !dark : dark;
  }

  /**
   * Why a player shows a Dark Aura right now, as text keys; empty if they do
   * not. Once eliminated, what counts is what the Medium would see.
   */
  darkReasons(p) {
    if (!p.role || !(p.status === OUT ? this.naturalDark(p) : this.isDark(p))) return [];
    const why = [];
    if (this.turned(p)) why.push(p.marks.spawn_vampiri ? "mark_spawn_vampiri" : "mark_spawn_nosferatu");
    else if (this.roles[p.role]?.dark_aura || this.undead(p)) why.push("aura_by_role");
    if (p.marks.wolf) why.push("mark_wolf");
    if (p.status !== OUT && this.isCursed(p)) why.push("mark_cursed");
    return why.length ? why : ["aura_by_veil"];
  }

  immuneToInfection(p) { return this.undead(p) || p.role === "guaritore"; }
  isInfected(p) { return Boolean(p.marks.infected || p.role === "appestato") && !this.immuneToInfection(p); }
  infectedPlayers() { return this.inPlay().filter((p) => this.isInfected(p)); }

  /** Returns true if the player has just become Infected. */
  infect(p) {
    if (!p || this.immuneToInfection(p) || p.marks.infected || p.role === "appestato") return false;
    p.marks.infected = this.s.number;
    return true;
  }

  /** The nearest players in play on each side, skipping empty seats. */
  neighbours(p) {
    const seats = this.s.players, n = seats.length, i = seats.indexOf(p), found = [];
    for (const step of [1, -1]) {
      for (let k = 1; k < n; k++) {
        const q = seats[(((i + step * k) % n) + n) % n];
        if (q.status === OUT) continue;
        if (q !== p && !found.includes(q)) found.push(q);
        break;
      }
    }
    return found;
  }

  /** The Plague Bearer infects whoever sits next to them. Returns the new Infected. */
  spreadInfection() {
    const carrier = this.holder("appestato");
    return carrier ? this.neighbours(carrier).filter((q) => this.infect(q)) : [];
  }

  /** Werewolves acting this night, strongest first: the Lone Wolf's side only once the Pack is gone. */
  pack() {
    const order = [...WOLVES, "lupo_solitario", "kin", "giovane_lupo"];
    const rank = (p) => order.indexOf(order.includes(p.role) ? p.role : "kin");
    const wolves = this.alive().filter((p) => this.isWolf(p));
    const pack = wolves.filter((p) => this.baseFaction(p) === "lupi_mannari");
    return (pack.length ? pack : wolves).sort((a, b) => rank(a) - rank(b));
  }
  /** The strongest Werewolf. The Young Wolf never attacks. */
  attacker() { return this.pack().find((p) => p.role !== "giovane_lupo") || null; }

  /** The Guardian Angel who dies in this player's place, if the bond still holds. */
  angelFor(p) {
    const angel = this.holder("angelo_custode");
    return p.marks.beloved && angel && angel !== p && angel.status === ALIVE ? angel : null;
  }

  holds(p, talisman) {
    const t = this.s.talismans[talisman];
    return Boolean(t && !t.gone && t.holder === p.pid);
  }

  /**
   * Why `p` is Protected from `by` ("lupi", "undead", "posseduto",
   * "negromante"), as a message, or null. Does not use up the Thief's protection.
   */
  protection(p, by) {
    if (p.marks.protected === this.s.number && this.s.phase === NIGHT) return ["Protected by the Witch", "Protetto dalla Strega"];
    if (this.isRomeo(p) && this.player(this.s.lovers[0]).status !== OUT) return ["Romeo is Protected from the Shadow", "Romeo è Protetto dall'Ombra"];
    if (this.turned(p)) return by === "undead" ? ["already Undead", "già Non Morto"] : null;
    if (p.role === "eremita") return ["the Hermit is Protected from the Shadow", "l'Eremita è Protetto dall'Ombra"];
    if (p.role === "ladra" && !p.marks.shield_used) return ["first attack on the Thief", "primo attacco alla Ladra"];
    if (by === "undead" && UNDEAD.includes(p.role)) return ["already Undead", "già Non Morto"];
    if (by === "negromante" && FAIR_FOLK.includes(p.role)) return ["the Fair Folk are Protected from Mystics", "il Piccolo Popolo è Protetto dai Mistici"];
    if (by !== "lupi") return null;

    const wolf = this.attacker();
    if (p.role === "traditore") return ["the Traitor opens their eyes and recognizes the Werewolves", "il Traditore apre gli occhi e riconosce i Lupi"];
    if (p.role === "cappuccetto_rosso" && this.grannyShields()) {
      return ["Little Red Riding Hood is Protected while the Grandmother is in play", "Cappuccetto Rosso è Protetta finché c'è la Nonna"];
    }
    if (p.role === "cacciatore" && this.grannyIsWolf()) return ["the Hunter is Protected from the Werewolves", "il Cacciatore è Protetto dai Lupi"];
    if (p.role === "lupo_reietto" && wolf?.role === "capo_branco") return ["the Outcast Wolf is Protected from the Pack Leader", "il Lupo Reietto è Protetto dal Capo Branco"];
    if (p.role === "lupo_solitario" && wolf && this.baseFaction(wolf) === "lupi_mannari") {
      return ["the Lone Wolf is Protected from the Pack", "il Lupo Solitario è Protetto dal Branco"];
    }
    return null;
  }

  granny() { return this.inPlay().find((p) => p.first_role === "nonna") || null; }
  grannyIsWolf() {
    const g = this.granny();
    return Boolean(g) && [...PACK, "lupo_solitario"].includes(g.role);
  }
  grannyShields() {
    if (!this.s.selected.includes("nonna")) return false;
    return (this.granny() !== null && !this.grannyIsWolf()) || !this.assigned("nonna");
  }

  // --------------------------------------------------------------- changes

  /** Mark as killed tonight, following the Lovers and the Amulet. Returns messages. */
  kill(p, cause, chain = true) {
    if (!p || p.status !== ALIVE) return [];
    if (this.holds(p, "amuleto")) {
      this.s.talismans.amuleto.gone = true;
      return [[`${p.name} is saved by the Amulet, which is destroyed.`, `${p.name} è salvo grazie all'Amuleto, che viene distrutto.`]];
    }
    Object.assign(p, { status: KILLED, cause, out_when: this.when() });
    const out = [[`${p.name} is killed.`, `${p.name} viene ucciso.`]];
    const other = chain ? this.loverDyingWith(p) : null;
    if (other) {
      out.push([`${other.name} dies too, because of the bond between Juliet and Romeo.`,
        `Muore anche ${other.name}, per il legame fra Giulietta e Romeo.`]);
      out.push(...this.kill(other, "lovers", false).slice(1));
    }
    return out;
  }

  loverDyingWith(p) {
    if (!this.s.lovers || this.s.lovers_broken || !this.s.lovers.includes(p.pid)) return null;
    const [juliet, romeo] = this.s.lovers.map((x) => this.player(x));
    if (p === juliet) return romeo.status === ALIVE ? romeo : null;
    return juliet.status === ALIVE && juliet.role !== "posseduto" ? juliet : null;
  }

  /** Kill through a direct attack: the Guardian Angel may die instead. */
  attackKill(p, cause) {
    const angel = this.angelFor(p);
    return angel ? [[`${p.name} is the Beloved: the Guardian Angel dies instead.`,
      `${p.name} è l'Amato: muore l'Angelo Custode al suo posto.`], ...this.kill(angel, "angel")] : this.kill(p, cause);
  }

  revive(p) { Object.assign(p, { status: ALIVE, cause: "", out_when: "" }); }

  eliminate(p, cause) {
    if (p.status === OUT) return;
    p.died_cursed = p.died_cursed || this.isCursed(p);
    Object.assign(p, { status: OUT, cause, out_when: p.out_when || this.when() });
    if (p.role === "posseduto") this.#rememberPossessed(p);
  }

  // The Spirits, as in the rules of Darkest Night. Three cards lie face down on
  // the table: the Spirits in the game and Rest in Peace for the others. Whoever
  // is eliminated draws one. With a Spirit they lose their role and its victory
  // condition; a drawn Spirit is replaced by a Rest in Peace during the night.

  spiritsOn() { return this.s.selected.some((r) => SPIRITS.includes(r)); }
  /** The cards on the table now. */
  deck() {
    if (this.s.deck) return this.s.deck;
    const free = this.s.selected.filter((r) => SPIRITS.includes(r) && !this.s.players.some((p) => p.spirit === r));
    return [...free, ...Array(3 - free.length).fill(PEACE)];
  }
  /** Out for good: nothing more to do in this game. */
  isGone(p) { return p.status === OUT && (!this.spiritsOn() || p.peace || (Boolean(p.past_spirit) && !p.spirit)); }
  /** Eliminated, and yet to draw their card. */
  mustDraw(p) { return p.status === OUT && !this.s.ended && !p.spirit && !this.isGone(p); }
  isSettled(p) { return this.has(p, ...SETTLED); }

  /** Draw a card at random. Returns it, as drawn. */
  drawSpirit(p, chance = Math.random()) {
    const deck = this.deck(), card = deck[Math.floor(chance * deck.length)] || PEACE;
    this.giveSpirit(p, card);
    const name = card === PEACE ? ["Rest in Peace", "Riposa in Pace"] : this.roleName(card);
    this.log(p.peace && card !== PEACE ? [`${p.name} draws ${name[0]}, which for them is a Rest in Peace.`, `${p.name} pesca ${name[1]}, che per il suo ruolo vale come Riposa in Pace.`]
      : [`${p.name} draws: ${name[0]}.`, `${p.name} pesca: ${name[1]}.`]);
    return card;
  }
  /** Give a card by hand: a Spirit, PEACE, or "" to take it back. The deck follows. */
  giveSpirit(p, card) {
    if (!p.spirit && !p.peace && !card) return;
    this.s.deck = [...this.deck()];
    if (p.spirit) this.#backInDeck(p.spirit);
    Object.assign(p, { spirit: null, peace: false });
    if (!card) return;
    if (card === PEACE || this.isSettled(p)) { p.peace = true; return; }
    const i = this.s.deck.indexOf(card);
    if (i >= 0) this.s.deck.splice(i, 1);
    p.spirit = card;
    p.past_spirit = null;
  }
  /** A Spirit goes back among the three cards, in place of a Rest in Peace. */
  #backInDeck(card) {
    const deck = this.s.deck, i = deck.indexOf(PEACE);
    if (i >= 0) deck[i] = card; else deck.push(card);
  }
  /** The one whose survival makes this player of the Lovers win, if any. It holds for their Spirit too. */
  loveOf(p) {
    if (this.s.lovers?.includes(p.pid) && !this.s.lovers_broken) return this.player(this.s.lovers.find((x) => x !== p.pid));
    return p.role === "angelo_custode" && !this.turned(p) ? this.s.players.find((q) => q.marks.beloved) || null : null;
  }

  /** Put a player back in play by hand. */
  restore(p) {
    this.revive(p);
    p.died_cursed = false;
    this.giveSpirit(p, "");
    p.past_spirit = null;
    this.s.winners = this.s.winners.filter((w) => w[1] !== p.pid);
  }

  #rememberPossessed(...players) {
    for (const p of players) if (p && !this.s.possessed_past.includes(p.pid)) this.s.possessed_past.push(p.pid);
  }

  #becomePossessed(p, old) {
    this.#rememberPossessed(old, p);
    if (this.isRomeo(p)) this.s.lovers_broken = true;
    p.role = "posseduto";
    p.marks = Object.fromEntries(Object.entries(p.marks).filter(([k]) => ["infected", "beloved", "protected"].includes(k)));
  }

  /** Become Undead: powers, infection and crimes are gone, curses stay. */
  #turn(p, mark) {
    for (const k of ["infected", "wolf", "criminal", "sided_negromante"]) delete p.marks[k];
    p.marks[mark] = true;
  }

  /** The Ghoul dies instead of the Vampire or the Nosferatu attacking on their own turn. */
  #undeadDies(actor, cause) {
    const ghoul = this.holder("ghoul");
    return ghoul ? [["The Ghoul dies in their place.", "Muore il Ghoul al suo posto."], ...this.kill(ghoul, cause)] : this.kill(actor, cause);
  }

  /**
   * An outcome whose effect is previewed on a copy of the state, so the
   * Moderator reads exactly what "Apply" will do. Effects run now and again
   * later: they must look players up by id, never keep hold of one.
   */
  #preview(messages, effect = () => [], answer = null) {
    const real = this.s;
    this.s = clone(real);
    try {
      return outcome([...messages, ...(effect() || [])], effect, answer);
    } finally {
      this.s = real;
    }
  }

  /** Apply an outcome, logging it. Can be undone. */
  apply(result, title) {
    this.checkpoint();
    this.log(title);
    for (const msg of result.effect?.() || []) this.log(msg);
  }

  // --------------------------------------------------------- night actions

  /** Players that make sense as a target for this call. */
  targets(stepId) {
    const [roles, kind] = ACTIONS[stepId] || [[], ""];
    if (kind === "medium") return this.s.players.filter((p) => p.status === OUT);
    const list = ["nosferatu", "heal"].includes(kind) ? this.killed() : this.inPlay();
    // Nobody points to themselves, but for the wolves. A talisman goes to someone else, once it has a holder
    const self = kind === "attack" || stepId.endsWith("_prima") && kind === "talisman" ? null
      : kind === "talisman" ? this.player(this.s.talismans[roles[0]]?.holder ?? null) : this.holder(roles[0]) || this.s.players.find((p) => this.has(p, roles[0]));
    return list.filter((p) => p !== self);
  }

  /**
   * Work out a call for the chosen target(s). `option` is the extra tick box
   * some calls have (Gravedigger siding, Poacher showing the card).
   */
  resolve(stepId, pids, option = false) {
    const [roles, kind] = ACTIONS[stepId], targets = pids.filter(Boolean).map((x) => this.player(x));
    if (!targets.length) return null;
    const unknown = targets.filter((p) => !p.role);
    if (unknown.length && !["talisman", "romeo", "beloved"].includes(kind)) {
      return outcome([[`Assign a role to ${namesOf(unknown)} first.`, `Prima assegna un ruolo a ${namesOf(unknown)}.`]]);
    }
    const actor = ["attack", "talisman"].includes(kind) ? null : this.holder(roles[0]), t = targets[0];
    switch (kind) {
      case "aura": case "village": case "mystic": return this.#ask(kind, actor, t);
      case "medium": return this.#medium(t);
      case "protect": return this.#protect(actor, t);
      case "romeo": return this.#romeo(actor, t);
      case "beloved": return this.#beloved(actor, t);
      case "curse": return this.#curse(actor, targets, option);
      case "attack": return this.#attack(t, option);
      case "vampire": return this.#vampire(actor, t);
      case "nosferatu": return this.#nosferatu(actor, t);
      case "heal": return this.#heal(actor, t);
      case "possess": return this.#possess(actor, t);
      default: return this.#talisman(roles[0], t);
    }
  }

  /** What happens to a Mystic because of whom they pointed to. */
  #pointingAt(actor, t) {
    const pid = actor?.pid, tid = t.pid;
    return () => {
      const a = this.player(pid), p = this.player(tid), out = [];
      if (!a) return out;
      if (this.has(p, "megera") && !a.marks.cursed_megera) {
        a.marks.cursed_megera = this.s.number;
        out.push([`${a.name} pointed to the Hag and is now Cursed.`, `${a.name} ha indicato la Megera: ora è Maledetto.`]);
      }
      if (p.role === "appestato" && this.infect(a)) {
        out.push([`${a.name} pointed to the Plague Bearer and is now Infected.`, `${a.name} ha indicato l'Appestato: ora è Contagiato.`]);
      }
      if (this.has(p, "inquisitore")) {
        const turn = this.roleName(a.role);
        this.learn(p, [`${a.name} pointed to you, in the turn of: ${turn[0]}.`, `${a.name} ti ha indicato, nel turno di: ${turn[1]}.`]);
        out.push(["The Inquisitor opens their eyes and recognizes them, then closes them.",
          "L'Inquisitore apre gli occhi e lo riconosce, poi li richiude."]);
      }
      if (this.has(p, "contadino_mostro") && p.status !== OUT && this.s.number > 1) {
        out.push(["They pointed to the Monster:", "Ha indicato il Mostro:"], ...this.kill(a, "monster"));
      }
      return out;
    };
  }

  /**
   * A curse, whether the Hag's or the Necromancer's, makes every answer
   * negative (thumbs down) from the night after. The Necromancer only curses
   * on the first night, so his mark is just `true`, which counts as 1.
   */
  #bewitched(actor) {
    return Boolean(actor) && ["megera", "negromante"].some((who) => {
      const since = Number(actor.marks["cursed_" + who] || 0);
      return since > 0 && since < this.s.number && this.roleActive(who);
    });
  }

  #fairFolkBlocks(t, actor) {
    const name = t.name, aid = actor?.pid;
    return this.has(t, ...FAIR_FOLK) ? outcome([[`${t.name} is one of the Fair Folk: cross your arms, it fails.`,
      `${t.name} è del Piccolo Popolo: incrocia le braccia, fallisce.`]], () => {
      this.learn(this.player(aid), [`${name}: crossed arms, the power fails.`, `${name}: braccia incrociate, il potere fallisce.`]);
      return [];
    }) : null;
  }

  #thumb(up, msg) { return up ? [`Thumbs up: ${msg[0]}`, `Pollice su: ${msg[1]}`] : [`Thumbs down: ${msg[0]}`, `Pollice giù: ${msg[1]}`]; }

  /**
   * Seer, Clairvoyant and Wizard. The question is the one on their card, and
   * thumbs up always means yes: a Dark Aura? A Faction other than Village? A Mystic?
   */
  #ask(kind, actor, t) {
    const blocked = this.#fairFolkBlocks(t, actor);
    if (blocked) return blocked;
    const cursed = this.#bewitched(actor), n = t.name;
    const [truth, yes, no, seen] = {
      aura: [() => this.isDark(t), [`${n} has a Dark Aura.`, `${n} ha Aura Oscura.`],
        [`${n} does not have a Dark Aura.`, `${n} non ha Aura Oscura.`], ["dark", "white"]],
      village: [() => this.faction(t) !== "villaggio", [`${n} is not Village.`, `${n} non è di Fazione Villaggio.`],
        [`${n} is Village.`, `${n} è di Fazione Villaggio.`], ["other", "village"]],
      mystic: [() => this.isMystic(t), [`${n} is a Mystic.`, `${n} è un Mistico.`], [`${n} is not a Mystic.`, `${n} non è un Mistico.`], null],
    }[kind];
    const up = !cursed && truth(), side = this.#pointingAt(actor, t), aid = actor?.pid;
    const [en, it] = { aura: [["Dark Aura", "no Dark Aura"], ["Aura Oscura", "niente Aura Oscura"]],
      village: [["Faction other than Village", "Village Faction"], ["Fazione diversa da Villaggio", "Fazione Villaggio"]],
      mystic: [["Mystic", "not a Mystic"], ["Mistico", "non è un Mistico"]] }[kind].map((x) => x[up ? 0 : 1]);
    return this.#preview([this.#thumb(up, up ? yes : no), ...(cursed ? [TWISTED] : [])], () => {
      if (seen) this.s.seer_result.push(seen[up ? 0 : 1]);
      this.learn(this.player(aid), [`${n}: thumbs ${up ? "up" : "down"}, ${en}.`, `${n}: pollice ${up ? "su" : "giù"}, ${it}.`]);
      return side();
    }, up);
  }

  #medium(t) {
    const dark = this.naturalDark(t), tid = t.pid, key = `spirit:${tid}`, second = this.s.used.includes(key);
    const say = this.#thumb(dark, dark ? [`${t.name} had a Dark Aura.`, `${t.name} aveva Aura Oscura.`]
      : [`${t.name} did not have a Dark Aura.`, `${t.name} non aveva Aura Oscura.`]);
    return this.#preview([say], () => {
      const p = this.player(tid), me = this.holder("medium");
      this.learn(me, [`${p.name}: thumbs ${dark ? "up, had a Dark Aura" : "down, did not have a Dark Aura"}.`, `${p.name}: pollice ${dark ? "su, aveva Aura Oscura" : "giù, non aveva Aura Oscura"}.`]);
      if (!p.spirit) return [];
      if (second) {
        this.s.deck = [...this.deck()];
        this.#backInDeck(p.spirit);
        Object.assign(p, { past_spirit: p.spirit, spirit: null });
        this.s.used = without(this.s.used, key);
        return [[`Second time: ${p.name} discards the Spirit card. Put it secretly back on the table, in place of a Rest in Peace.`,
          `Seconda volta: ${p.name} scarta la carta Spirito. Rimettila di nascosto fra le tre al centro, al posto di un Riposa in Pace.`]];
      }
      this.s.used.push(key);
      const spirit = this.roleName(p.spirit);
      this.learn(me, [`${p.name} showed you their Spirit: ${spirit[0]}.`, `${p.name} ti ha mostrato il suo Spirito: ${spirit[1]}.`]);
      return [[`${p.name} shows their Spirit card to the Medium.`, `${p.name} mostra la carta Spirito al Medium.`]];
    }, dark);
  }

  #protect(actor, t) {
    const blocked = this.#fairFolkBlocks(t, actor);
    if (blocked) return blocked;
    const useless = this.#bewitched(actor), cursed = !useless && this.isCursed(t), side = this.#pointingAt(actor, t), tid = t.pid, aid = actor?.pid, name = t.name;
    return this.#preview([
      cursed ? ["Thumbs up: Cursed.", "Pollice su: è Maledetto."] : ["Thumbs down: not Cursed.", "Pollice giù: non è Maledetto."],
      ...(useless ? [TWISTED, ["The curse makes the protection useless: do not tell the Witch.",
        "La maledizione rende inutile la protezione: non dirlo alla Strega."]]
        : [[`${t.name} is Protected tonight.`, `${t.name} è Protetto per questa notte.`]]),
    ], () => {
      if (!useless) {
        for (const p of this.s.players) delete p.marks.protected;
        this.player(tid).marks.protected = this.s.number;
      }
      this.learn(this.player(aid), [`${name}: you protected them. Thumbs ${cursed ? "up, Cursed" : "down, not Cursed"}.`, `${name}: hai scelto di proteggerlo. Pollice ${cursed ? "su, è Maledetto" : "giù, non è Maledetto"}.`]);
      return side();
    }, cursed);
  }

  #romeo(juliet, t) {
    if (!juliet) return outcome([["Assign the Juliet role first.", "Prima assegna il ruolo di Giulietta."]]);
    const ids = [juliet.pid, t.pid];
    return this.#preview([[`${t.name} is Romeo: touch them, they open their eyes.`, `${t.name} è Romeo: toccalo, apre gli occhi.`]], () => {
      this.s.lovers = [...ids];
      this.s.lovers_broken = false;
      const [juliet, romeo] = ids.map((x) => this.player(x));
      this.learn(juliet, [`Your Romeo is ${romeo.name}.`, `Il tuo Romeo è ${romeo.name}.`]);
      this.learn(romeo, [`You are Romeo: Juliet is ${juliet.name}. Your Faction is now Lovers.`, `Sei Romeo: Giulietta è ${juliet.name}. La tua Fazione ora è Amanti.`]);
      if (this.player(ids[1]).role === "appestato") this.infect(this.player(ids[0]));
    });
  }

  #beloved(actor, t) {
    const tid = t.pid, aid = actor?.pid;
    return this.#preview([[`${t.name} is the Beloved: touch them, eyes closed.`, `${t.name} è l'Amato: toccalo, tiene gli occhi chiusi.`]], () => {
      for (const p of this.s.players) delete p.marks.beloved;
      this.player(tid).marks.beloved = true;
      this.learn(this.player(aid), [`Your Beloved is ${this.player(tid).name}.`, `Il tuo Amato è ${this.player(tid).name}.`]);
      this.learn(this.player(tid), ["You are the Guardian Angel's Beloved.", "Sei l'Amato dell'Angelo Custode."]);
      if (this.player(tid).role === "appestato") this.infect(this.player(aid));
    });
  }

  #curse(actor, targets, gravediggerSides) {
    const safe = targets.map((p) => [p, this.protection(p, "negromante")]).find(([, why]) => why);
    if (safe) {
      const [p, why] = safe, tid = p.pid;
      return outcome([[`${p.name} cannot be Cursed (${why[0]}): choose someone else.`,
        `${p.name} non può essere Maledetto (${why[1]}): scegliere un altro.`]],
      p.role === "ladra" ? () => { this.player(tid).marks.shield_used = true; } : null);
    }
    const ids = [...new Set(targets.map((p) => p.pid))], aid = actor?.pid;
    if (ids.length !== 2) return outcome([["Exactly two different players are needed.", "Servono esattamente due giocatori diversi."]]);
    return this.#preview([[`${targets[0].name} and ${targets[1].name} are now Cursed.`, `${targets[0].name} e ${targets[1].name} ora sono Maledetti.`]], () => {
      const out = [], a = this.player(aid), both = ids.map((x) => this.player(x).name);
      this.learn(a, [`You cursed ${both[0]} and ${both[1]}.`, `Hai maledetto ${both[0]} e ${both[1]}.`]);
      for (const pid of ids) {
        const p = this.player(pid);
        p.marks.cursed_negromante = true;
        if (p.role === "megera" && a) {
          a.marks.cursed_megera = this.s.number;
          out.push(["The Necromancer pointed to the Hag: they are Cursed too.", "Il Negromante ha indicato la Megera: è Maledetto anche lui."]);
        }
        if (p.role === "appestato" && this.infect(a)) out.push(["The Necromancer becomes Infected.", "Il Negromante diventa Contagiato."]);
      }
      const b = gravediggerSides ? this.holder("becchino") : null;
      if (b) {
        b.marks.sided_negromante = true;
        if (a) {
          this.learn(b, [`The Necromancer is ${a.name}. Your Faction is now Necromancer.`, `Il Negromante è ${a.name}. La tua Fazione ora è Negromante.`]);
          this.learn(a, [`The Gravedigger is ${b.name}, now of your Faction.`, `Il Becchino è ${b.name}, ora della tua Fazione.`]);
        }
        out.push([`${b.name} (Gravedigger) joins the Necromancer.`, `${b.name} (Becchino) passa con il Negromante.`]);
      }
      return out;
    });
  }

  /** A player opens their eyes and sees these others. */
  #meets(p, who, others) {
    const [en, it] = others.length ? [namesOf(others), namesOf(others)] : ["no one", "nessuno"];
    this.learn(p, [`${who[0]}: ${en}.`, `${who[1]}: ${it}.`]);
  }
  #packAttacked(p) { for (const w of this.pack()) this.learn(w, [`You attacked ${p.name}.`, `Avete attaccato ${p.name}.`]); }
  /** What the Vampire or the Nosferatu sees of the player they pointed to; the Ghoul has their eyes open too. */
  #undeadSee(aid, tid, turned, touched) {
    const p = this.player(tid), a = this.player(aid), kind = this.roleName(a.role);
    for (const x of new Set([a, this.holder("ghoul")])) {
      this.learn(x, turned ? [`${p.name} opened their eyes: now a Vampire Spawn.`, `${p.name} ha aperto gli occhi: ora è Progenie Vampirica.`]
        : [`${p.name} was pointed to, and did not open their eyes.`, `${p.name} è stato indicato e non ha aperto gli occhi.`]);
    }
    if (turned) this.learn(p, [`${a.name} is the ${kind[0]}. You are now a Vampire Spawn, of their Faction.`, `${a.name} è il ${kind[1]}. Ora sei Progenie Vampirica, della sua Fazione.`]);
    else if (touched) this.learn(p, [`Two touches: the ${kind[0]} pointed to you.`, `Due tocchi: ti ha indicato il ${kind[1]}.`]);
  }

  /** Why the next Werewolf attack has no effect tonight, or null. */
  attackStatus(poacher = false) {
    const s = this.s, wolf = this.attacker();
    if (!wolf) return ["No Werewolf can attack tonight.", "Nessun Lupo può attaccare questa notte."];
    if (s.no_attack === s.number) return ["Attack cancelled by the Madman.", "Attacco annullato dal Pazzo."];
    if (s.attacks_done === 0 && this.#sickSinceYesterday(wolf)) {
      return [`${wolf.name}, the strongest Werewolf, is Infected: attack cancelled.`, `${wolf.name}, il Lupo più forte, è Contagiato: attacco annullato.`];
    }
    if (poacher && this.pack().length === 1) {
      return ["The Poacher stops the last Werewolf: no attack tonight.", "Il Bracconiere ferma l'ultimo Lupo: niente attacco questa notte."];
    }
    return null;
  }
  #sickSinceYesterday(p) { return p.marks.infected === this.s.number - 1 && this.isInfected(p); }

  attacksAllowed() {
    const wolf = this.attacker();
    return this.s.double_attack === this.s.number && (!wolf || this.baseFaction(wolf) === "lupi_mannari") ? 2 : 1;
  }

  #attack(t, poacher) {
    const blocked = this.attackStatus(poacher), wolf = this.attacker();
    const tid = t.pid;
    if (blocked) return this.#preview([blocked], () => { this.s.attacks_done++; this.#packAttacked(this.player(tid)); });
    const wid = wolf.pid, last = this.pack().length === 1;
    const kin = this.has(t, "contadino_discendente_lupi") && !t.marks.wolf;
    const why = kin ? null : this.protection(t, "lupi"), name = this.roleName(wolf.role);

    return this.#preview([[`${wolf.name} (${name[0]}) attacks ${t.name}.`, `${wolf.name} (${name[1]}) attacca ${t.name}.`]], () => {
      this.s.attacks_done++;
      const p = this.player(tid), w = this.player(wid), out = [], wolves = this.pack().filter((x) => x !== p);
      const meet = ["The Werewolves", "I Lupi Mannari"], joins = [`${p.name} is now a Werewolf.`, `${p.name} ora è un Lupo Mannaro.`];
      const lastOne = [`The last Werewolf is ${w.name}.`, `L'ultimo Lupo Mannaro è ${w.name}.`];
      this.#packAttacked(p);
      if (p.role === "traditore" && why) this.#meets(p, meet, wolves);
      if (this.holds(p, "spada") && this.s.number > 1) {
        out.push(["They hold the Sword: check its card and apply its effect by hand.", "Possiede la Spada: controlla la carta e applica l'effetto a mano."]);
      }
      if (kin) {
        p.marks.wolf = this.baseFaction(w) === "lupo_solitario" ? "solitario" : "lupi";
        if (this.isRomeo(p)) this.s.lovers_broken = true;
        for (const x of wolves) this.learn(x, joins);
        this.#meets(p, meet, wolves);
        return [...out, [`${p.name} is the Wolf-Kin and becomes a Werewolf: they open their eyes.`,
          `${p.name} è il Discendente dei Lupi e diventa un Lupo: apre gli occhi.`]];
      }
      const monster = this.has(p, "contadino_mostro");
      if (why) {
        out.push(noEffect(why));
        if (p.role === "ladra") p.marks.shield_used = true;
        if (p.role === "cappuccetto_rosso" && last) {
          this.learn(p, lastOne);
          out.push(["She still opens her eyes and recognizes the last Werewolf.", "Apre comunque gli occhi e riconosce l'ultimo Lupo."]);
        }
        if (p.role === "cacciatore" && this.grannyIsWolf() && last) {
          out.push(["The Hunter kills the last Werewolf.", "Il Cacciatore uccide l'ultimo Lupo."], ...this.kill(w, "hunter"));
        }
      } else {
        if (p.role === "appestato" && this.infect(w)) {
          out.push([`${w.name} attacked the Plague Bearer and is now Infected.`, `${w.name} ha attaccato l'Appestato: ora è Contagiato.`]);
        }
        if (this.has(p, "nonna")) {
          p.role = [...PACK, "lupo_solitario"].includes(w.role) ? w.role : "lupo_del_branco";
          this.eliminate(w, "granny");
          for (const x of wolves) this.learn(x, joins);
          this.#meets(p, meet, wolves.filter((x) => x !== w));
          return [...out, [`${p.name} is the Grandmother: she takes ${w.name}'s card and becomes a Werewolf. ${w.name} is permanently eliminated.`,
            `${p.name} è la Nonna: prende la carta di ${w.name} e diventa Lupo. ${w.name} è eliminato definitivamente.`]];
        }
        if (p.role === "cappuccetto_rosso" && last) this.learn(p, lastOne);
        if (p.role === "cappuccetto_rosso" && last) out.push(["She opens her eyes and recognizes the last Werewolf.", "Apre gli occhi e riconosce l'ultimo Lupo."]);
        const hero = this.has(p, "contadino_eroe") && !this.angelFor(p);
        out.push(...this.attackKill(p, "wolves"));
        if (hero && p.status === KILLED) out.push(["He is the Hero:", "È l'Eroe:"], ...this.kill(w, "hero"));
      }
      if (monster && this.s.number > 1) {
        out.push(["The attacker pointed to the Monster:", "Chi attacca ha indicato il Mostro:"], ...this.kill(w, "monster"));
      }
      return out;
    });
  }

  #vampire(actor, t) {
    if (!actor) return outcome([["The Vampire is no longer in play.", "Il Vampiro non è più in gioco."]]);
    const tid = t.pid, aid = actor.pid, name = this.roleName(t.role), why = this.protection(t, "undead");
    if (this.isWolf(t) || this.has(t, "cacciatore_di_vampiri", "contadino_mostro")) {
      return this.#preview([TWO_TOUCHES, [`${t.name} (${name[0]}) strikes back.`, `${t.name} (${name[1]}) reagisce.`]],
        () => { this.#undeadSee(aid, tid, false, true); return this.#undeadDies(this.player(aid), "vampire_turn"); });
    }
    if (this.has(t, "posseduto")) {
      return this.#preview([TWO_TOUCHES], () => {
        const old = this.player(tid), next = this.player(aid);
        this.#undeadSee(aid, tid, false, true);
        this.eliminate(old, "undead");
        this.#becomePossessed(next, old);
        return [[`${old.name} is permanently eliminated; ${next.name} becomes the Possessed.`,
          `${old.name} è eliminato definitivamente; ${next.name} diventa il Posseduto.`]];
      });
    }
    if (why) {
      return this.#preview([NO_TOUCH, noEffect(why)], () => {
        this.#undeadSee(aid, tid, false, false);
        if (this.player(tid).role === "ladra") this.player(tid).marks.shield_used = true;
      });
    }
    if (this.isMystic(t)) return this.#preview([TWO_TOUCHES, [`${t.name} is a Mystic: nothing happens.`, `${t.name} è un Mistico: non accade nulla.`]], () => { this.#undeadSee(aid, tid, false, true); });
    return this.#preview([ONE_TOUCH, [`${t.name} becomes a Vampire Spawn.`, `${t.name} diventa Progenie Vampirica.`]],
      () => { this.#turn(this.player(tid), "spawn_vampiri"); this.#undeadSee(aid, tid, true); });
  }

  #nosferatu(actor, t) {
    if (!actor) return outcome([["The Nosferatu is no longer in play.", "Il Nosferatu non è più in gioco."]]);
    const tid = t.pid, aid = actor.pid;
    if (this.has(t, "posseduto")) return this.#vampire(actor, t);
    if (this.has(t, "cacciatore_di_vampiri")) {
      return this.#preview([TWO_TOUCHES, [`${t.name} is the Vampire Hunter and stays dead.`, `${t.name} è il Cacciatore di Vampiri e resta morto.`]],
        () => { this.#undeadSee(aid, tid, false, true); return this.#undeadDies(this.player(aid), "nosferatu_turn"); });
    }
    if (this.isWolf(t) || this.has(t, "contadino_mostro")) {
      return this.#preview([TWO_TOUCHES, [`${t.name} comes back to life unchanged.`, `${t.name} torna in vita così com'era.`]], () => {
        this.#undeadSee(aid, tid, false, true);
        this.revive(this.player(tid));
        return this.#undeadDies(this.player(aid), "nosferatu_turn");
      });
    }
    const why = this.protection(t, "undead");
    if (why && t.role !== "ladra") return this.#preview([NO_TOUCH, noEffect(why)], () => { this.#undeadSee(aid, tid, false, false); });
    if (this.isMystic(t)) {
      return this.#preview([TWO_TOUCHES, [`${t.name} is a Mystic and comes back to life unchanged.`, `${t.name} è un Mistico e torna in vita così com'era.`]],
        () => { this.#undeadSee(aid, tid, false, true); this.revive(this.player(tid)); });
    }
    return this.#preview([ONE_TOUCH, [`${t.name} comes back to life as a Vampire Spawn.`, `${t.name} torna in vita come Progenie Vampirica.`]], () => {
      this.revive(this.player(tid));
      this.#turn(this.player(tid), "spawn_nosferatu");
      this.#undeadSee(aid, tid, true);
    });
  }

  #heal(actor, t) {
    if (this.s.used.includes("guaritore")) return outcome([["The Healer has already used this power.", "Il Guaritore ha già usato questo potere."]]);
    if (!actor) return outcome([["The Healer is no longer in play.", "Il Guaritore non è più in gioco."]]);
    if (t === actor) return outcome([["The Healer cannot save themselves.", "Il Guaritore non può salvare se stesso."]]);
    const blocked = this.#fairFolkBlocks(t, actor);
    if (blocked) {
      blocked.messages.push(["The power is not used up.", "Il potere non è consumato."]);
      return blocked;
    }
    const tid = t.pid, aid = actor.pid, side = this.#pointingAt(actor, t);
    return this.#preview([[`${t.name} comes back to life.`, `${t.name} torna in vita.`]], () => {
      this.s.used.push("guaritore");
      this.learn(this.player(aid), [`You brought ${this.player(tid).name} back to life.`, `Hai riportato in vita ${this.player(tid).name}.`]);
      this.revive(this.player(tid));
      return side();
    });
  }

  #possess(actor, t) {
    if (actor?.status !== KILLED) {
      return outcome([["The Possessed was not killed tonight: nothing to do.", "Il Posseduto non è stato ucciso questa notte: non c'è nulla da fare."]]);
    }
    if (t === actor) return outcome([["They must point to someone else.", "Deve indicare un altro giocatore."]]);
    const tid = t.pid, aid = actor.pid, priest = this.has(t, "prete");
    if (priest || t.status === KILLED) {
      return this.#preview([priest ? ["The target is the Priest: warn them.", "Il bersaglio è il Prete: avvisalo."]
        : ["The target was killed tonight.", "Il bersaglio è stato ucciso questa notte."]], () => {
        const p = this.player(aid);
        this.eliminate(p, "possess_failed");
        return [[`${p.name} is permanently eliminated.`, `${p.name} è eliminato definitivamente.`]];
      });
    }
    const why = this.protection(t, "posseduto");
    if (why) {
      return outcome([[`${t.name} is Protected (${why[0]}): choose someone else.`, `${t.name} è Protetto (${why[1]}): scegliere un altro.`]],
        t.role === "ladra" ? () => { this.player(tid).marks.shield_used = true; } : null);
    }
    return this.#preview([[`Touch ${t.name}: they open their eyes and become the new Possessed.`,
      `Tocca ${t.name}: apre gli occhi e diventa il nuovo Posseduto.`]], () => {
      const old = this.player(aid), next = this.player(tid), sinner = this.s.possible.includes("peccatore") ? this.holder("peccatore") : null;
      this.learn(next, [`You are the new Possessed. Before you it was ${old.name}.`, `Sei il nuovo Posseduto. Prima di te era ${old.name}.`]);
      if (sinner && sinner !== next) {
        this.#meets(next, ["The Sinner", "Il Peccatore"], [sinner]);
        this.learn(sinner, [`The new Possessed is ${next.name}.`, `Il nuovo Posseduto è ${next.name}.`]);
      }
      this.eliminate(old, "possessed_moved");
      this.#becomePossessed(next, old);
      if (next.first_role === "appestato") this.infect(next);
    });
  }

  #talisman(rid, t) {
    const tid = t.pid, name = this.roleName(rid);
    const broken = rid !== "velo_del_destino" && Boolean(this.s.talismans[rid]?.past.includes(tid));
    return this.#preview([broken ? [`${t.name} had already held it: the ${name[0]} is destroyed.`, `${t.name} l'aveva già posseduto: ${name[1]} viene distrutto.`]
      : [`${t.name} now holds the ${name[0]}.`, `${t.name} ora possiede: ${name[1]}.`]], () => {
      const data = (this.s.talismans[rid] ??= { holder: null, past: [], gone: false }), before = this.player(data.holder);
      if (rid !== "velo_del_destino") {               // no one knows who has the Veil; that a talisman was destroyed is not told
        if (before) this.learn(before, [`${name[0]}: you passed it to ${this.player(tid).name}.`, `${name[1]}: l'hai passato a ${this.player(tid).name}.`]);
        this.learn(this.player(tid), [`${name[0]}: you received it.`, `${name[1]}: l'hai ricevuto.`]);
      }
      data.holder = tid;
      if (broken) data.gone = true;
      else if (!data.past.includes(tid)) data.past.push(tid);
    });
  }

  /** The Veil moves one seat clockwise every night. */
  nextVeilHolder() {
    const seats = this.s.players, i = seats.indexOf(this.player(this.s.talismans.velo_del_destino?.holder));
    if (i < 0) return null;
    return [...seats.slice(i + 1), ...seats.slice(0, i + 1)].find((p) => p.status !== OUT) || null;
  }

  /** A Criminal opens their eyes while a Mystic is called. */
  criminalPower(rid, stepId, pid = null) {
    const actor = this.holder(rid), mystic = this.holder(MYSTIC_CALLS[stepId]), t = this.player(pid);
    if (!actor || this.s.used.includes(rid)) return outcome([["This power is no longer available.", "Questo potere non è più disponibile."]]);
    const name = this.roleName(MYSTIC_CALLS[stepId]), aid = actor.pid, mid = mystic?.pid;
    const found = () => this.learn(this.player(aid), mystic ? [`${mystic.name} acts in the turn of: ${name[0]}.`, `${mystic.name} agisce nel turno di: ${name[1]}.`]
      : [`Not in play: ${name[0]}.`, `Non in gioco: ${name[1]}.`]);
    if (rid === "ladra") {
      return this.#preview([[`The ${name[0]} is ${mystic ? "in play: the Thief recognizes them" : "not in play"}.`,
        `${name[1]}: ${mystic ? "in gioco, la Ladra lo riconosce" : "non è in gioco"}.`]], () => { this.s.used.push(rid); found(); });
    }
    if (mystic) {
      return this.#preview([rid === "assassino" ? ["The Mystic is in play: they are killed, but finish their turn.",
        "Il Mistico è in gioco: viene ucciso, ma conclude il proprio turno."]
        : ["The Mystic is in play: the Guild Leader closes their eyes, nothing happens.", "Il Mistico è in gioco: il Capo Gilda chiude gli occhi, non accade nulla."]], () => {
        this.s.used.push(rid);
        found();
        return rid === "assassino" ? this.attackKill(this.player(mid), "assassin") : [];
      });
    }
    if (!t) return outcome([["That Mystic is not in play: choose a target.", "Quel Mistico non è in gioco: scegli un bersaglio."]]);
    if (!t.role) return outcome([[`Assign a role to ${t.name} first.`, `Prima assegna un ruolo a ${t.name}.`]]);
    const tid = t.pid, monster = this.has(t, "contadino_mostro");
    return this.#preview([[`${actor.name} points to ${t.name}.`, `${actor.name} indica ${t.name}.`]], () => {
      this.s.used.push(rid);
      const a = this.player(aid), p = this.player(tid), out = [];
      found();
      this.learn(a, [`You used your power on ${p.name}.`, `Hai usato il tuo potere su ${p.name}.`]);
      if (rid === "assassino") out.push(...this.attackKill(p, "assassin"));
      else if (this.isWolf(p) || this.has(p, ...GUARDS)) {
        out.push([`${p.name} is a Werewolf or a Guard:`, `${p.name} è un Lupo o una Guardia:`], ...this.kill(a, "guild"));
      } else if (["villaggio", "citta"].includes(this.faction(p))) {
        p.marks.criminal = true;
        this.learn(a, [`${p.name} is now a Criminal.`, `${p.name} ora è un Criminale.`]);
        this.learn(p, [`The Guild Leader is ${a.name}. You are now a Criminal.`, `Il Capo Gilda è ${a.name}. Ora sei un Criminale.`]);
        out.push([`${p.name} opens their eyes and becomes a Criminal.`, `${p.name} apre gli occhi e diventa Criminale.`]);
      } else out.push(["Nothing happens.", "Non accade nulla."]);
      if (p.role === "appestato" && this.infect(a)) out.push([`${a.name} becomes Infected.`, `${a.name} diventa Contagiato.`]);
      if (monster) out.push(["They pointed to the Monster:", "Ha indicato il Mostro:"], ...this.kill(a, "monster"));
      return out;
    });
  }

  // --------------------------------------------------------- phase changes

  /** Things worth settling before the night ends. */
  nightWarnings() {
    return this.killed().filter((p) => this.has(p, "posseduto")).map((p) => [
      `${p.name} is the Possessed and was killed: they must choose who to possess.`,
      `${p.name} è il Posseduto ed è stato ucciso: deve scegliere chi possedere.`]);
  }

  /** Calls, out of these, whose role can act tonight but for which nothing was recorded. */
  missingActions(stepIds) {
    const s = this.s;
    return stepIds.filter((sid) => {
      if (!(sid in ACTIONS)) return false;
      const [[rid], kind] = ACTIONS[sid], actor = this.holder(rid);
      if (kind === "attack") return Boolean(this.attacker()) && s.no_attack !== s.number && s.attacks_done < this.attacksAllowed();
      if (sid in s.done || kind === "possess") return false;            // the Possessed has a warning of their own
      if (kind === "talisman") return s.selected.includes(rid) && !s.talismans[rid]?.gone;
      if (!this.roleActive(rid) || (kind === "heal" && s.used.includes("guaritore"))) return false;
      if (actor?.status === KILLED && kind !== "heal") return false;
      return !["medium", "nosferatu", "heal"].includes(kind) || this.targets(sid).some((p) => p !== actor);
    });
  }

  /** Record that whoever is called points to no one tonight. */
  pointToNobody(sid, name) {
    this.checkpoint();
    const msg = [`${name[0]} \u2192 no one`, `${name[1]} \u2192 nessuno`];
    this.log(msg);
    if (ACTIONS[sid][1] === "attack") this.s.attacks_done++;
    this.s.done[sid] = [...(this.s.done[sid] || []), msg];
  }

  /**
   * What the first night's calls show, as they are read: names where eyes are
   * open or someone is pointed out, only a number or a yes where that is all
   * the Moderator signals. `monk` = the roles shown to the Monk.
   */
  #firstNightKnowledge(monk) {
    const { possible, selected } = this.s, may = (...rids) => rids.some((r) => possible.includes(r));
    const at = (...rids) => this.inPlay().filter((p) => rids.includes(p.role)), count = (rids) => selected.filter((r) => rids.includes(r)).length;
    const each = (rids, tell) => { for (const p of at(...rids)) tell(p); };
    const others = (rids, who) => each(rids, (p) => this.#meets(p, who, at(...rids).filter((x) => x !== p)));
    const yesNo = (p, rid) => { if (may(rid)) this.learn(p, this.roleName(rid).map((n, i) => `${n}: ${(selected.includes(rid) ? ["in play", "in gioco"] : ["not in play", "non in gioco"])[i]}.`)); };
    const pointed = (p, rid) => {
      if (may(rid)) this.learn(p, this.roleName(rid).map((n, i) => `${n}: ${at(rid).length ? namesOf(at(rid)) : ["not in play", "non in gioco"][i]}.`));
    };
    const total = (p, rids, who) => { const k = count(rids); this.learn(p, [`${who[0]}: ${k}.`, `${who[1]}: ${k}.`]); };
    const inquisition = ["boia", "templare", "inquisitore"], criminals = ["assassino", "capo_gilda", "ladra", "spia", "guardia_corrotta"];

    each(["mago"], (p) => {
      const yes = count(inquisition) > 0;
      if (may(...inquisition)) this.learn(p, [`Roles of the Inquisition: ${yes ? "in play" : "not in play"}.`, `Ruoli dell'Inquisizione: ${yes ? "in gioco" : "non in gioco"}.`]);
    });
    each(["inquisitore"], (p) => {
      const hands = ["boia", "templare"].filter((r) => possible.includes(r)), names = hands.map((r) => this.roleName(r));
      if (hands.length) this.#meets(p, [names.map((n) => n[0]).join(" and "), names.map((n) => n[1]).join(" e ")], at(...hands));     // hands go up together: not who is which
      total(p, selected.filter((r) => this.roles[r]?.mystical), ["Mystics in play", "Mistici in gioco"]);
    });
    others(criminals, ["The other Criminals", "Gli altri Criminali"]);
    others([...GUARDS, "guardia_corrotta"], ["The other Guards", "Le altre Guardie"]);
    if (may(...criminals)) each([...GUARDS, "guardia_corrotta"], (p) => total(p, criminals, ["Criminals in play", "Criminali in gioco"]));
    if (monk.length) each(["monaco"], (p) => this.learn(p, [0, 1].map((i) => `${["Roles not in play", "Ruoli non in gioco"][i]}: ${monk.map((r) => this.roleName(r)[i]).join(", ")}.`)));
    each(["bracconiere"], (p) => { total(p, PACK, ["Wolves of the Pack in play", "Lupi del Branco in gioco"]); yesNo(p, "lupo_solitario"); });
    each(["cacciatore_di_vampiri"], (p) => { yesNo(p, "vampiro"); yesNo(p, "nosferatu"); });
    each(["becchino"], (p) => yesNo(p, "negromante"));
    each(["prete"], (p) => { pointed(p, "peccatore"); yesNo(p, "bocca_di_rosa"); yesNo(p, "posseduto"); });
    others(FAIR_FOLK, ["The other Fair Folk", "Le altre Creature del Piccolo Popolo"]);
    others(PACK, ["The other Wolves of the Pack", "Gli altri Lupi del Branco"]);
    each(["lupo_solitario"], (p) => this.#meets(p, ["The Wolves of the Pack", "I Lupi del Branco"], at(...PACK)));
    each([...PACK, "lupo_solitario"], (p) => pointed(p, "traditore"));
    each([...PACK, "lupo_solitario", ...UNDEAD, "ghoul", "negromante", "posseduto"], (p) => pointed(p, "megera"));
    for (const rid of UNDEAD) if (at(rid).length) { each([rid], (p) => pointed(p, "ghoul")); each(["ghoul"], (p) => pointed(p, rid)); }
    if (at("posseduto").length) { each(["posseduto"], (p) => pointed(p, "peccatore")); each(["peccatore"], (p) => pointed(p, "posseduto")); }
  }

  /** From night to day: those killed are eliminated, delayed effects are settled. */
  endNight(monk = []) {
    const s = this.s;
    this.checkpoint();
    if (s.number === 1) this.#firstNightKnowledge(monk);
    for (const q of this.spreadInfection()) this.log([`${q.name} becomes Infected.`, `${q.name} diventa Contagiato.`]);
    if (s.possible.includes("appestato")) {
      const n = this.infectedPlayers().length;
      this.learn(this.holder("guaritore"), [`Infected in play: ${n}.`, `Contagiati in gioco: ${n}.`]);
    }
    for (const p of this.killed()) p.died_cursed = this.isCursed(p);     // all at once: the Hag may be dying along with those she cursed
    for (const p of this.killed()) {
      if (this.has(p, ...MADMEN) && p.cause === "wolves") {
        s.winners.push(["madman", p.pid]);
        s.no_attack = s.number + 1;
        this.log([`${p.name} (Madman) wins, and the game goes on. The Werewolves' attack is cancelled next night.`,
          `${p.name} (Pazzo) vince, e la partita continua. La prossima notte l'attacco dei Lupi è annullato.`]);
      }
      this.eliminate(p, p.cause);
      this.log([`${p.name} is eliminated.`, `${p.name} è eliminato.`]);
    }
    const traveler = s.traveler_leaves === s.number ? this.alive().find((p) => this.has(p, "viaggiatore")) : null;
    if (traveler) {
      this.eliminate(traveler, "journey");
      s.winners.push(["traveler", traveler.pid]);
      this.log([`${traveler.name} (Traveler) leaves, and wins.`, `${traveler.name} (Viaggiatore) parte, e vince.`]);
    }
    for (const p of s.players) delete p.marks.protected;
    Object.assign(s, { phase: DAY, step: 0, burned_today: false, votes: {}, voters: {}, pointers: {}, accused: [] });
    this.log([`Day ${s.number} begins. In play: ${this.alive().length}.`, `Inizia il giorno ${s.number}. In gioco: ${this.alive().length}.`]);
  }

  endDay() {
    const s = this.s;
    this.checkpoint();
    Object.assign(s, { phase: NIGHT, step: 0, number: s.number + 1, seer_result: [], attacks_done: 0, done: {}, votes: {}, voters: {}, pointers: {}, accused: [] });
    this.log([`Night ${s.number} begins.`, `Inizia la notte ${s.number}.`]);
    if (s.deck && s.deck.length < 3) {
      while (s.deck.length < 3) s.deck.push(PEACE);
      s.refilled = s.number;
    }
    for (const p of this.alive()) {
      const due = p.marks.dies_night === s.number;
      delete p.marks.dies_night;
      if (!due) continue;
      this.log([`${p.name} dies of love.`, `${p.name} muore per amore.`]);
      for (const msg of this.kill(p, "lovers", false)) this.log(msg);
    }
  }

  // ----------------------------------------------------------------- votes
  // `stage` is "accuse" (the Accusations) or "runoff"

  pointer(stage, rid) { return this.s.pointers[stage]?.[rid] || []; }

  /** Pointing powers available now. An Accused holder may still use only the City ones. */
  pointerRoles(stage) {
    return (stage === "accuse" ? ACCUSE_POINTERS : RUNOFF_POINTERS).filter((rid) => {
      if (!this.roleActive(rid) || (rid === "spettro" && this.roleActive("medium"))) return false;
      return !(stage === "runoff" && ["boia", "oratore"].includes(rid) && this.s.accused.includes(this.holder(rid)?.pid));
    });
  }

  cityAlive() { return this.alive().filter((p) => this.baseFaction(p) === "citta" && !this.isRomeo(p)); }

  /**
   * Votes after every modifier: {pid: [total, [explanations]]}. Extra votes
   * come first, then the Merchant's discount, then Bocca di Rosa's halving,
   * then whatever resets votes to zero.
   */
  tally(stage) {
    const out = {}, city = this.cityAlive(), powers = this.pointerRoles(stage), aimed = (p, rid) => this.pointer(stage, rid).includes(p.pid);
    const spirits = this.s.players.filter((p) => SPIRITS.includes(p.spirit)).length;
    for (const p of stage === "accuse" ? this.alive() : this.s.accused.map((x) => this.player(x))) {
      let n = Math.trunc(Number(this.s.votes[stage]?.[p.pid]) || 0);
      const why = [], plus = (k, en, it) => { n += k; why.push([`+${k} ${en}`, `+${k} ${it}`]); };
      if (this.isCursed(p)) plus(1, "Cursed", "Maledetto");
      if (aimed(p, "spettro") && powers.includes("spettro")) plus(spirits + 1, "Specter", "Spettro");
      if (stage === "runoff" && aimed(p, "borgomastro")) plus(city.length + 1, "Mayor", "Borgomastro");
      const others = city.filter((q) => q !== p).length;
      if (this.has(p, "mercante") && others && n) {
        n = Math.max(0, n - others);
        why.push([`-${others} Merchant`, `-${others} Mercante`]);
      }
      if (this.has(p, "bocca_di_rosa") && n) {
        n = Math.ceil(n / 2);
        why.push(["halved (Bocca di Rosa)", "dimezzati (Bocca di Rosa)"]);
      }
      if (stage === "accuse" && aimed(p, "azzeccagarbugli") && ["citta", "criminali"].includes(this.faction(p))) {
        n = 0;
        why.push(["reset (Pettifogger)", "azzerati (Azzeccagarbugli)"]);
      }
      out[p.pid] = [n, why];
    }
    if (stage === "runoff") {
      for (const t of this.pointer(stage, "boia").map((x) => this.player(x))) {
        if (!t || !(this.isMystic(t) || this.isShadow(t))) continue;
        for (const pid of Object.keys(out)) if (pid !== t.pid) out[pid] = [0, [...out[pid][1], ["reset (Executioner)", "azzerati (Boia)"]]];
      }
    }
    return out;
  }

  /**
   * The pointing power this player may use now, as {rid, many, votes}: `many`
   * if it can point to several players, `votes` if it goes along with the vote
   * (the Mayor points to whom he votes for) instead of replacing it.
   */
  pointingPower(stage, p) {
    const rid = this.pointerRoles(stage).find((r) => SPIRITS.includes(r) ? p.status === OUT && p.spirit === r : p.status === ALIVE && this.has(p, r));
    return rid ? { rid, many: rid === "oratore", votes: rid === "borgomastro" } : null;
  }

  /**
   * Who votes: everyone in play, and the Spirits; not whoever is using a
   * pointing power, nor, at the Runoff, the Accused outside the City.
   */
  voters(stage) {
    const city = this.cityAlive(), aiming = this.pointerRoles(stage).filter((r) => r !== "borgomastro" && this.pointer(stage, r).length);   // the Mayor also votes
    return this.s.players.filter((p) => {
      const spirit = p.status === OUT && SPIRITS.includes(p.spirit) && !(p.spirit === "spettro" && this.roleActive("medium"));
      if (p.status !== ALIVE && !spirit) return false;
      if (stage === "runoff" && this.s.accused.includes(p.pid) && !city.includes(p)) return false;
      return !aiming.some((r) => p.spirit === r || (p.status === ALIVE && p.role === r));
    });
  }
  /** The Merchant and the Presence may vote for as many players as they like. */
  votesForMany(p) { return p.spirit === "presenza" || (p.status === ALIVE && this.has(p, "mercante")); }

  /** How many votes should be cast: [number, true if it is only a minimum]. */
  expectedVotes(stage) {
    const voters = this.voters(stage);
    return [voters.length, voters.some((p) => this.votesForMany(p))];
  }

  /** Votes still missing (positive) or too many (negative); 0 if the count is plausible. */
  votesGap(stage) {
    if (stage === "runoff" && this.s.accused.length === 1) return 0;     // a single Accused: no vote
    const [due, atLeast] = this.expectedVotes(stage);
    const gap = due - Object.values(this.currentVotes(stage)).reduce((a, b) => a + b, 0);
    return atLeast ? Math.max(0, gap) : gap;
  }

  /**
   * Say whom a player votes for. By hand it first gives a name to the votes
   * already written, which grow only if the names are more; a vote coming from
   * a phone (`adds`) is always one more.
   */
  setVoter(stage, voter, to, adds = false) {
    const named = (this.s.voters[stage] ??= {}), votes = (this.s.votes[stage] ??= {}), old = named[voter] || [];
    const count = (pid) => this.votersFor(stage, pid).length, n = (pid) => Number(votes[pid]) || 0;
    for (const pid of old.filter((x) => !to.includes(x))) {
      if (adds || n(pid) <= count(pid)) votes[pid] = Math.max(0, n(pid) - 1);
      named[voter] = without(named[voter], pid);
    }
    for (const pid of to.filter((x) => !old.includes(x))) {
      named[voter] = [...(named[voter] || []), pid];
      votes[pid] = adds ? n(pid) + 1 : Math.max(n(pid), count(pid));
    }
    if (!named[voter]?.length) delete named[voter];
  }
  /** Pids of those known to have voted for this player. */
  votersFor(stage, pid) { return Object.entries(this.s.voters[stage] || {}).filter(([, to]) => to.includes(pid)).map(([voter]) => voter); }
  /** Write how many votes a player received; names in excess are dropped, the last first. */
  setVotes(stage, pid, n) {
    (this.s.votes[stage] ??= {})[pid] = n;
    for (const voter of this.votersFor(stage, pid).slice(n)) {
      const named = this.s.voters[stage];
      named[voter] = without(named[voter], pid);
      if (!named[voter].length) delete named[voter];
    }
  }

  /** Votes entered for those who can receive them now. */
  currentVotes(stage) {
    const pool = stage === "accuse" ? this.alive().map((p) => p.pid) : this.s.accused;
    return Object.fromEntries(Object.entries(this.s.votes[stage] || {}).filter(([pid, n]) => n && pool.includes(pid)));
  }

  /** Write the count in the log: votes received, modifiers, powers used. */
  logVotes(stage) {
    const cast = this.currentVotes(stage);
    const rows = Object.entries(this.tally(stage)).sort((a, b) => b[1][0] - a[1][0]).filter(([pid, [total]]) => cast[pid] || total);
    const text = (i, word) => rows.map(([pid, [total, why]]) => `${this.player(pid).name} ${total}`
      + (why.length ? ` (${word}: ${cast[pid] || 0}; ${why.map((w) => w[i]).join(", ")})` : "")).join(", ");
    const title = stage === "accuse" ? ["Accusations", "Accuse"] : ["Runoff", "Ballottaggio"];
    this.log([`${title[0]}, votes: ${text(0, "votes") || "none"}.`, `${title[1]}, voti: ${text(1, "voti") || "nessuno"}.`]);
    const who = Object.entries(this.s.voters[stage] || {}).map(([voter, to]) => `${this.player(voter)?.name} \u2192 ${namesOf(to.map((x) => this.player(x)).filter(Boolean))}`).join("; ");
    if (who) this.log([`Who voted for whom: ${who}.`, `Chi ha votato chi: ${who}.`]);
    for (const rid of this.pointerRoles(stage)) {
      const who = namesOf(this.pointer(stage, rid).map((x) => this.player(x)).filter(Boolean)), name = this.roleName(rid);
      if (who) this.log([`${name[0]} points to: ${who}.`, `${name[1]} segnala: ${who}.`]);
    }
  }

  /** Move on to the Runoff, with the result of the votes or with whoever the Moderator chose. */
  setAccused(pids, direct = false) {
    this.checkpoint();
    if (!direct || Object.keys(this.currentVotes("accuse")).length) this.logVotes("accuse");
    const names = namesOf(pids.map((x) => this.player(x)));
    this.log([`Accused${direct ? ", chosen by the Moderator" : ""}: ${names}.`, `Accusati${direct ? ", scelti dal Moderatore" : ""}: ${names}.`]);
    this.publish([[`Accused: ${names}.`, `Accusati: ${names}.`]], "accused");
    this.s.accused = [...pids];
  }

  /** Who goes to the Runoff: [pids, notes]. */
  computeAccused() {
    const totals = Object.entries(this.tally("accuse")).map(([pid, [n]]) => [pid, n]), notes = [];
    const levels = [...new Set(totals.map(([, n]) => n).filter((n) => n > 0))].sort((a, b) => b - a);
    const at = (level) => totals.filter(([, n]) => n === level).map(([pid]) => pid);
    let accused = levels.length ? at(levels[0]) : [];
    if (accused.length === 1 && levels.length > 1) accused.push(...at(levels[1]));

    const force = (rid, when, say) => {
      for (const p of this.pointer("accuse", rid).map((x) => this.player(x))) {
        if (p && when(p) && !accused.includes(p.pid)) { accused.push(p.pid); notes.push(say(p.name)); }
      }
    };
    force("azzeccagarbugli", (p) => !["citta", "criminali"].includes(this.faction(p)),
      (n) => [`${n} is Accused by the Pettifogger.`, `${n} è Accusato dall'Azzeccagarbugli.`]);
    force("inquisitore", (p) => this.isMystic(p),
      (n) => [`${n} is a Mystic, Accused by the Inquisitor.`, `${n} è un Mistico, Accusato dall'Inquisitore.`]);
    force("fantasma", () => true, (n) => [`${n} is Accused by the Ghost.`, `${n} è Accusato dal Fantasma.`]);
    for (const p of accused.map((x) => this.player(x))) {
      const angel = this.angelFor(p);
      if (!angel) continue;
      accused = without(accused, p.pid);
      if (!accused.includes(angel.pid)) accused.push(angel.pid);
      notes.push([`${angel.name} (Guardian Angel) is Accused instead of ${p.name}.`, `${angel.name} (Angelo Custode) è Accusato al posto di ${p.name}.`]);
    }
    return [accused, notes];
  }

  /** Outcome of the Runoff: [pid or null, private explanation, true if it uses up the Amulet]. */
  computeBurned() {
    if (this.s.no_burn === this.s.number) return [null, ["No one is burned: cancelled by the Jester.", "Non brucia nessuno: rogo annullato dal Giullare."]];
    const totals = Object.entries(this.tally("runoff")).map(([pid, [n]]) => [pid, n]), top = Math.max(0, ...totals.map(([, n]) => n));
    if (totals.length !== 1 && top <= 0) return [null, ["No one is burned: no votes.", "Non brucia nessuno: nessun voto."]];
    const tied = totals.filter(([, n]) => totals.length === 1 || n === top).map(([pid]) => pid);
    const orator = this.holder("oratore"), safe = this.pointerRoles("runoff").includes("oratore") ? [...this.pointer("runoff", "oratore")] : [];
    if (orator) safe.push(...this.cityAlive().filter((p) => p !== orator).map((p) => p.pid));
    const exposed = tied.filter((pid) => !safe.includes(pid));
    if (!exposed.length) return [null, ["No one is burned: the Orator protects them.", "Non brucia nessuno: protezione dell'Oratore."]];
    if (exposed.length > 1) return [null, ["No one is burned: it is a tie.", "Non brucia nessuno: pareggio."]];
    const p = this.player(exposed[0]);
    if (this.holds(p, "amuleto")) {
      return [null, ["No one is burned: the Amulet saves them, and is then destroyed.", "Non brucia nessuno: lo salva l'Amuleto, che poi viene distrutto."], true];
    }
    return [p.pid, [`${p.name} is burned.`, `Va al rogo ${p.name}.`]];
  }

  /**
   * Apply the result of the Runoff and everything that follows from it.
   * With `direct` the Moderator decided, whatever the votes say.
   */
  burn(pid, direct = false) {
    const s = this.s, stage = s.accused.length ? "runoff" : "accuse";
    this.checkpoint();
    if (Object.keys(this.currentVotes(stage)).length) this.logVotes(stage);
    s.burned_today = true;
    if (direct) this.log(["Decided by the Moderator, without counting the votes.", "Deciso dal Moderatore, senza contare i voti."]);
    if (!pid) {
      this.publish([["No one is burned.", "Non brucia nessuno."]]);
      if (direct) { this.log(["No one is burned.", "Non brucia nessuno."]); return; }
      const [, why, amulet] = this.computeBurned();
      this.log(why);
      if (amulet) s.talismans.amuleto.gone = true;
      return;
    }
    const p = this.player(pid), against = namesOf(this.votersFor(stage, pid).map((x) => this.player(x)).filter(Boolean));
    if (against && this.has(p, "contadino_mostro")) this.learn(p, [`Who voted for you: ${against}.`, `Ti hanno votato: ${against}.`]);
    this.#dieByDay(p, "burned", [`${p.name} is burned at the stake.`, `${p.name} viene messo al rogo.`]);
    if (this.has(p, ...JESTERS)) {
      s.no_burn = s.number + 1;
      s.winners.push(["jester", p.pid]);
      this.log([`${p.name} (Jester) wins, and the game goes on. Tomorrow's burning is cancelled.`,
        `${p.name} (Giullare) vince, e la partita continua. Il rogo di domani è annullato.`]);
    }
    if (this.has(p, "giovane_lupo")) {
      s.double_attack = s.number + 1;
      this.log(["The Young Wolf was burned: two attacks next night.", "È stato bruciato il Giovane Lupo: la prossima notte due attacchi."]);
    }
  }

  /** Eliminate during the day: a lover left behind dies the next night. */
  #dieByDay(p, cause, msg) {
    const lover = this.loverDyingWith(p);
    this.eliminate(p, cause);
    this.log(msg);
    this.publish([cause === "burned" ? msg : [`${p.name} is out of the game.`, `${p.name} è fuori dal gioco.`]]);
    if (lover) {
      lover.marks.dies_night = this.s.number + 1;
      this.log([`${lover.name} will die next night, because of the bond between Juliet and Romeo.`,
        `${lover.name} morirà la prossima notte, per il legame fra Giulietta e Romeo.`]);
    }
  }

  /** The burned Monster eliminates one of those who voted for it. */
  monsterRevenge(pid) {
    const p = this.player(pid);
    this.checkpoint();
    this.s.used.push("monster_revenge");
    this.#dieByDay(p, "monster_revenge", [`The Monster drags ${p.name} along: eliminated.`, `Il Mostro porta con sé ${p.name}: eliminato.`]);
  }

  /** The Moderator changes a player's status by hand. */
  setStatus(p, status) {
    this.checkpoint();
    if (status === KILLED) {
      if (p.status === OUT) this.restore(p);
      for (const msg of this.kill(p, "manual")) this.log(msg);
    } else if (status === OUT) {
      const msg = [`${p.name} is eliminated.`, `${p.name} è eliminato.`];
      if (this.s.phase === DAY) this.#dieByDay(p, "manual", msg);
      else { this.eliminate(p, "manual"); this.log(msg); }
    } else {
      this.restore(p);
      this.log([`${p.name} is back in play.`, `${p.name} torna in gioco.`]);
    }
  }

  // --------------------------------------------------- morning and alerts

  /** Exact lines to read aloud this morning. */
  announcements() {
    const s = this.s, night = `N${s.number}`;
    const out = s.players.filter((p) => p.status === OUT && (p.out_when === night || (p.cause === "journey" && s.traveler_leaves === s.number)))
      .map((p) => [`${p.name} is out of the game.`, `${p.name} è fuori dal gioco.`]);
    if (!out.length) out.push(["No one died last night.", "Questa notte non è morto nessuno."]);
    const rumours = {
      bardo: { white: ["A White Aura was discovered last night.", "Questa notte è stata scoperta un'Aura Bianca."],
        village: ["A Village Faction was discovered last night.", "Questa notte è stata scoperta una Fazione Villaggio."] },
      oste: { dark: ["A Dark Aura was discovered last night.", "Questa notte è stata scoperta un'Aura Oscura."],
        other: ["A Faction other than Village was discovered last night.", "Questa notte è stata scoperta una Fazione diversa da Villaggio."] },
    };
    for (const [rid, lines] of Object.entries(rumours)) {
      if (!s.possible.includes(rid)) continue;
      // Both the Seer and the Clairvoyant may be in play, each with their own discovery
      const heard = this.holder(rid) ? Object.keys(lines).filter((k) => s.seer_result.includes(k)).map((k) => lines[k]) : [];
      out.push(...(heard.length ? heard : [["No rumors from the tavern.", "Nessuna voce dall'osteria."]]));
    }
    const gravedigger = this.holder("becchino");
    if (gravedigger && !gravedigger.marks.sided_negromante
      && s.players.some((p) => p.status === OUT && p.died_cursed && [night, `D${s.number - 1}`].includes(p.out_when))) {
      out.push(["A Cursed player has been eliminated.", "È stato eliminato un giocatore Maledetto."]);
    }
    if (s.necro_announced === s.number) out.push(["Two Cursed players have been eliminated.", "Sono stati eliminati due giocatori Maledetti."]);
    const left = s.templar_deadline - s.number;
    if (s.templar_deadline && left > 0) {
      out.push([`The Templar has left on his crusade: ${left} day(s) to go.`, `Il Templare è partito per la sua crociata: giorni che mancano: ${left}.`]);
    }
    return out;
  }

  /** Eliminate everyone these alerts condemn, logging each. */
  #massacre(condemned, cause, msg) {
    for (const p of this.alive()) {
      if (!condemned(p)) continue;
      this.eliminate(p, cause);
      this.publish([[`${p.name} is out of the game.`, `${p.name} è fuori dal gioco.`]]);
      if (msg) this.log(msg(p.name));
    }
  }

  /**
   * What the Moderator should not miss right now, as
   * {tag, level: "info"/"warn"/"danger", msg, action or null}.
   */
  alerts() {
    const s = this.s, out = [];
    if (s.ended) return [{ tag: "ended", level: "info", msg: ["The game is over.", "La partita è conclusa."], action: null }];
    const add = (key, level, msg, action = null) => {
      const tag = `${key}@${this.when()}`;
      if (!s.dismissed.includes(tag)) out.push({ tag, level, msg, action });
    };
    if (s.phase === DAY) this.#dayAlerts(add);
    else this.#nightAlerts(add);
    const missing = s.selected.filter((r) => this.roles[r]?.kind === "role" && !this.assigned(r)).map((r) => this.roleName(r));
    if (missing.length && s.number > 1) {
      add("missing", "info", [`Roles in the game not yet assigned to anyone: ${missing.map((n) => n[0]).join(", ")}.`,
        `Ruoli in gioco non ancora assegnati a nessuno: ${missing.map((n) => n[1]).join(", ")}.`]);
    }
    const over = s.phase === DAY ? this.gameOver() : null;
    if (over) add("over", "danger", over[0]);
    return out;
  }

  #dayAlerts(add) {
    const s = this.s, n = this.alive().length;
    if (s.selected.includes("appestato")) {
      const sick = this.alive().filter((p) => this.isInfected(p)).length, limit = Math.floor(n / 2);
      if (sick && limit && sick >= limit) {
        add("plague", "danger", [`Infected: ${sick} out of ${n}. Everyone is eliminated except the Undead.`,
          `Contagiati: ${sick} su ${n}. Vengono eliminati tutti tranne i Non Morti.`],
        () => this.#massacre((p) => !this.undead(p), "plague", (x) => [`${x} dies of the plague.`, `${x} muore di peste.`]));
      }
    }
    const drawing = s.players.filter((p) => this.mustDraw(p));
    if (drawing.length) {
      add("draw", "warn", [`They must draw a Spirit card, showing it only to you: ${namesOf(drawing)}.`,
        `Devono pescare una carta Spirito, mostrandola solo a te: ${namesOf(drawing)}.`],
      () => { for (const p of this.s.players) if (this.mustDraw(p)) this.drawSpirit(p); });
    }
    if (this.holder("negromante")) {
      if (s.players.filter((p) => p.status === OUT && p.died_cursed).length >= 2 && !s.necro_announced) {
        add("necro", "warn", ["Two Cursed have been eliminated: announce it. Tomorrow morning, if the Necromancer is still in play, everyone else dies.",
          "Sono stati eliminati due Maledetti: annuncialo. Domani mattina, se il Negromante è ancora in gioco, muoiono tutti gli altri."],
        () => { this.s.necro_announced = this.s.number; this.publish([["Two Cursed players have been eliminated.", "Sono stati eliminati due giocatori Maledetti."]]); });
      }
      if (s.necro_announced && s.number > s.necro_announced) {
        add("massacre", "danger", ["The Necromancer is still in play: all players of any other Faction die.",
          "Il Negromante è ancora in gioco: muoiono tutti i giocatori di altra Fazione."],
        () => this.#massacre((p) => this.faction(p) !== "negromante", "necromancer",
          (x) => [`${x} is killed by the Necromancer.`, `${x} è ucciso dal Negromante.`]));
      }
    }
    if (s.selected.includes("templare") && s.selected.includes("inquisitore")) this.#templarAlerts(add);
    if (s.selected.includes("viaggiatore") && !s.traveler_leaves && this.holder("viaggiatore") && n <= s.traveler_threshold && !s.burned_today) {
      add("traveler", "warn", [`${n} players in play: the Traveler leaves at the end of next night.`,
        `${n} giocatori in gioco: il Viaggiatore parte al termine della prossima notte.`], () => { this.s.traveler_leaves = this.s.number + 1; });
    }
    if (s.no_burn === s.number) {
      add("jester", "info", ["Today no one is burned, whatever the votes. Do not explain why.",
        "Oggi non brucia nessuno, qualunque sia il voto. Non spiegare perché."]);
    }
    if (this.burnedMonster()) {
      add("monster", "warn", ["The Monster was burned: they open their eyes, see who voted for them and point to one of them. Use the button below the votes.",
        "È stato bruciato il Mostro: apre gli occhi, vede chi l'ha votato e ne indica uno. Usa il pulsante sotto i voti."]);
    }
  }

  #templarAlerts(add) {
    const s = this.s, inquisitor = s.players.find((p) => p.first_role === "inquisitore");
    const mystics = () => this.inPlay().filter((p) => this.isMystic(p)).length, k = mystics();
    if (inquisitor?.status === OUT && !s.templar_deadline && this.holder("templare") && inquisitor.out_when !== this.when()) {
      add("templar", "warn", [`The Inquisitor has been eliminated: announce the Templar's countdown of ${k} day(s).`,
        `L'Inquisitore è stato eliminato: annuncia il conto alla rovescia del Templare, ${k} giorni.`],
      k ? () => {
        const days = mystics();
        this.s.templar_deadline = this.s.number + days;
        this.publish([[`The Templar has left on his crusade: ${days} day(s) to go.`, `Il Templare è partito per la sua crociata: giorni che mancano: ${days}.`]]);
      } : null);
    }
    if (!s.templar_deadline || s.number < s.templar_deadline) return;
    if (!k) {
      add("crusade", "info", ["The Templar's countdown is over, with no Mystics in play: nothing happens.",
        "Il conto alla rovescia del Templare è finito senza Mistici in gioco: non accade nulla."]);
      return;
    }
    add("crusade", "danger", ["The Templar's countdown is over and there are still Mystics in play: everyone is eliminated.",
      "Il conto alla rovescia del Templare è finito e ci sono ancora Mistici: vengono eliminati tutti."], () => {
      this.#massacre(() => true, "templar");
      this.log(["The Templar's countdown is over: everyone is eliminated.", "Il conto alla rovescia del Templare è finito: vengono eliminati tutti."]);
    });
  }

  #nightAlerts(add) {
    const s = this.s, wolf = this.attacker();
    if (s.refilled === s.number) {
      add("refill", "info", ["Bring the cards on the table back to three, with a Rest in Peace for each Spirit drawn today.",
        "Riporta a tre le carte al centro del tavolo: un Riposa in Pace per ogni Spirito pescato oggi."]);
    }
    if (s.no_attack === s.number) {
      add("noattack", "info", ["The Werewolves' attacks are cancelled tonight (Madman).", "Questa notte gli attacchi dei Lupi sono annullati (Pazzo)."]);
    }
    if (this.attacksAllowed() === 2) {
      add("double", "info", ["The Werewolves attack twice tonight (Young Wolf).", "Questa notte i Lupi attaccano due volte (Giovane Lupo)."]);
    }
    if (wolf && this.#sickSinceYesterday(wolf)) {
      add("sickwolf", "info", [`${wolf.name}, the strongest Werewolf, is Infected: the first attack is cancelled.`,
        `${wolf.name}, il Lupo più forte, è Contagiato: il primo attacco è annullato.`]);
    }
    for (const msg of this.nightWarnings()) add("possessed", "warn", msg);
  }

  /** The Monster burned today, while they still have to point to someone. */
  burnedMonster() {
    if (this.s.used.includes("monster_revenge")) return null;
    return this.s.players.find((p) => p.first_role === "contadino_mostro" && !this.turned(p) && p.cause === "burned" && p.out_when === this.when()) || null;
  }

  /** Notices of today that still have something to be done, as messages. */
  pending() { return this.alerts().filter((a) => a.action || a.tag.startsWith("monster@")).map((a) => a.msg); }

  // --------------------------------------------------------- end of the game

  /** Close the game, writing in the log how it ended. */
  endGame() {
    const over = this.gameOver();
    this.checkpoint();
    this.s.ended = true;
    if (!over) return;
    this.log(over[0]);
    this.log(["Winners:", "Vincono:"]);
    for (const line of over[1]) this.log([`\u2022 ${line[0]}`, `\u2022 ${line[1]}`]);
  }

  /**
   * Everything about a closed game, to be read together at the end: who wins,
   * who was who, and the Moderator's own log.
   */
  recap() {
    const over = this.gameOver(), s = this.s, end = over ? s.log.findIndex(([, m]) => m[0] === over[0][0]) : -1;
    return {
      message: over ? over[0] : null, winners: over ? over[1] : [],
      players: s.players.map((p) => ({ name: p.name, first: p.first_role, role: p.role, spirit: p.spirit || p.past_spirit, peace: p.peace, out: p.status === ALIVE ? "" : p.out_when, burned: p.cause === "burned",
        marks: Object.keys(MARKS).filter((k) => p.marks[k] && k !== "shield_used" && k !== "protected"), cursed: p.status !== OUT && Boolean(p.role) && this.isCursed(p), romeo: this.isRomeo(p) })),
      log: end < 0 ? s.log : s.log.slice(0, end),
    };
  }

  /** null while the game goes on, otherwise [message, result lines]. Every player in play needs a role. */
  gameOver() {
    const alive = this.alive(), s = this.s;
    if (!s.players.length || alive.some((p) => !p.role)) return null;
    if (!alive.length) return [["The game is over: everyone has been eliminated.", "La partita è finita: sono stati eliminati tutti."], this.#victories(null)];
    const inShadow = alive.filter((p) => this.isShadow(p)), shadow = [...new Set(inShadow.map((p) => this.baseFaction(p)))];
    const others = alive.filter((p) => !inShadow.includes(p));
    const cursed = others.some((p) => this.isCursed(p)), humans = others.filter((p) => HUMAN_FACTIONS.includes(this.baseFaction(p)));
    if (!shadow.length && !cursed) {
      return [["The game is over: no Creature of the Shadow is left.", "La partita è finita: non ci sono più Creature dell'Ombra."], this.#victories("human")];
    }
    if (shadow.length && this.#loversAlive()) {
      const left = [...inShadow, ...humans].map((p) => p.pid);
      if (left.length === new Set(s.lovers).size && s.lovers.every((x) => left.includes(x))) {
        return [["The game is over: only the Lovers are left.", "La partita è finita: restano solo gli Amanti."], this.#victories("lovers")];
      }
    }
    if (shadow.length === 1 && !humans.length && !cursed) {
      return [["The game is over: a single Faction of the Shadow is left.", "La partita è finita: resta una sola Fazione dell'Ombra."], this.#victories(shadow[0])];
    }
    return null;
  }

  #loversAlive() { return Boolean(this.s.lovers) && !this.s.lovers_broken && this.s.lovers.every((x) => this.player(x).status === ALIVE); }

  /** Who wins, one line each. `winner` is "human", "lovers", a Shadow faction or null. */
  #victories(winner) {
    const s = this.s, out = [], alive = this.alive(), shadowWins = SHADOW_FACTIONS.includes(winner);
    const spirit = (p) => p.status === OUT && (p.spirit || p.past_spirit);
    const holding = (...rids) => s.players.filter((p) => this.has(p, ...rids) && !spirit(p));          // a Spirit has lost its role
    const line = (players, rid) => { if (players.length) out.push(this.roleName(rid).map((n) => `${namesOf(players)} (${n})`)); };

    if (winner === "human") this.#humanVictory(out);
    else if (shadowWins) {
      this.#shadowVictory(out, winner);
      if (["lupi_mannari", "lupo_solitario"].includes(winner)) line(holding("traditore"), "traditore");
      if (["vampiro", "nosferatu"].includes(winner)) line(holding("ghoul"), "ghoul");
      line(holding("megera"), "megera");
    } else if (winner !== "lovers") out.push(["No Faction wins.", "Non vince nessuna Fazione."]);

    // From here on, those who win on their own
    if (this.#loversAlive() && (winner === "lovers" || !this.isShadow(this.player(s.lovers[1])))) {
      const pair = namesOf(s.lovers.map((x) => this.player(x)));
      out.push([`The Lovers: ${pair}`, `Gli Amanti: ${pair}`]);
    }
    const angel = this.holder("angelo_custode"), loved = s.players.find((p) => p.marks.beloved);
    if (angel && loved?.status === ALIVE) out.push([`${angel.name} (Guardian Angel)`, `${angel.name} (Angelo Custode)`]);
    if (alive.some((p) => this.has(p, ...FAIR_FOLK))) {
      line(holding("leprecauno"), "leprecauno");
      if (winner === "human") line(holding("sidhe"), "sidhe");
      if (shadowWins) line(holding("goblin"), "goblin");
    }
    if (s.possible.includes("posseduto")) {         // otherwise the Sinner simply follows the Village
      for (const p of holding("peccatore").filter((x) => !this.isRomeo(x))) {
        if (winner === (p.status === ALIVE ? "human" : "posseduto")) out.push([`${p.name} (Sinner)`, `${p.name} (Peccatore)`]);
        else if (winner === "human") out.push([`${p.name} (Sinner) loses: they were eliminated.`, `${p.name} (Peccatore) perde: è stato eliminato.`]);
      }
    }
    for (const p of s.players.filter(spirit)) {
      const card = spirit(p), love = this.loveOf(p), name = this.roleName(card);
      const dark = { spettro: true, fantasma: ["burned", "assassin"].includes(p.cause), presenza: this.naturalDark(p) }[card];
      if (love ? love.status === ALIVE : dark ? shadowWins : winner === "human") {
        out.push(love ? [`${p.name} (${name[0]}), of the Lovers, with ${love.name}`, `${p.name} (${name[1]}), degli Amanti, con ${love.name}`] : [0, 1].map((k) => `${p.name} (${name[k]})`));
      } else out.push([`${p.name} (${name[0]}) loses, whatever their old Faction.`, `${p.name} (${name[1]}) perde, qualunque fosse la sua Fazione.`]);
    }
    for (const p of alive.filter((x) => this.has(x, "viaggiatore"))) out.push([`${p.name} (Traveler)`, `${p.name} (Viaggiatore)`]);
    const label = { madman: ["Madman", "Pazzo"], jester: ["Jester", "Giullare"], traveler: ["Traveler", "Viaggiatore"] };
    for (const [reason, pid] of s.winners) out.push(label[reason].map((n) => `${this.player(pid).name} (${n})`));
    return out;
  }

  #humanVictory(out) {
    const alive = this.alive(), present = new Set(this.s.players.filter((p) => p.role).map((p) => this.baseFaction(p)));
    const crooks = alive.some((p) => this.faction(p) === "criminali"), guards = alive.some((p) => this.has(p, ...GUARDS));
    if (present.has("citta")) out.push(this.factionName("citta"));
    out.push(this.factionName(crooks && !guards ? "criminali" : "villaggio"));
    if (!present.has("inquisizione")) return;
    if (alive.some((p) => this.isMystic(p))) {
      out.push(["The Inquisition loses: there are Mystics in play.", "L'Inquisizione perde: ci sono Mistici in gioco."]);
      return;
    }
    out.push(this.factionName("inquisizione"));
    if (alive.some((p) => this.faction(p) === "inquisizione")) {
      out.push(["Mystics lose, whatever their Faction.", "I Mistici perdono, qualunque sia la loro Fazione."]);
    }
  }

  #shadowVictory(out, winner) {
    out.push(this.factionName(winner));
    if (winner === "lupi_mannari" && this.s.selected.includes("lupo_reietto")) {
      const in_ = (rid) => this.alive().some((p) => p.role === rid);
      if (in_("capo_branco")) {
        out.push(["The Outcast Wolf loses: the Pack Leader is still the strongest.", "Il Lupo Reietto perde: il Capo Branco è ancora il più forte."]);
      } else if (this.pack()[0]?.role === "lupo_reietto") {
        out.push(["The Pack Leader loses: the Outcast Wolf is the strongest.", "Il Capo Branco perde: il Lupo Reietto è il più forte."]);
      }
    }
    if (winner === "posseduto") {
      const past = namesOf(this.s.possessed_past.map((x) => this.player(x)).filter(Boolean));
      out.push(past ? [`Everyone who held the Possessed card wins: ${past}`, `Vincono tutti quelli che hanno avuto la carta Posseduto: ${past}`] : this.factionName("posseduto"));
    }
  }
}
