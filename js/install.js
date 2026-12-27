// Installing the app, using it offline, and new versions.

import { tr } from "./state.js";
import { $, closeSheet, esc } from "./ui.js";

export const isApple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const installed = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

let offer = null;             // the browser's own proposal to install, kept for the menu
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); offer = e; });
addEventListener("appinstalled", () => { offer = null; });

export async function install() {
  closeSheet();
  await offer?.prompt();
  offer = null;
}

/** In the menu: a button where the browser can install by itself, otherwise how to do it. */
export function installHtml() {
  if (installed()) return "";
  if (offer) return `<button data-a="install">${esc(tr("w_install"))}</button>`;
  return `<p class="hint">${esc(tr(isApple ? "w_install_ios" : "w_install_how"))}</p>`;
}

function newVersion() {
  $("update").innerHTML = `<span>${esc(tr("w_update"))}</span><button data-a="reload">${esc(tr("w_update_go"))}</button><button class="sq bare" data-a="later" aria-label="${esc(tr("w_close"))}">\u2715</button>`;
  $("update").hidden = false;
}

/** The service worker (sw.js) keeps the app in the browser and looks for changes whenever it is opened. */
export async function startOffline() {
  if (!("serviceWorker" in navigator)) return;
  const sw = navigator.serviceWorker, before = sw.controller;
  sw.addEventListener("message", (e) => { if (e.data === "updated") newVersion(); });
  try {
    await sw.register("./sw.js", { updateViaCache: "none" });
    const look = () => sw.controller?.postMessage("check");
    if (before) look();
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") look(); });
  } catch (e) { console.warn("offline use not available", e); }
}
