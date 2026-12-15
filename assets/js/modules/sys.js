/**
 * sys.js — the pinned Systems scenes on the home page.
 *
 * The pinned stretch is shared equally between the steps. Each step gets
 * --t (0 → 1): how far its scene has played. It finishes before the step is
 * over, so there is a moment to look at the result. The step being read
 * carries [data-active]; the swap between steps is a CSS transition.
 *
 *   [data-sys]    the tall element that holds the pin
 *   .sys__step    text and scene; its button scrolls to it
 *
 * Reduced motion and very low screens: nothing is pinned and nothing runs,
 * and the CSS default (--t: 1) shows every scene finished.
 */

import { onScroll, scrollTo } from "./smooth-scroll.js";

const PINNED = "(prefers-reduced-motion: no-preference) and (min-height: 34rem)";

/** The share of a step its scene plays over, and how early the first starts. */
const PLAY = 0.72;
const LEAD = 0.12;

const cleanups = [];
const clamp01 = (n) => Math.min(1, Math.max(0, n));

export function init(root = document) {
  const sys = root.querySelector("[data-sys]");
  if (!sys) return () => {};

  const steps = [...sys.querySelectorAll(".sys__step")];
  const pinned = window.matchMedia(PINNED);
  const last = steps.map(() => -1);
  let active = -1;

  const update = () => {
    if (!pinned.matches) return;
    const rect = sys.getBoundingClientRect();
    const viewportH = window.innerHeight;
    if (rect.bottom < -viewportH || rect.top > viewportH * 2) return;

    const at = (-rect.top / (rect.height - viewportH)) * steps.length;
    const now = Math.min(steps.length - 1, Math.max(0, Math.floor(at)));

    steps.forEach((step, i) => {
      const t = clamp01((at - i + (i ? 0 : LEAD)) / PLAY);
      if (Math.abs(t - last[i]) < 0.001) return;
      last[i] = t;
      step.style.setProperty("--t", t.toFixed(3));
    });

    if (now === active) return;
    active = now;
    steps.forEach((step, i) => step.toggleAttribute("data-active", i === now));
  };

  /** Lands where the step's scene has just finished. */
  const go = (i) => {
    if (!pinned.matches) return;
    const rect = sys.getBoundingClientRect();
    const y = window.scrollY + rect.top
      + ((i + PLAY) / steps.length) * (rect.height - window.innerHeight);
    scrollTo(y, { offset: 0 });
  };

  steps.forEach((step, i) => {
    const button = step.querySelector("button");
    const click = () => go(i);
    const focus = () => { if (i !== active && button.matches(":focus-visible")) go(i); };
    button.addEventListener("click", click);
    button.addEventListener("focus", focus);
    cleanups.push(() => {
      button.removeEventListener("click", click);
      button.removeEventListener("focus", focus);
    });
  });

  const modeChange = () => {
    if (pinned.matches) { last.fill(-1); update(); return; }
    steps.forEach((step) => step.style.removeProperty("--t"));
  };

  update();
  cleanups.push(onScroll(update));
  window.addEventListener("resize", update, { passive: true });
  pinned.addEventListener("change", modeChange);
  cleanups.push(() => {
    window.removeEventListener("resize", update);
    pinned.removeEventListener("change", modeChange);
    steps.forEach((step) => step.style.removeProperty("--t"));
  });

  return destroy;
}

export function destroy() {
  cleanups.splice(0).forEach((fn) => fn());
}
