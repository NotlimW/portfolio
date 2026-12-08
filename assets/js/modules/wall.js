/**
 * wall.js — the picture wall under the hero on work/: gather, then zoom.
 *
 *   <section data-wall>              the run; its height is the scroll
 *     <div data-depth="1.2">         a picture's layer
 *     <div data-fill …>              the one that ends up full screen
 *
 * Two acts over one pinned screen:
 *
 *   1. Gather. Each picture starts in a loose strip along the top of the
 *      wall, where it peeks into the first screen, and moves to its place
 *      in the collage (--land, 0 to 1). data-depth is its speed, so the
 *      deeper ones arrive first; the spread is what reads as parallax.
 *      Each one eases toward its target on its own, so the collage floats
 *      together rather than moving as one sheet.
 *   2. Zoom. Every layer scales from the centre of the screen to its own
 *      --s, so the outer pictures fly off at different rates while the
 *      fill picture grows to cover the screen exactly.
 *
 * Without motion the section never goes live, and the CSS leaves it out.
 */

import { onScroll } from "./smooth-scroll.js";
import { motionAllowed } from "./motion-prefs.js";

const GATHER_END = 0.42;  // share of the run by which a depth-1 picture has landed
const ZOOM_START = 0.5;
const ZOOM_END = 0.94;

const clamp01 = (n) => Math.min(1, Math.max(0, n));
const easeInOut = (t) => t * t * (3 - 2 * t);

let frame = 0;
let cleanup = null;

export function init(root = document) {
  const wall = root.querySelector("[data-wall]");
  if (!wall || !motionAllowed()) return () => {};

  const layers = [...wall.querySelectorAll("[data-depth]")].map((el) => {
    const depth = parseFloat(el.dataset.depth) || 1;
    return { el, frame: el.firstElementChild, depth, ease: 0.07 + 0.05 * depth, land: null };
  });
  const fill = layers.find(({ el }) => el.hasAttribute("data-fill"));

  wall.classList.add("is-live");

  let progress = 0;
  let shownZoom = -1;

  // The fill picture's scale is whatever makes it cover the screen. Layout
  // size, which the layer's scale does not touch.
  const size = () => {
    if (!fill) return;
    const w = fill.frame.offsetWidth, h = fill.frame.offsetHeight;
    if (w && h) fill.el.style.setProperty("--s", (Math.max(innerWidth / w, innerHeight / h) * 1.02).toFixed(3));
  };

  const measure = () => {
    const rect = wall.getBoundingClientRect();
    const run = rect.height - window.innerHeight;
    progress = run > 0 ? clamp01(-rect.top / run) : 0;
  };

  const render = () => {
    let moving = false;

    layers.forEach((layer) => {
      const target = easeInOut(clamp01((progress * layer.depth) / GATHER_END));
      layer.land = layer.land === null ? target : layer.land + (target - layer.land) * layer.ease;
      if (Math.abs(target - layer.land) < 0.0005) layer.land = target;
      else moving = true;
      layer.el.style.setProperty("--land", layer.land.toFixed(4));
    });

    const zoom = easeInOut(clamp01((progress - ZOOM_START) / (ZOOM_END - ZOOM_START)));
    if (zoom !== shownZoom) {
      wall.style.setProperty("--zoom", zoom.toFixed(4));
      // At full zoom the fill picture is redrawn at its real size, so it lands sharp.
      wall.toggleAttribute("data-landed", zoom === 1);
      shownZoom = zoom;
    }

    frame = moving ? requestAnimationFrame(render) : 0;
  };

  const kick = () => {
    measure();
    if (!frame) frame = requestAnimationFrame(render);
  };

  const onResize = () => { size(); kick(); };

  const unsubscribe = onScroll(kick);
  window.addEventListener("resize", onResize);
  measure();
  render();
  size();

  cleanup = () => {
    unsubscribe();
    window.removeEventListener("resize", onResize);
    cancelAnimationFrame(frame);
    frame = 0;
    wall.classList.remove("is-live");
    wall.style.removeProperty("--zoom");
    wall.removeAttribute("data-landed");
    layers.forEach(({ el }) => el.style.removeProperty("--land"));
    fill?.el.style.removeProperty("--s");
  };

  return destroy;
}

export function destroy() {
  cleanup?.();
  cleanup = null;
}
