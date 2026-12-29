// Moving the players around: hold one down, then drag. The list is
// [data-drag], its items [data-key]; a [data-grip] needs no holding.

const HOLD = 350, SLOP = 9, EDGE = 90;          // milliseconds; pixels before it counts as moving; how near the edges the page scrolls
let held = null;                                // what the finger is on, and once lifted what is being moved

export const isDragging = () => Boolean(held?.lifted);

/** `done(name of the list, keys in their new order)` is called when an item has been dropped elsewhere; `idle()` whenever a drag ends. */
export function startDrag(done, idle) {
  const items = () => [...held.list.querySelectorAll(":scope>[data-key]")];
  const keys = () => items().map((x) => x.dataset.key).join("\n");

  function lift() {
    clearTimeout(held.timer);
    const box = held.item.getBoundingClientRect();
    Object.assign(held, { lifted: true, before: keys(), dx: held.x - box.left, dy: held.y - box.top });
    if (held.item.contains(document.activeElement)) document.activeElement.blur();
    held.item.classList.add("lifted");
    held.list.classList.add("moving");
    navigator.vibrate?.(15);
    follow();
    held.frame = requestAnimationFrame(scroll);
  }

  /** Keep the item under the finger. The others step aside: it stays put in the page, or the browser would lose the touch. */
  function follow() {
    const { item, x, y } = held;
    item.style.transform = "";
    const over = items().find((el) => {
      if (el === item) return false;
      const r = el.getBoundingClientRect();
      return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    });
    if (over) {
      const all = items(), from = all.indexOf(item), to = all.indexOf(over);
      if (to > from) item.before(...all.slice(from + 1, to + 1)); else item.after(...all.slice(to, from));
    }
    const box = item.getBoundingClientRect();
    item.style.transform = `translate(${x - held.dx - box.left}px,${y - held.dy - box.top}px) scale(1.02)`;
  }

  function scroll() {
    if (!held?.lifted) return;
    const up = EDGE + 40 - held.y, down = held.y - (innerHeight - EDGE - 40), by = up > 0 ? -up : down > 0 ? down : 0;
    if (by) { scrollBy(0, Math.max(-14, Math.min(14, by / 6))); follow(); }
    held.frame = requestAnimationFrame(scroll);
  }

  function end(drop) {
    if (!held) return;
    const was = held, moved = was.lifted && drop && keys() !== was.before, order = was.lifted ? items().map((x) => x.dataset.key) : [];
    clearTimeout(was.timer);
    cancelAnimationFrame(was.frame);
    document.removeEventListener("touchmove", still);
    was.item.classList.remove("lifted");
    was.list.classList.remove("moving");
    was.item.style.transform = "";
    held = null;
    if (!was.lifted) return;
    const stop = (e) => { e.preventDefault(); e.stopPropagation(); };          // letting go is not a tap
    addEventListener("click", stop, { capture: true, once: true });
    setTimeout(() => removeEventListener("click", stop, true), 60);
    if (moved) done(was.list.dataset.drag, order); else idle();
  }
  const still = (e) => { if (held?.lifted && e.cancelable) e.preventDefault(); };       // the page must not scroll meanwhile

  document.addEventListener("pointerdown", (e) => {
    if (held) return end(false);
    const item = e.target.closest?.("[data-drag]>[data-key]"), grip = e.target.closest?.("[data-grip]");
    if (!item || e.button || !e.isPrimary) return;
    const field = e.target.closest("input,select"), other = e.target.closest("[data-nodrag]");
    if (!grip && (other || (field && (e.pointerType === "mouse" || field.tagName === "SELECT" || field === document.activeElement)))) return;
    held = { item, list: item.parentElement, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, mouse: e.pointerType === "mouse", id: e.pointerId };
    document.addEventListener("touchmove", still, { passive: false });
    if (grip) { if (!held.mouse) lift(); } else held.timer = setTimeout(lift, HOLD);
  });
  document.addEventListener("pointermove", (e) => {
    if (!held || e.pointerId !== held.id) return;
    held.x = e.clientX;
    held.y = e.clientY;
    if (held.lifted) return follow();
    if (Math.hypot(held.x - held.x0, held.y - held.y0) < SLOP) return;
    if (held.mouse) lift(); else end(false);                 // a finger that moves at once is scrolling
  });
  document.addEventListener("pointerup", (e) => { if (held?.id === e.pointerId) end(true); });
  document.addEventListener("pointercancel", () => end(false));
  document.addEventListener("contextmenu", (e) => { if (held && !held.mouse) e.preventDefault(); });
  document.addEventListener("dragstart", (e) => { if (e.target.closest?.("[data-drag]")) e.preventDefault(); });
  addEventListener("blur", () => end(false));
}
