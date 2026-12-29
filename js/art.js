// The drawings: a symbol for each card, made for this app, and the pictures the
// Moderator adds: from the folder pictures/ beside the app, if there is one, or by
// hand, and then they stay in this browser. They are never saved with a game. With
// the lobby open the players' phones receive small copies, forgotten on leaving.

import { ROLES } from "./data.js";

const c = (x, y, r, full = "") => `<circle cx="${x}" cy="${y}" r="${r}"${full && ' fill="currentColor"'}/>`, eyes = c(9.5, 12, .9, 1) + c(14.5, 12, .9, 1);
const p = (d) => `<path d="${d}"/>`;
const SHIELD = "M12 3l8 3v6q0 6-8 9-8-3-8-9V6z", WOLF = "M4 3l5 4h6l5-4v9l-4 5-4 4-4-4-4-5zM8 11l2.500 1.500M16 11l-2.500 1.500";
const PAW = c(6, 11, 1.8) + c(9.800, 6.500, 1.8) + c(14.200, 6.500, 1.8) + c(18, 11, 1.8) + p("M12 11.500q5.500 4 4.300 7-1.800 2-4.300.7-2.500 1.300-4.300-.7-1.200-3 4.300-7z");
const FORK = p("M12 3v18M7 3v5q0 3 5 3t5-3V3"), MADMAN = p("M12 12q1.500-2 3 0 1 3-2.500 4Q7 16 7.500 11q1-5 6-5 6 1 6 7-1 7-8 7-6 0-8-5");
const JESTER = p("M5 16.500Q6 9 3 8.500q6-5 9 3.500 3-8.500 9-3.500-3 .5-2 8zM5 20h14") + c(3, 10.200, 1) + c(21, 10.200, 1) + c(12, 9.500, 1);

