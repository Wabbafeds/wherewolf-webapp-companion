// What the Moderator's app and the players' page need to reach each other.
//
// The phones talk directly to one another (WebRTC). A server is needed only to
// introduce them, when someone joins or comes back: it sees the code of the
// lobby and the network addresses, never names, roles or votes.

/**
 * Empty = the public PeerJS server. To use your own, put its address here:
 * { host: "example.com", port: 443, path: "/", secure: true }
 */
export const SERVER = globalThis.LOBBY_SERVER ?? {};

export const VERSION = 7;               // of the messages: both sides must have the same
export const PREFIX = "wherewolf-";     // the public server is shared with other apps

const LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";        // none that can be mistaken for another
export const random = (n) => Array.from(crypto.getRandomValues(new Uint32Array(n)), (x) => LETTERS[x % LETTERS.length]).join("");
export const cleanCode = (x) => String(x || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
export const showCode = (x) => x.replace(/(.{4})(?=.)/g, "$1-");

/** The same name even with different capitals, accents or spaces. */
export const sameName = (a, b) => simple(a) === simple(b);
export const simple = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().replace(/\s+/g, " ").toLowerCase();

let loading = null;
/** The PeerJS library, loaded only by those who use the lobby. */
export function loadPeer() {
  return loading ??= new Promise((resolve, reject) => {
    const el = document.createElement("script");
    el.src = new URL("../lib/peerjs.min.js", import.meta.url).href;
    el.onload = () => resolve(globalThis.Peer);
    el.onerror = () => { loading = null; el.remove(); reject(new Error("peerjs")); };
    document.head.append(el);
  });
}

const PIECE = 4000;                     // characters: PeerJS refuses messages over 16300 bytes, and one character may take three
export function send(conn, msg) {
  try {
    if (conn?.open) {
      const text = JSON.stringify(msg), n = Math.ceil(text.length / PIECE);
      if (n === 1) conn.send(msg); else for (let i = 0; i < n; i++) conn.send({ t: "piece", i, n, text: text.slice(i * PIECE, (i + 1) * PIECE) });
      return true;
    }
  } catch { /* it is closing: whoever is there will come back */ }
  return false;
}

/** The other end of send(): calls `take` with every whole message. Pieces arrive in order. */
export function listen(conn, take) {
  let text = "";
  conn.on("data", (msg) => {
    if (!msg || typeof msg !== "object") return;
    if (msg.t !== "piece") return take(msg);
    text = (msg.i ? text : "") + msg.text;
    if (msg.i === msg.n - 1) take(JSON.parse(text));
  });
}
