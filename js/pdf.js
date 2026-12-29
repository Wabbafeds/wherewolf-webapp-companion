// Writes the papers as a PDF, without any library: plain text in Helvetica,
// one of the fonts every PDF reader already has. It understands only the
// elements that the papers are made of.

const PAGE = { w: 595.28, h: 841.89 }, MARGIN = 42, LEADING = 1.38;
// size, space before, space after, bold, italic, centred
const STYLES = {
  H1: [16, 0, 10, true, false, true], H2: [14, 14, 5, true], H3: [12, 10, 3, true], H4: [10.5, 7, 1, true, true],
  P: [10.5, 0, 4], LI: [10.5, 0, 3],
};
const INK = "0.07 0.07 0.07", GREY = "0.42 0.42 0.42";
const COLORS = { do: "0.12 0.37 0.66", no: GREY, m: "0.07 0.22 0.77", o: "0.55 0 0" };

// Width of the characters from 32 to 255, in thousandths of the font size; slanted ones are the same
const widths = (text) => text.trim().split(/\s+/).map(Number);
const REGULAR = widths(`
  278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556
  1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556
  333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584 556
  556 0 222 556 333 1000 556 556 333 1000 667 333 1000 0 611 0 0 222 222 333 333 350 556 1000 333 1000 500 333 944 0 500 667 278 333
  556 556 556 556 260 556 333 737 370 556 584 333 737 333 400 584 556 556 333 556 537 278 333 556 365 556 834 834 834 611 667 667
  667 667 667 667 1000 722 667 667 667 667 278 278 278 278 722 722 778 778 778 778 778 584 778 722 722 722 722 667 667 611 556 556
  556 556 556 556 889 500 556 556 556 556 278 278 278 278 556 556 556 556 556 556 556 584 611 556 556 556 556 500 556 500`);
const BOLD = widths(`
  278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 333 333 584 584 584 611
  975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556
  333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584 556
  556 0 278 556 500 1000 556 556 333 1000 667 333 1000 0 611 0 0 278 278 500 500 350 556 1000 333 1000 556 333 944 0 500 667 278 333
  556 556 556 556 280 556 333 737 370 556 584 333 737 333 400 584 556 556 333 611 556 278 333 556 365 556 834 834 834 611 722 722
  722 722 722 722 1000 722 667 667 667 667 278 278 278 278 722 722 778 778 778 778 778 584 778 722 722 722 722 667 667 611 556 556
  556 556 556 556 889 556 556 556 556 556 278 278 278 278 611 611 611 611 611 611 611 584 611 611 611 611 611 556 611 556`);

// Windows-1252, the alphabet of these fonts: like Unicode, but for these
const EXTRA = new Map([..."\u20ac\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152\u017d\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153\u017e\u0178"].map((c, i) =>
  [c, [128, 130, 131, 132, 133, 134, 135, 136, 137, 138, 139, 140, 142, 145, 146, 147, 148, 149, 150, 151, 152, 153, 154, 155, 156, 158, 159][i]]));
const encode = (text) => [...text.normalize("NFC")].map((c) => {
  const code = EXTRA.get(c) ?? c.codePointAt(0);
  return String.fromCharCode(code < 32 ? 32 : code > 255 ? 63 : code);
}).join("");
const widthOf = (text, bold, size) => [...text].reduce((sum, c) => sum + ((bold ? BOLD : REGULAR)[c.charCodeAt(0) - 32] || 0), 0) * size / 1000;

/** The pieces of text inside an element, each with its look. */
function pieces(node, look, out = []) {
  for (const x of node.childNodes) {
    if (x.nodeType === 3) out.push({ ...look, text: encode(x.data.replace(/[ \t\r\n]+/g, " ")) });
    else if (x.nodeType === 1) {
      const tag = x.tagName, color = [...x.classList].map((c) => COLORS[c]).find(Boolean) || (tag === "S" ? GREY : look.color);
      pieces(x, { color, bold: look.bold || tag === "B" || x.classList.contains("m") || x.classList.contains("o"),
        italic: tag === "I" || tag === "EM" || (look.italic && tag !== "B"), strike: look.strike || tag === "S" }, out);
    }
  }
  return out;
}

/** Break the text into lines no wider than `room`. A word may be made of pieces that look different. */
function wrap(parts, size, room) {
  const lines = [];
  let line = [], x = 0, word = [], wide = 0, gap = null;
  const place = () => {
    if (!word.length) return;
    const space = gap && line.length ? widthOf(" ", gap.bold, size) : 0;
    if (line.length && x + space + wide > room) { lines.push(line); line = []; x = 0; }
    else if (space) { line.push({ ...gap, text: " ", x }); x += space; }
    for (const w of word) { line.push({ ...w, x }); x += widthOf(w.text, w.bold, size); }
    word = []; wide = 0; gap = null;
  };
  for (const part of parts) {
    for (const bit of part.text.split(/( )/)) {
      if (bit === " ") { place(); gap ??= part; } else if (bit) { word.push({ ...part, text: bit }); wide += widthOf(bit, part.bold, size); }
    }
  }
  place();
  if (line.length) lines.push(line);
  return lines;
}