const GLYPHS = {
  veggente: p("M2 12q10-9.500 20 0-10 9.500-20 0z") + c(12, 12, 3),
  sensitiva: p("M3 10q9 8 18 0M6.500 13.500L5 16.500M12 14.500V18M17.500 13.500l1.500 3") + c(12, 6, 1.2),
  mago: p("M4 20L13.500 10.500M17 3l1.200 2.800L21 7l-2.800 1.200L17 11l-1.200-2.800L13 7l2.800-1.200zM7 5v3M5.500 6.500h3M19 15v3M17.500 16.500h3"),
  medium: p("M9 12h6v8H9zM6 20h12M12 12v-2M12 3q3.500 3.500 0 7-3.500-3.500 0-7z"),
  strega: p("M3.500 10h17M5 10q0 9 7 9t7-9M8 18.500L7 21M16 18.500l1 2.500M9 7q-1.500-2 0-4M14 7q-1.500-2 0-4"),
  bardo: c(8, 16, 5) + c(8, 16, 1.4) + p("M11.500 12.500L19 5M17 3.500L20.500 7"),
  oste: p("M5 9h10v11H5zM15 11.500h2.500a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2H15M5 9q-1-3.500 2.500-4 2-2.500 4-1 3.500 0 3.500 5M8.500 12v5M11.500 12v5"),
  appestato: p("M3.500 9q0-5.500 6.500-5.500 5.500 0 6 5.500l5 10.500q-8-1-10-6.500-7.500 1.500-7.500-4z") + c(10, 9, 2),
  guaritore: p("M4.500 11h15q0 6-4.500 8H9q-4.500-2-4.500-8zM8 21.500h8M13 11l4.500-8"),
  guardia: p(`${SHIELD}M12 3v18M4 11h16`), altra_guardia: p(`${SHIELD}M7 9l5 4 5-4`), guardia_corrotta: p(`${SHIELD}M13 3.500L10 9l4 3-3 8.500`),
  monaco: p("M12 6Q8 3 3 4v14q5-1 9 2 4-3 9-2V4q-5-1-9 2zM12 6v14"),
  eremita: p("M8 9h8l1.500 10h-11zM6 19h12M9 9V7h6v2M12 7V3.500M10 3.500h4M12 11.500q2.500 2.500 0 5-2.500-2.500 0-5z"),
  contadino_eroe: FORK, contadino_mostro: FORK, contadino_discendente_lupi: FORK,
  bracconiere: p("M3 17Q12-1 21 17zM6.500 17l1.300-4 1.700 4M10.500 17l1.500-5 1.500 5M14.500 17l1.700-4 1.300 4M12 17v4"),
  cacciatore_di_vampiri: p("M5 3h3l1 11-2.500 7L4 14zM14 5h7v5h-7zM17.500 10v11"),
  cacciatore: p("M5 4q14 1 15 15zM4 20L16.500 7.500M12 7.500h4.500V12"),
  becchino: p("M12 3v10M9 3h6M8 13h8v3q0 3-4 5-4-2-4-5z"),
  prete: p("M10.300 3h3.400v5H19v3.500h-5.300V21h-3.400v-9.500H5V8h5.300z"),
  cappuccetto_rosso: p("M12 3Q4 6 4 20h16Q20 6 12 3zM12 8.500q-4 2-4 6.500 4 3 8 0 0-4.500-4-6.500z"),
  nonna: c(7, 13.500, 3.5) + c(17, 13.500, 3.5) + p("M10.500 13q1.500-1.500 3 0M3.500 12.500L5.500 6M20.500 12.500L18.500 6"),
  peccatore: p("M12 8Q5 4 4 12q0 7 5 9 1.500.5 3-.5 1.500 1 3 .5 5-2 5-9-1-8-8-4zM12 8q0-3 3-5"),
  boia: p("M12 3v18.500M12 6q-4-.5-7-3-1.500 5.500 0 11 3-2.500 7-3M12 6q4-.5 7-3 1.500 5.500 0 11-3-2.500-7-3"),
  inquisitore: p("M12 3q6 6 6 11.500a6 6 0 0 1-12 0q0-3 2-5 .5 2 2 2.500Q9.500 7 12 3z"),
  templare: p("M6 4h12v9q0 5-6 8-6-3-6-8zM6 10h12M12 10v11M9 14v3M15 14v3"),
  bocca_di_rosa: p("M12 12Q7 12 7 6l3 1.500L12 3l2 4.500L17 6q0 6-5 6zM12 12v9.500M12 18.500q4 .5 5.500-4-4.500 0-5.500 4z"),
  borgomastro: c(8, 8, 4.5) + p("M11.200 11.200L20.500 20.500M17 17l2.500-2.500M14 14l2-2"),
  mercante: p("M9.500 7.500Q3 12 3 16.500 3 21 12 21t9-4.500q0-4.500-6.500-9zM8 3h8l-1.500 4.500h-5zM12 11.500v6"),
  oratore: p("M4 4.500h16v11.500h-9l-5 4.500V16H4zM8 8.500h8M8 12h5"),
  azzeccagarbugli: p("M12 3.500V20M8 20h8M5 7h14M5 7l-3 6.500h6zM19 7l-3 6.500h6z"),
  assassino: p("M12 2.500l2.500 4-1 8.500h-3l-1-8.500zM8 15h8M12 15v6"),
  capo_gilda: p("M4 18.500h16L21 7l-5 4-4-7-4 7-5-4z"),
  ladra: p("M6 11h12v9.500H6zM8 11V7.500a4 4 0 0 1 7.500-2M12 14.500v2.500"),
  spia: p("M12 3.500a4.700 4.700 0 0 1 2.600 8.600L17 20.500H7l2.400-8.400A4.700 4.700 0 0 1 12 3.500z"),
  angelo_custode: p("M12 8v12M12 9.500Q9 3 2 4q0 5 3 7 0 3 3 4 1 2 4 2M12 9.500Q15 3 22 4q0 5-3 7 0 3-3 4-1 2-4 2"),
  giulietta: p("M12 20.500Q3 14 3 8.700A4.500 4.500 0 0 1 12 7.500a4.500 4.500 0 0 1 9 1.200q0 5.300-9 11.800z"),
  leprecauno: c(12, 6.500, 3.4) + c(7.300, 12.300, 3.4) + c(16.700, 12.300, 3.4) + p("M12 11q0 6-3 10"),
  goblin: p("M7 8q5-5 10 0l5-2q-1 6-5 7-2 6-5 7.500-3-1.500-5-7.500-4-1-5-7zM9 11l2 1.200M15 11l-2 1.200M10.500 16.500h3"),
  sidhe: p("M5 20Q3 5 20.500 4 21 20 7 17.500M4 21.500L14.500 9.500"),
  capo_branco: p(`${WOLF}M10 17l1 1.500h2l1-1.500`), lupo_reietto: p(`${WOLF}M3 21L21 6`),
  lupo_del_branco: PAW, lupo: p("M6 3q3.500 9-1 18M12 3q3.500 9-1 18M18 3q3.500 9-1 18"),
  giovane_lupo: p("M5 4l4 3h6l4-3v9q-1 6-7 8-6-2-7-8zM11 16h2") + eyes,
  lupo_solitario: p("M14.500 3a9 9 0 1 0 6.500 12.500A8.500 8.500 0 0 1 14.500 3z"),
  vampiro: p("M12 8.500L10.500 6v3Q7 5 2 7q3 2.500 3 6 2-1 3.500 1 1.500 0 3.500 4 2-4 3.500-4 1.500-2 3.500-1 0-3.500 3-6-5-2-8.500 2V6z"),
  nosferatu: p("M2.500 8q9.500 5 19 0-1 9-9.500 9.500Q3.500 17 2.500 8zM7 10.300l1.500 5 2-4.500M13.500 10.800l2 4.500 1.500-5"),
  ghoul: p("M8 14l6-6M10 16l6-6") + c(6.200, 15.300, 2.2) + c(8.700, 17.800, 2.2) + c(15.300, 6.200, 2.2) + c(17.800, 8.700, 2.2),
  negromante: p("M5 11a7 7 0 0 1 14 0v4l-3 1.500V20H8v-3.500L5 15zM12 14v1.500M10.700 20v-2M13.300 20v-2") + c(9.300, 11.500, 1.5, 1) + c(14.700, 11.500, 1.5, 1),
  posseduto: p("M4.500 3q0 5 3.500 6-2 8 4 12 6-4 4-12 3.500-1 3.500-6M8 9q4-2 8 0M9.500 13l2 1M14.500 13l-2 1"),
  megera: p("M20.500 3L13 11M10.500 10l4 4Q12 21 4 20.500 3 13 10.500 10zM4 20.500l5-5.500M7.500 20l3.500-3"),
  giullare: JESTER, altro_giullare: JESTER, pazzo: MADMAN, altro_pazzo: MADMAN,
  traditore: p("M17 5Q8 2 7.500 7q0 4 5 4.500T17.500 16q0 6-11.500 4M20 6.500l1.500 1.500M20 6.500h2") + c(18.300, 5.500, 1.6),
  viaggiatore: c(12, 12, 9) + p("M15.800 8.200l-2.300 5.300-5.300 2.300 2.300-5.300z"),
  amuleto: p("M5 3q0 8 7 8t7-8") + c(12, 16, 5) + c(12, 16, 1.7),
  spada: p("M20.500 3.500l-1 4L9 18l-3-3L16.500 4.500zM4 13l7 7M6.500 17.500L3 21"),
  velo_del_destino: p("M3.500 4h17M5 4q1 9-1 16.500 4-.5 4.500-4Q9 20 12 20t3.500-3.500q.5 3.500 4.500 4Q18 13 19 4M10 4q0 6-1.500 12.500M14 4q0 6 1.500 12.500"),
  fantasma: p("M5 21V11a7 7 0 0 1 14 0v10l-2.500-2-2.250 2L12 19l-2.250 2-2.250-2z") + eyes,
  presenza: c(12, 12, 2.5) + p("M12 6.500a5.500 5.500 0 0 1 5.500 5.500M12 17.500A5.500 5.500 0 0 1 6.500 12M12 2.500a9.500 9.500 0 0 1 9.500 9.500M12 21.500A9.500 9.500 0 0 1 2.500 12"),
  spettro: p("M7 21.500L16 4Q8 1 3 8.500q7-3 11.200-1M9 13.500l3.500 1.800"),
  pace: p("M6 21V10a6 6 0 0 1 12 0v11M4 21h16M12 8.500v6M9.800 10.800h4.400"),
  contadino: FORK,                      // a Peasant who does not know which
  night: p("M14.500 3a9 9 0 1 0 6.500 12.500A8.500 8.500 0 0 1 14.500 3z"),
};
/** The symbol standing for a whole faction. */
const FACTION = { villaggio: "contadino_eroe", citta: "borgomastro", criminali: "assassino", amanti: "giulietta", creature_piccolo_popolo: "leprecauno", inquisizione: "inquisitore",
  lupi_mannari: "capo_branco", lupo_solitario: "lupo_solitario", vampiro: "vampiro", nosferatu: "nosferatu", negromante: "negromante", posseduto: "posseduto", nessuna: "viaggiatore", spirit: "fantasma", talisman: "amuleto" };
