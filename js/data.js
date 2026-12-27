// The texts and the cards, from the files in data/. Every text is a pair
// [english, italian].

const load = async (name) => {
  const answer = await fetch(new URL(`../data/${name}.json`, import.meta.url));
  if (!answer.ok) throw new Error(`${name}.json: ${answer.status}`);
  return answer.json();
};
const [roles, factions, texts, calls, reminders, glossary] = await Promise.all(
  ["roles", "factions", "texts", "calls", "reminders", "glossary"].map(load));

export const ROLES = roles;             // id -> card. `kind` is role, spirit or talisman
export const FACTIONS = factions;       // in the order in which they are shown
export const D = { texts, calls, reminders, glossary };

export const allIds = Object.keys(ROLES);
export const kind = (rid) => ROLES[rid]?.kind || "role";

/** Chosen in a new setup. */
export const DEFAULT_ROLES = ["veggente", "capo_branco"];
/** Cards that normally replace one another: chance never draws them together. */
export const NEVER_TOGETHER = [["veggente", "sensitiva"]];

/**
 * The calls or reminders that matter with these roles: at least one in
 * `roles` (or `always`), at least one in `with` if given, none in `unless`.
 */
export const stepsFor = (steps, ids) => {
  const any = (list) => (list || []).some((r) => ids.includes(r));
  return steps.filter((s) => (s.always || any(s.roles)) && (!s.with || any(s.with)) && !any(s.unless));
};

/**
 * The text of a call or reminder, as [[is it something to do?, text], ...].
 * Its parts may depend on what the players know to be `possible` (roles, all,
 * unless: the only conditions allowed for lines read aloud, or players could
 * infer the roster) or on what is really in the game (in_game, in_game_all,
 * not_in_game: only for private instructions).
 */
export function composeText(step, possible, selected, lang) {
  const chunks = [];
  for (const part of step.parts || [{ text: step.note || step.script || "" }]) {
    const holds = [[possible, "roles", "all", "unless"], [selected, "in_game", "in_game_all", "not_in_game"]].every(([ids, any, all, none]) =>
      (!part[any]?.length || part[any].some((r) => ids.includes(r))) && (part[all] || []).every((r) => ids.includes(r))
      && !(part[none] || []).some((r) => ids.includes(r)));
    let text = holds ? part.text?.[lang] : "";
    if (!text) continue;
    if (part.count) {                   // {n} and {names}: how many of these are really in the game, and which
      const pool = part.count === "mystical" ? allIds.filter((r) => ROLES[r].mystical && kind(r) === "role") : part.count;
      const names = pool.filter((r) => selected.includes(r)).map((r) => ROLES[r].name[lang]);
      text = text.replaceAll("{n}", names.length).replaceAll("{names}", names.join(", ") || ["none", "nessuno"][lang]);
    }
    const action = Boolean(part.action), last = chunks.at(-1);
    if (last?.[0] === action) last[1] += ` ${text}`; else chunks.push([action, text]);
  }
  return chunks;
}
