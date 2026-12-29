// The files fit together: nothing missing offline, no text or role that does not exist.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import * as rules from "../js/rules.js";

const root = new URL("../", import.meta.url);
const text = (path) => readFileSync(new URL(path, root), "utf8"), json = (name) => JSON.parse(text(`data/${name}.json`));
const files = (dir) => readdirSync(new URL(dir, root)).filter((f) => !f.startsWith(".")).map((f) => dir + f);
const code = files("js/").map(text).join("\n");
const roles = json("roles"), factions = json("factions"), calls = json("calls"), texts = json("texts");

test("sw.js lists every file of the app", () => {
  const listed = [...text("sw.js").match(/const FILES = \[(.*?)\];/s)[1].matchAll(/"(.*?)"/g)].map((m) => m[1]);
  const real = ["./", "join.html", "style.css", "manifest.webmanifest", ...["js/", "lib/", "data/", "icons/"].flatMap(files)];
  assert.deepEqual([...listed].sort(), real.sort());
});

test("the page and the manifest point to files that exist", () => {
  const links = [...(text("index.html") + text("join.html")).matchAll(/(?:href|src)="([^"]+)"/g)].map((m) => m[1]);
  for (const path of [...links, ...JSON.parse(text("manifest.webmanifest")).icons.map((i) => i.src)]) assert.ok(existsSync(new URL(path, root)), path);
});

test("every text used by the app exists, in both languages", () => {
  for (const [, key] of code.matchAll(/\btr\("(\w+)"/g)) assert.ok(key in texts || key.endsWith("_"), key);
  for (const [key, pair] of Object.entries(texts)) assert.ok(pair.length === 2 && pair.every(Boolean), key);
  for (const mark of Object.keys(rules.MARKS)) assert.ok(`mark_${mark}` in texts, mark);
});

test("pictures/list.txt names the pictures that are there", () => {
  const names = (list) => list.filter((x) => /\.(jpe?g|png|webp|avif|gif)$/i.test(x)).sort();
  assert.deepEqual(names(text("pictures/list.txt").split("\n").map((x) => x.trim())), names(readdirSync(new URL("pictures/", root))), "run: command ls pictures > pictures/list.txt");
});

test("every card has its symbol", () => {
  const art = text("js/art.js");
  for (const rid of Object.keys(roles)) assert.match(art, new RegExp(`\\b${rid}: `), rid);
});

test("roles, factions and calls refer to one another correctly", () => {
  for (const [rid, r] of Object.entries(roles)) {
    assert.ok(["role", "spirit", "talisman"].includes(r.kind), rid);
    assert.equal(r.name.length, 2, rid);
    if (r.kind === "role") assert.ok(r.faction in factions, rid);
  }
  for (const f of Object.values(factions)) for (const g of f.groups || []) for (const r of g.roles) assert.ok(r in roles, r);
  const ids = (x) => ["roles", "also", "with", "unless", "all", "in_game", "in_game_all", "not_in_game"].flatMap((k) => Array.isArray(x[k]) ? x[k] : []);
  for (const step of [...Object.values(calls), ...Object.values(json("reminders"))].flat()) {
    for (const r of [step, ...(step.parts || [])].flatMap(ids)) assert.ok(r in roles, `${step.id}: ${r}`);
  }
  const known = new Set([...calls.first_night, ...calls.every_night].map((c) => c.id));
  for (const [id, [acting]] of Object.entries(rules.ACTIONS)) {
    assert.ok(known.has(id), id);
    for (const r of acting) assert.ok(r in roles, r);
  }
});

test("only what is done, never what is said, tells who is really in the game", () => {
  for (const step of [...calls.first_night, ...calls.every_night]) {
    for (const p of step.parts || []) if (p.in_game || p.in_game_all || p.not_in_game || p.count) assert.ok(p.action, `${step.id}: ${p.text[0]}`);
  }
});