const SHADOW = ["lupi_mannari", "lupo_solitario", "vampiro", "nosferatu", "negromante", "posseduto"];

export const drawn = Object.keys(GLYPHS);
export const pictures = {};             // id of the card -> address of the picture added for it
export const stamps = {};               // id of the card -> a number that changes with its picture

/** The symbol of a card, or its picture. Purely decorative: the name is always beside it. */
const drawing = (inside, cls, shadow) => `<span class="emb ${cls}${shadow ? " sh" : ""}" aria-hidden="true">${inside}</span>`;
const glyph = (key) => `<svg viewBox="0 0 24 24">${GLYPHS[key] || GLYPHS.viaggiatore}</svg>`;
export const emblem = (id, cls = "") => drawing(pictures[id] ? `<img src="${pictures[id]}" alt="">` : glyph(id), cls, SHADOW.includes(ROLES[id]?.faction));
/** A whole faction (or the Spirits, or the Talismans) always has its symbol, even when its only role has a picture. */
export const factionEmblem = (id) => drawing(glyph(FACTION[id]), "", SHADOW.includes(id));

/** The landscape behind the number of the night or of the day: woods under the moon, or roofs against the sun. */
export const scene = (day) => {
  const [far, near] = day
    ? ["M0 34V20l34-12 30 9 40-15 46 17 40-9 50 6v18z", "M0 34v-5h22V17l11-9 11 9v12h40V20l9-8 9 8v9h24V12l6-12 6 12v17h40V16l12-10 12 10v13h38v5z"]
    : ["M0 34V16l40-12 44 13 50-15 46 16 60-2v18z", "M0 34v-6l9-1 6-15 6 15 9 1 7-22 7 22h22l5-13 5 13 12-1 8-24 8 24 11 1 6-17 6 17h26l7-20 7 20 9 1 5-12 5 12 24-1 9-21 9 21 2 1v6z"];
  const strip = (id, d) => `<pattern id="${id}" width="240" height="34" patternUnits="userSpaceOnUse"><path class="${id}" d="${d}M0 28.500h240V34H0z"/></pattern>`;
  return `<svg class="scene" aria-hidden="true"><defs>${strip("s2", far)}${strip("s3", near)}</defs><circle class="s1" cx="41%" cy="${day ? "62%" : "36%"}" r="${day ? 17 : 12}"/><svg y="100%" overflow="visible"><g transform="translate(-60 -44)"><rect width="3000" height="34" fill="url(#s2)"/></g><rect y="-10" x="-60" width="3000" height="10" class="s2"/><g transform="translate(0 -34)"><rect width="3000" height="34" fill="url(#s3)"/></g></svg></svg>`;
};

