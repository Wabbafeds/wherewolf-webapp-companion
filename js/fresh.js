// Starts a page with files that are up to date.
//
// Browsers may go on using the files of an earlier visit for hours. So, before
// the page starts, they are asked to check each of them. Where the service
// worker is at work there is no need: it takes care of the updates itself.

export async function start(name) {
  if (!navigator.serviceWorker?.controller) {
    try {
      const root = new URL("../", import.meta.url), ask = { cache: "no-cache" };
      const list = (await (await fetch(new URL("sw.js", root), ask)).text()).match(/const FILES = \[(.*?)\];/s)[1];
      const files = [...list.matchAll(/"([^"]+\.(?:js|json|css))"/g)].map((m) => m[1]);
      await Promise.all(files.map(async (file) => (await fetch(new URL(file, root), ask)).arrayBuffer()));
      const style = document.querySelector("link[rel=stylesheet]");
      style.href = `${style.href.split("?")[0]}?${Date.now()}`;
    } catch { /* no connection: with what there is */ }
  }
  await import(`./${name}.js`);
}