/** The paper as a list of blocks, in order. Blocks with the same `whole` stay on one page. */
function blocksOf(root) {
  const out = [];
  let fresh = false;
  const walk = (node, whole, slanted) => {
    for (const x of node.children) {
      const style = STYLES[x.tagName];
      if (x.classList.contains("page") && x.children.length) fresh = true;
      if (!style) { walk(x, x.classList.contains("call") ? x : whole, slanted || x.classList.contains("em")); continue; }
      const [size, before, after, bold, italic, centred] = style, item = x.tagName === "LI", indent = item ? 14 : 0;
      const lines = wrap(pieces(x, { color: INK, bold: Boolean(bold), italic: Boolean(italic || (slanted && item)), strike: false }), size, PAGE.w - 2 * MARGIN - indent);
      if (!lines.length) continue;
      out.push({ lines, size, before, after, centred, item, indent, whole, heading: /^H/.test(x.tagName) || x.classList.contains("keep"), fresh });
      fresh = false;
    }
  };
  walk(root, null, false);
  return out;
}

const n = (x) => String(Math.round(x * 100) / 100);
const quoted = (text) => `(${text.replace(/[\\()]/g, "\\$&")})`;

function draw(line, x0, y, size) {
  let out = "";
  for (let i = 0; i < line.length;) {                 // neighbours that look the same are written together
    let j = i + 1;
    const a = line[i], same = (b) => b.bold === a.bold && b.italic === a.italic && b.color === a.color && b.strike === a.strike;
    while (j < line.length && same(line[j])) j++;
    const text = line.slice(i, j).map((w) => w.text).join("");
    out += `BT /F${1 + (a.bold ? 1 : 0) + (a.italic ? 2 : 0)} ${size} Tf ${a.color} rg ${n(x0 + a.x)} ${n(y)} Td ${quoted(text)} Tj ET\n`;
    if (a.strike) out += `${a.color} RG 0.6 w ${n(x0 + a.x)} ${n(y + size * .28)} m ${n(x0 + a.x + widthOf(text, a.bold, size))} ${n(y + size * .28)} l S\n`;
    i = j;
  }
  return out;
}

function paginate(blocks) {
  const pages = [""], bottom = MARGIN + 14;
  let y = PAGE.h - MARGIN, top = true;
  const high = (b) => b.lines.length * b.size * LEADING, turn = () => { pages.push(""); y = PAGE.h - MARGIN; top = true; };
  blocks.forEach((b, i) => {
    if (b.fresh && !top) turn();
    // What must not be parted from this block: the rest of a call, or what a heading introduces
    let need = 0;
    for (let k = i; k < blocks.length; k++) {
      const c = blocks[k], together = k === i || (b.whole && c.whole === b.whole);
      if (!together && !blocks[k - 1].heading) break;
      need += c.before + (together && b.whole ? high(c) + c.after : Math.min(c.lines.length, 2) * c.size * LEADING);
    }
    if (!top && need <= PAGE.h - 2 * MARGIN && y - need < bottom) turn();
    if (!top) y -= b.before;
    b.lines.forEach((line, k) => {
      if (y - b.size * LEADING < bottom) turn();
      y -= b.size * LEADING;
      const last = line.at(-1), wide = last.x + widthOf(last.text, last.bold, b.size), base = y + b.size * .32;
      if (b.item && !k) pages[pages.length - 1] += draw([{ text: "\x95", x: 0, color: INK, bold: false, italic: false }], MARGIN + 3, base, b.size);
      pages[pages.length - 1] += draw(line, b.centred ? (PAGE.w - wide) / 2 : MARGIN + b.indent, base, b.size);
      top = false;
    });
    y -= b.after;
  });
  return pages.map((page, i) => {
    const text = `${i + 1} / ${pages.length}`;
    return page + draw([{ text, x: 0, color: GREY, bold: false, italic: false }], (PAGE.w - widthOf(text, false, 9)) / 2, MARGIN - 14, 9);
  });
}

/** From the HTML of a paper to the bytes of a PDF. */
export function makePdf(html, title) {
  const box = document.createElement("template");
  box.innerHTML = html;
  const pages = paginate(blocksOf(box.content)), first = 8;
  const utf16 = `<FEFF${[...Array(title.length).keys()].map((i) => title.charCodeAt(i).toString(16).padStart(4, "0")).join("")}>`;
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${first + i * 2} 0 R`).join(" ")}] >>`,
    ...["Helvetica", "Helvetica-Bold", "Helvetica-Oblique", "Helvetica-BoldOblique"].map((f) => `<< /Type /Font /Subtype /Type1 /BaseFont /${f} /Encoding /WinAnsiEncoding >>`),
    `<< /Title ${utf16} >>`];
  pages.forEach((page, i) => objects.push(
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE.w} ${PAGE.h}] /Contents ${first + i * 2 + 1} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R /F4 6 0 R >> >> >>`,
    `<< /Length ${page.length} >>\nstream\n${page}endstream`));
  let file = "%PDF-1.4\n%\xe2\xe3\xcf\xd3\n";
  const starts = objects.map((o, i) => { const at = file.length; file += `${i + 1} 0 obj\n${o}\nendobj\n`; return at; });
  const table = file.length;
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${starts.map((s) => `${String(s).padStart(10, "0")} 00000 n \n`).join("")}`
    + `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 7 0 R >>\nstartxref\n${table}\n%%EOF\n`;
  return Uint8Array.from(file, (c) => c.charCodeAt(0));
}