// ------------------------------------------------- pictures added by hand

const PICTURE = /\.(jpe?g|png|webp|avif|gif)$/i;
const SIZE = 720, SMALL = 340;           // the longest side: here, and on the players' phones
let db = null;
const wait = (ask) => new Promise((resolve, reject) => { ask.onsuccess = () => resolve(ask.result); ask.onerror = () => reject(ask.error); });
async function box(mode) {
  if (!db) {
    const ask = indexedDB.open(`pictures ${location.pathname.replace(/[^/]*$/, "")}`);      // each copy of the app has its own
    ask.onupgradeneeded = () => ask.result.createObjectStore("cards");
    db = await wait(ask);
  }
  return db.transaction("cards", mode).objectStore("cards");
}
// Where a picture comes from: added by hand, or else found in the folder pictures/ unless it was taken away
export const folder = {};               // id of the card -> { url, stamp }
export const byHand = {};               // id of the card -> true
const away = new Set();                 // cards that keep their symbol although the folder has a picture
export const takenAway = () => [...away].filter((id) => folder[id] || pictures[LIKE[id]]);
const LIKE = { lupo: "lupo_del_branco" };              // without a picture of its own, it uses the one of the other
const show = (id, kept) => {
  if (byHand[id]) URL.revokeObjectURL(pictures[id]);
  for (const x of [pictures, stamps, byHand]) delete x[id];
  if (kept === false) away.add(id); else away.delete(id);
  if (kept) { pictures[id] = URL.createObjectURL(kept); stamps[id] = kept.size; byHand[id] = true; }
  else if (kept !== false && folder[id]) { pictures[id] = folder[id].url; stamps[id] = folder[id].stamp; }
  for (const [one, other] of Object.entries(LIKE)) {
    if (byHand[one] || folder[one]) continue;
    if (pictures[other] && !away.has(one)) { pictures[one] = pictures[other]; stamps[one] = stamps[other]; } else { delete pictures[one]; delete stamps[one]; }
  }
};

