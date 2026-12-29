// Keeps the whole app in the browser, so that it opens without internet.
//
// The app always starts from its saved copy. Each time it is opened, the page
// asks for a "check": if anything online has changed, the new version is saved
// beside the current one and the page is told. It takes over, all at once,
// the next time the app is opened or reloaded.
//
// So publishing a change needs nothing here, unless a file is added, renamed
// or removed: then update this list (the tests check it). The pictures of the
// roles are not here: they are taken from pictures/list.txt.

const FILES = [
  "./", "join.html", "style.css", "manifest.webmanifest",
  "js/app.js", "js/archive.js", "js/art.js", "js/data.js", "js/drag.js", "js/fresh.js", "js/guest.js", "js/install.js", "js/live.js", "js/lobby.js", "js/net.js", "js/papers.js", "js/pdf.js",
  "js/players.js", "js/rules.js", "js/saves.js", "js/setup.js", "js/state.js", "js/ui.js",
  "lib/peerjs.min.js", "lib/uqr.js",
  "data/calls.json", "data/factions.json", "data/glossary.json", "data/reminders.json", "data/roles.json", "data/texts.json",
  "icons/icon.svg", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png", "icons/apple-touch-icon.png",
];
const scope = self.registration.scope, site = new URL(scope).pathname.split("/").filter(Boolean).pop() || "";
const LIVE = `wherewolf${["", "wherewolf-webapp-companion"].includes(site) ? "" : `-${site}`}`, NEXT = `${LIVE}-next`;      // the version in use, and the one that will replace it; other copies on the same account have their own
const urls = FILES.map((f) => new URL(f, scope).href);
const DONE = new URL("complete", scope).href;             // saved last: without it, that version is not whole

const whole = (name) => caches.match(DONE, { cacheName: name });

/** Every file as it is online now, as [address, type, content]. */
const download = async () => [...await Promise.all(urls.map(async (url) => {
  const answer = await fetch(url, { cache: "no-cache" });
  if (!answer.ok || answer.redirected) throw new Error(`${url}: ${answer.status}`);
  return [url, answer.headers.get("Content-Type") || "", await answer.arrayBuffer()];
})), ...await pictures()];

/** The pictures named in pictures/list.txt, with the list. One that is missing does not stop the others. */
async function pictures() {
  const get = async (path) => {
    const url = new URL(`pictures/${encodeURIComponent(path)}`, scope).href, answer = await fetch(url, { cache: "no-cache" });
    return answer.ok ? [url, answer.headers.get("Content-Type") || "", await answer.arrayBuffer()] : null;
  };
  const list = await get("list.txt");
  if (!list) return [];
  const names = new Set(new TextDecoder().decode(list[2]).split("\n").map((x) => x.trim()).filter((x) => /\.(jpe?g|png|webp|avif|gif)$/i.test(x)));
  return [list, ...(await Promise.all([...names].map(get))).filter(Boolean)];
}

async function save(name, files) {
  await caches.delete(name);
  const cache = await caches.open(name);
  await Promise.all(files.map(([url, type, content]) => cache.put(url, new Response(content, { headers: { "Content-Type": type } }))));
  await cache.put(DONE, new Response("yes"));
}

async function sameAs(name, files) {
  const cache = await caches.open(name);
  if ((await cache.keys()).length !== files.length + 1) return false;
  const same = await Promise.all(files.map(async ([url, , content]) => {
    const old = await cache.match(url);
    if (!old) return false;
    const [a, b] = [await old.arrayBuffer(), content].map((x) => new Uint8Array(x));
    return a.length === b.length && a.every((x, i) => x === b[i]);
  }));
  return same.every(Boolean);
}

/** The new version, if there is one, takes the place of the current one. */
async function takeOver() {
  if (!await whole(NEXT)) return;
  const live = await caches.open(LIVE), next = await caches.open(NEXT), files = await next.keys();
  await Promise.all(files.map(async (file) => live.put(file, await next.match(file))));
  const wanted = files.map((f) => f.url);
  for (const old of await live.keys()) if (!wanted.includes(old.url)) await live.delete(old);
  await caches.delete(NEXT);
}

async function tell() {
  if (!await whole(NEXT)) return;
  for (const page of await self.clients.matchAll({ includeUncontrolled: true })) page.postMessage("updated");
}

async function check() {
  await self.registration.update();
  if (self.registration.installing) return;               // this file changed too, and its new version sees to the rest
  if (!self.registration.waiting) {
    const files = await download(), current = await whole(NEXT) ? NEXT : LIVE;
    if (!await sameAs(current, files)) await save(await whole(LIVE) ? NEXT : LIVE, files);
  }
  await tell();
}

let checking = null;
self.addEventListener("message", (e) => {
  if (e.data !== "check") return;
  checking ??= check().catch(() => { /* offline: next time */ }).finally(() => { checking = null; });
  e.waitUntil(checking);
});
self.addEventListener("install", (e) => e.waitUntil((async () => {
  await save(await whole(LIVE) ? NEXT : LIVE, await download());
  self.skipWaiting();
  await tell();
})()));
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url), opening = e.request.mode === "navigate";
  if (e.request.method !== "GET" || !url.href.startsWith(scope)) return;
  e.respondWith((async () => {
    if (opening) await takeOver();
    return await caches.match(opening && !url.pathname.endsWith("/join.html") ? scope : url.origin + url.pathname, { cacheName: LIVE }) || fetch(e.request);
  })());
});
