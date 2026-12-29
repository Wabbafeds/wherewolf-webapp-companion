// Small building blocks of the interface: notices, windows, icons.

import { S, tr } from "./state.js";
import { isOpen } from "./lobby.js";

export const $ = (id) => document.getElementById(id);
export const esc = (x) => String(x ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const plain = (x) => String(x ?? "").replace(/[<>&]/g, "").trim();
export let sheet = null;       // what the open bottom sheet draws, redrawn along with the page

let toastTimer;
export function toast(text, undo = false) {
  $("toast").innerHTML = `<span>${esc(text)}</span>${undo ? `<button data-a="undo">${esc(tr("live_undo"))}</button>` : ""}`;
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $("toast").hidden = true; }, 4000);
}

/** A window with some buttons; resolves to the key of the one pressed ("no" if closed). */
export function dialog({ text = "", html = "", buttons, ready }) {
  return new Promise((resolve) => {
    const d = document.createElement("dialog");
    d.innerHTML = (text ? `<p class="text">${esc(text)}</p>` : "") + html
      + `<div class="ends">${buttons.map(([k, label, cls]) => `<button data-end="${k}" class="${cls || ""}">${esc(label)}</button>`).join("")}</div>`;
    d.addEventListener("click", (e) => { const b = e.target.closest("[data-end]"); if (b) d.close(b.dataset.end); });
    d.addEventListener("close", () => { const v = d.returnValue || "no"; const f = ready?.(d, v); d.remove(); resolve(f === undefined ? v : f); });
    document.body.append(d);
    d.showModal();
    d.querySelector("input")?.select?.();
  });
}
export const ask = async (text) => await dialog({ text, buttons: [["no", tr("w_no")], ["yes", tr("w_yes"), "main"]] }) === "yes";
export const tell = (text) => dialog({ text, buttons: [["ok", tr("w_ok"), "main"]] });
export function askText(label, value) {
  const p = dialog({ html: `<label class="stack"><span>${esc(label)}</span><input id="asked" value="${esc(value)}" maxlength="80" enterkeyhint="done"></label>`,
    buttons: [["no", tr("w_cancel")], ["ok", tr("w_save"), "main"]],
    ready: (d, v) => v === "ok" ? plain(d.querySelector("input").value) : "" });
  $("asked").addEventListener("keydown", (e) => { if (e.key === "Enter") e.target.closest("dialog").close("ok"); });
  return p;
}
export function askMany(title, options, okLabel) {
  return dialog({ html: `<h3>${esc(title)}</h3><div class="opts">${options.map(([v, label]) =>
    `<label><input type="checkbox" value="${esc(v)}"> ${esc(label)}</label>`).join("")}</div>`,
    buttons: [["no", tr("w_cancel")], ["ok", okLabel, "main"]],
    ready: (d, v) => v === "ok" ? [...d.querySelectorAll("input:checked")].map((x) => x.value) : null });
}
export function askOne(title, options) {
  return dialog({ html: `<h3>${esc(title)}</h3><div class="stack" style="margin-top:12px">${options.map(([v, label]) =>
    `<button data-end="${esc(v)}">${esc(label)}</button>`).join("")}</div>`, buttons: [["no", tr("w_cancel")]] });
}

export function openSheet(draw) {
  const d = document.createElement("dialog");
  sheet = { d, draw };
  d.addEventListener("click", (e) => { if (e.target === d) d.close(); });
  d.addEventListener("close", () => { d.remove(); if (sheet?.d === d) sheet = null; });
  document.body.append(d);
  d.innerHTML = draw();
  d.showModal();
}
export const closeSheet = () => sheet?.d.close();

export function cover() {
  const box = $("over");
  box.innerHTML = `<p style="font-size:18px;color:#b9b4cf">${esc(tr("w_cover_text"))}</p>`;
  box.hidden = false;
  box.onclick = () => { box.hidden = true; box.innerHTML = ""; box.onclick = null; };
}

const HOLD = 1000;
/** Something for the players to look at, full screen. Only a long press closes it: a stray tap must not show them the game. */
export function holdScreen(html) {
  const box = $("over");
  let timer = 0;
  const end = () => {
    clearTimeout(timer);
    box.hidden = true;
    box.innerHTML = "";
    document.exitFullscreen?.().catch(() => {});
  };
  box.onclick = null;
  box.innerHTML = `<div class="reveal">${html}<button class="hold">${esc(tr("monk_hold"))}</button></div>`;
  const hold = box.querySelector(".hold"), stop = () => { clearTimeout(timer); hold.classList.remove("on"); };
  hold.onpointerdown = () => { stop(); hold.classList.add("on"); timer = setTimeout(end, HOLD); };
  hold.onpointerup = hold.onpointerleave = hold.onpointercancel = stop;
  hold.oncontextmenu = (e) => e.preventDefault();
  hold.onclick = (e) => { if (!e.detail) end(); };                // from the keyboard
  box.hidden = false;
  box.scrollTop = 0;
  document.documentElement.requestFullscreen?.().catch(() => {});
}

let lock = null;
export async function stayAwake() {
  const want = S.view === "live" && (S.game || isOpen()) && document.visibilityState === "visible";
  try {
    if (want && !lock) { lock = await navigator.wakeLock?.request("screen"); lock?.addEventListener("release", () => { lock = null; }); }
    else if (!want && lock) await lock.release();
  } catch { lock = null; }
}
document.addEventListener("visibilitychange", stayAwake);

export const ICON = {
  setup: '<svg viewBox="0 0 24 24"><path d="M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2"/></svg>',
  live: '<svg viewBox="0 0 24 24"><path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.500 10.500z"/></svg>',
  docs: '<svg viewBox="0 0 24 24"><path d="M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h7"/></svg>',
  archive: '<svg viewBox="0 0 24 24"><path d="M3 7l2-3h5l2 3h9v13H3zM3 11h18"/></svg>',
  hide: '<svg viewBox="0 0 24 24"><path d="M3 3l18 18M10 5.300A9.500 9.500 0 0 1 21 12a14 14 0 0 1-2.500 3.300M6.500 7A14 14 0 0 0 3 12a9.500 9.500 0 0 0 13 5M10 10a3 3 0 0 0 4 4"/></svg>',
  ban: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.500"/><path d="M6 6l12 12"/></svg>',
  phone: '<svg viewBox="0 0 24 24"><path d="M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2"/></svg>',
  save: '<svg viewBox="0 0 24 24"><path d="M12 4v11M7 10.500l5 5 5-5M4 19.500h16"/></svg>',
  replay: '<svg viewBox="0 0 24 24"><path d="M19.500 12a7.500 7.500 0 1 1-2.500-5.600M17.500 3v4h-4"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/></svg>',
  image: '<svg viewBox="0 0 24 24"><path d="M4 5h16v14H4zM4 16l5-5 4 4 2.500-2.500L20 17"/><circle cx="15.500" cy="9" r="1.300"/></svg>',
  grip: '<svg viewBox="0 0 24 24"><path d="M5 8.500h14M5 12h14M5 15.500h14"/></svg>',
  undo: '<svg viewBox="0 0 24 24"><path d="M8 5L4 9l4 4M4 9h10a6 6 0 0 1 0 12h-4"/></svg>',
  edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4"/></svg>',
  more: '<svg viewBox="0 0 24 24"><path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/></svg>',
};