/**
 * What is in the folder: as the server lists it, if it does (`python3 -m http.server`),
 * or else as written in pictures/list.txt, one name on each line (GitHub Pages lists nothing).
 */
async function readFolder() {
  const place = new URL("../pictures/", import.meta.url);
  const read = async (path) => { try { const answer = await fetch(new URL(path, place)); return answer.ok ? await answer.text() : ""; } catch { return ""; } };
  const listed = [...new DOMParser().parseFromString(await read("./"), "text/html").querySelectorAll("a[href]")].map((a) => new URL(a.getAttribute("href"), place)).filter((url) => url.href.startsWith(place.href));
  let names = listed.map((url) => decodeURIComponent(url.pathname.split("/").pop())).filter((name) => PICTURE.test(name));
  if (!names.length) names = (await read("list.txt")).split("\n").map((name) => name.trim()).filter((name) => PICTURE.test(name));
  for (const name of names) {
    const stamp = [...name].reduce((sum, x) => (sum * 31 + x.codePointAt(0)) % 1e9, 7);
    for (const id of cardsFor(name)) folder[id] = { url: new URL(encodeURIComponent(name), place).href, stamp };
  }
  for (const id of Object.keys(folder)) show(id);
}

export async function loadPictures() {
  await readFolder();
  try {
    const cards = await box("readonly"), [ids, blobs] = await Promise.all([wait(cards.getAllKeys()), wait(cards.getAll())]);
    ids.forEach((id, i) => { if (id in ROLES) show(id, blobs[i]); });
  } catch { /* this browser keeps nothing: only the symbols */ }
}
async function shrink(file, size) {
  const image = await createImageBitmap(file), k = Math.min(1, size / Math.max(image.width, image.height)), canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * k);
  canvas.height = Math.round(image.height * k);
  canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}
const copies = {};
/** A small copy of a picture, as text, for the players' phones; empty if it cannot be made. */
export async function smallCopy(id) {
  const stamp = stamps[id];
  if (copies[id]?.stamp !== stamp) {
    let data = "";
    try { data = (await shrink(await (await fetch(pictures[id])).blob(), SMALL)).toDataURL("image/jpeg", .75); } catch { /* taken away meanwhile */ }
    copies[id] = { stamp, data };
  }
  return copies[id].data;
}
/** Add a picture by hand; with null go back to what there was before it, with false to the symbol. */
export async function setPicture(id, file) {
  let blob = file === false && (folder[id] || LIKE[id]) ? false : null;
  if (file) blob = await new Promise((done, no) => { shrink(file, SIZE).then((canvas) => canvas.toBlob(done, "image/jpeg", .85), no); });
  const cards = await box("readwrite");
  await wait(blob === null ? cards.delete(id) : cards.put(blob, id));
  show(id, blob);
}

/** The pictures inside a zip, as files. */
export async function unzip(file) {
  const bytes = new Uint8Array(await file.arrayBuffer()), view = new DataView(bytes.buffer), out = [];
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error("not a zip");
  for (let i = 0, at = view.getUint32(end + 16, true); i < view.getUint16(end + 10, true); i++) {
    const method = view.getUint16(at + 10, true), size = view.getUint32(at + 20, true), long = view.getUint16(at + 28, true), start = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + long)), from = start + 30 + view.getUint16(start + 26, true) + view.getUint16(start + 28, true);
    at += 46 + long + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    if (!PICTURE.test(name) || /(^|\/)(__MACOSX|\.)/.test(name)) continue;
    let content = new Blob([bytes.subarray(from, from + size)]);
    if (method === 8) content = await new Response(content.stream().pipeThrough(new DecompressionStream("deflate-raw"))).blob();
    else if (method) continue;
    out.push(new File([content], name.split("/").pop()));
  }
  return out;
}

const bare = (x) => x.toLowerCase().normalize("NFD").replace(/[^a-z]/g, "");
const noArticle = (x) => bare(x.trim().replace(/^(il|lo|la|the|l)[\s_'\u2019-]+/i, ""));
/** Which cards a file is for, going by its name in either language ("La Spia.jpg", "wolf-pup.png"). */
export function cardsFor(fileName) {
  const name = fileName.replace(/\.\w+$/, ""), keys = [bare(name), noArticle(name)];
  return Object.keys(ROLES).filter((id) => [id, ...ROLES[id].name, ...(ROLES[id].group_name || [])].some((x) => keys.includes(noArticle(x)) || keys.includes(bare(x))));
}
