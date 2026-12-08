/**
 * work.js — the filter on the project index (work/).
 *
 *   <button data-filter="brand">       a filter chip; "all" shows everything
 *   <span data-count-for="brand">      filled with how many projects match
 *   <li data-cat="brand">              an index row, filtered
 *
 * Rows that stay slide to their new place and new ones fade up (FLIP), so
 * the list closes up instead of jumping. The choice is kept in ?filter=,
 * so a filtered view can be linked to.
 */

import { motionAllowed } from "./motion-prefs.js";

const EASE = "cubic-bezier(0.16, 1, 0.3, 1)";
const cleanups = [];

export function init(root = document) {
  const page = root.querySelector("[data-work]");
  if (!page) return () => {};

  const chips = [...page.querySelectorAll("[data-filter]")];
  const rows = [...page.querySelectorAll(".wk-index [data-cat]")];
  const status = page.querySelector("[data-filter-status]");

  page.querySelectorAll("[data-count-for]").forEach((el) => {
    const key = el.dataset.countFor;
    el.textContent = key === "all" ? rows.length : rows.filter((r) => r.dataset.cat === key).length;
  });

  function apply(key, animate) {
    const match = (el) => key === "all" || el.dataset.cat === key;
    const before = new Map(rows.filter((r) => !r.hidden).map((r) => [r, r.getBoundingClientRect().top]));

    rows.forEach((r) => { r.hidden = !match(r); });
    chips.forEach((chip) => chip.setAttribute("aria-pressed", String(chip.dataset.filter === key)));

    const shown = rows.filter((r) => !r.hidden);
    if (status) status.textContent = `${shown.length} project${shown.length === 1 ? "" : "s"} shown`;

    const url = new URL(location.href);
    if (key === "all") url.searchParams.delete("filter"); else url.searchParams.set("filter", key);
    history.replaceState(null, "", url);

    if (!animate || !motionAllowed()) return;
    shown.forEach((row, i) => {
      const was = before.get(row);
      if (was !== undefined) {
        const dy = was - row.getBoundingClientRect().top;
        if (dy) row.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: 600, easing: EASE });
      } else {
        row.animate(
          [{ opacity: 0, transform: "translateY(1rem)" }, { opacity: 1, transform: "none" }],
          { duration: 600, delay: i * 40, easing: EASE, fill: "backwards" });
      }
    });
  }

  chips.forEach((chip) => {
    const onClick = () => apply(chip.dataset.filter, true);
    chip.addEventListener("click", onClick);
    cleanups.push(() => chip.removeEventListener("click", onClick));
  });

  const initial = new URL(location.href).searchParams.get("filter");
  apply(chips.some((c) => c.dataset.filter === initial) ? initial : "all", false);

  return destroy;
}

export function destroy() {
  cleanups.forEach((fn) => fn());
  cleanups.length = 0;
}
