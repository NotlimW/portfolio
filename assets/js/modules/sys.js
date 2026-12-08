/**
 * sys.js — the Systems list on the home page.
 *
 * Pointing at a row, focusing it or pressing it shows its preview, and the
 * choice stays when the pointer leaves. Nothing cycles on a timer.
 *
 *   [data-sys]      the list and its stage
 *   .sys__item      a row; [data-active] on the chosen one
 *   .sys__shot      the preview with the same index
 */

const cleanups = [];

export function init(root = document) {
  root.querySelectorAll("[data-sys]").forEach((sys) => {
    const items = [...sys.querySelectorAll(".sys__item")];
    const shots = [...sys.querySelectorAll(".sys__shot")];

    const choose = (index) => {
      items.forEach((item, i) => {
        item.toggleAttribute("data-active", i === index);
        item.querySelector(".sys__row")?.setAttribute("aria-pressed", String(i === index));
      });
      shots.forEach((shot, i) => shot.toggleAttribute("data-active", i === index));
    };

    items.forEach((item, i) => {
      const row = item.querySelector(".sys__row");
      if (!row) return;
      const pick = () => choose(i);
      // Hover only where a mouse can hover; touch goes by press.
      const hover = (e) => { if (e.pointerType === "mouse") pick(); };
      row.addEventListener("pointerenter", hover);
      row.addEventListener("focus", pick);
      row.addEventListener("click", pick);
      cleanups.push(() => {
        row.removeEventListener("pointerenter", hover);
        row.removeEventListener("focus", pick);
        row.removeEventListener("click", pick);
      });
    });
  });

  return destroy;
}

export function destroy() {
  cleanups.splice(0).forEach((fn) => fn());
}
