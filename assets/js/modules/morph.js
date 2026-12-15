/**
 * morph.js — Brand: one set of shapes that the scroll turns from a message
 * into a system, into a website, and finally sets into the laptop it lives on.
 *
 * Four moves across the pin:
 *   words   the block warms up, sharpens and rounds its corners, as its words
 *           are read
 *   kit     the block shrinks to its place and the other parts join it
 *   site    the same parts move to where they sit on the real page
 *   device  the camera pulls back; the page follows the screen in the photo
 *           (matrix3d through its four corners) and hands over to it
 *
 * Upright windows use the tablet photo, wide ones the laptop. Without motion
 * the CSS shows the finished kit and the photo, and this does nothing.
 */

import { onScroll } from "./smooth-scroll.js";

const LIVE = "(prefers-reduced-motion: no-preference) and (min-height: 34rem)";

/* Tiles as [x, y, width, height] in % of the page. `site` is measured off the
   real page in the photo; `quad` is that page's corners in photo pixels. */
const WIDE = {
  aspect: 1.75,
  photo: [1800, 1350],
  quad: [[916.5, 473.5], [1592.5, 511], [1546, 948], [858.5, 888.5]],
  look: [0.63, 0.6],
  zoom: 1.12,
  radius: 1.3,
  kit: {
    logo: [0, 0, 36, 31], type: [0, 33.4, 17.3, 31], ink: [18.7, 33.4, 17.3, 31],
    primary: [0, 66.8, 36, 33.2], photo: [37.4, 0, 62.6, 100],
  },
  site: {
    logo: [2.9, 4.4, 8.4, 6], type: [37.8, 28.6, 50.4, 27.2], ink: [63.7, 58.1, 24.4, 39.4],
    primary: [11.9, 28.5, 24.5, 27.2], photo: [12, 58.1, 50.3, 39.4],
  },
};

const TALL = {
  aspect: 0.772,
  photo: [1800, 1350],
  quad: [[1004, 210], [1414.5, 573], [931.5, 1115.5], [536, 743]],
  look: [0.5, 0.5],
  zoom: 1,
  radius: 2.4,
  kit: {
    logo: [0, 0, 60, 20], type: [62.5, 0, 37.5, 20], photo: [0, 21.9, 100, 46],
    primary: [0, 69.8, 60, 30.2], ink: [62.5, 69.8, 37.5, 30.2],
  },
  site: {
    logo: [4.6, 4.6, 14, 3.6], photo: [1.8, 9.8, 96.2, 36], type: [35.9, 62.2, 59, 22],
    primary: [4.6, 62.7, 28.6, 22.4], ink: [66.3, 86.5, 28.5, 13.5],
  },
};

/* Where each part comes in from, in windows, and how late. */
const ENTRY = {
  primary: [0, 0, 0],
  photo: [0.9, 0.12, 0.1],
  logo: [-0.7, 0, 0.2],
  type: [-0.7, 0, 0.27],
  ink: [0.1, 0.95, 0.34],
};

/* [from, to] of every move, as shares of the pinned stretch. */
const MOVES = {
  warm: [0.01, 0.1],
  clear: [0.08, 0.17],
  round: [0.15, 0.24],
  kit: [0.26, 0.46],
  site: [0.54, 0.68],
  device: [0.73, 0.93],
};

const cleanups = [];
const clamp01 = (n) => Math.min(1, Math.max(0, n));
const lerp = (a, b, k) => a + (b - a) * k;
const smooth = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const part = (p, [from, to]) => clamp01((p - from) / (to - from));

/** matrix3d that takes a w × h box onto four corners. */
function project(w, h, [[x0, y0], [x1, y1], [x2, y2], [x3, y3]]) {
  const dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3;
  const det = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / det;
  const k = (dx1 * sy - sx * dy1) / det;
  return `matrix3d(${[
    (x1 - x0 + g * x1) / w, (y1 - y0 + g * y1) / w, 0, g / w,
    (x3 - x0 + k * x3) / h, (y3 - y0 + k * y3) / h, 0, k / h,
    0, 0, 1, 0,
    x0, y0, 0, 1,
  ].map((n) => +n.toFixed(7)).join()})`;
}

export function init(root = document) {
  const el = root.querySelector("[data-morph]");
  if (!el) return () => {};

  const live = window.matchMedia(LIVE);
  const page = el.querySelector(".morph__page");
  const shots = { wide: el.querySelector(".morph__shot--wide"), tall: el.querySelector(".morph__shot--tall") };
  const texts = [...el.querySelectorAll(".morph__text")];
  const tiles = Object.fromEntries(Object.keys(ENTRY).map((name) => [name, el.querySelector(`.kit__${name}`)]));
  const styled = [page, ...Object.values(shots), ...Object.values(tiles)];

  let m = null;      // measurements, taken again on resize
  let last = -1;
  let active = -1;

  const measure = () => {
    const vw = el.clientWidth;
    const vh = window.innerHeight;
    const tall = vw < vh;
    const set = tall ? TALL : WIDE;
    const inner = texts[0].parentElement;
    const side = parseFloat(getComputedStyle(inner).paddingLeft);
    const top = inner.offsetTop + Math.max(...texts.map((t) => t.offsetHeight)) + (tall ? 20 : 32);
    const room = [Math.min(inner.clientWidth, vw) - side * 2, vh - top - (tall ? 92 : 104)];
    const w = Math.min(room[0], room[1] * set.aspect);
    const h = w / set.aspect;
    const box = { w, h, x: (vw - w) / 2, y: top + (room[1] - h) / 2 };

    /* The photo at rest: over the whole window, or under the text when tall. */
    const [pw, ph] = set.photo;
    const frameY = tall ? top : 0;
    const scale = Math.max(vw / pw, (vh - frameY) / ph) * set.zoom;
    const mid = [0, 1].map((i) => set.quad.reduce((n, q) => n + q[i], 0) / 4);
    const hold = (want, size, from, to) => Math.min(from, Math.max(to - size, want));
    const rest = {
      scale,
      x: hold(vw * set.look[0] - mid[0] * scale, pw * scale, 0, vw),
      y: hold(frameY + (vh - frameY) * set.look[1] - mid[1] * scale, ph * scale, frameY, vh),
    };
    /* And up close, the screen just inside the flat page, clear of the text. */
    const near = 0.8 * (w / Math.hypot(set.quad[1][0] - set.quad[0][0], set.quad[1][1] - set.quad[0][1]));
    const close = { scale: near, x: box.x + w / 2 - mid[0] * near, y: box.y + h / 2 - mid[1] * near };

    el.dataset.morph = tall ? "tall" : "wide";
    page.style.width = `${w}px`;
    page.style.height = `${h}px`;
    el.style.setProperty("--frame-y", `${frameY}px`);
    m = { vw, vh, set, box, rest, close, shot: tall ? shots.tall : shots.wide };
    last = -1;
  };

  const draw = (p) => {
    const { vw, vh, set, box, rest, close, shot } = m;
    const at = Object.fromEntries(Object.entries(MOVES).map(([k, v]) => [k, part(p, v)]));
    const site = smooth(at.site);
    const device = smooth(at.device);
    const round = smooth(at.round);
    const r = (set.radius / 100) * box.w;

    for (const [name, tile] of Object.entries(tiles)) {
      const [dx, dy, late] = ENTRY[name];
      const k = smooth(clamp01((at.kit - late) / (1 - 0.34)));
      const b = set.kit[name].map((v, i) => (v / 100) * (i % 2 ? box.h : box.w));
      const c = set.site[name].map((v, i) => (v / 100) * (i % 2 ? box.h : box.w));
      let from = [b[0] + dx * vw, b[1] + dy * vh, b[2], b[3]];
      let radius = r;
      if (name === "primary") {
        /* It starts as the whole window. */
        const inset = round * Math.min(vw, vh) * 0.022;
        from = [inset - box.x, inset - box.y, vw - inset * 2, vh - inset * 2];
        radius = lerp(round * Math.min(vw, vh) * 0.075, r, k);
        el.style.setProperty("--kit", k.toFixed(3));
      }
      const [x, y, w, h] = from.map((v, i) => lerp(lerp(v, b[i], k), c[i], site));
      tile.style.width = `${w.toFixed(1)}px`;
      tile.style.height = `${h.toFixed(1)}px`;
      tile.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      tile.style.borderRadius = `${radius.toFixed(1)}px`;
    }

    /* The camera: scale runs on a curve of its own, so the pull feels even. */
    const scale = close.scale * (rest.scale / close.scale) ** device;
    const q = (scale - close.scale) / (rest.scale - close.scale || 1);
    const x = lerp(close.x, rest.x, q);
    const y = lerp(close.y, rest.y, q);
    shot.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) scale(${scale.toFixed(5)})`;

    if (device > 0) {
      const flat = [[0, 0], [box.w, 0], [box.w, box.h], [0, box.h]].map(([a, b]) => [a + box.x, b + box.y]);
      page.style.transform = project(box.w, box.h, set.quad.map(([a, b], i) => [
        lerp(flat[i][0], a * scale + x, device),
        lerp(flat[i][1], b * scale + y, device),
      ]));
    } else {
      page.style.transform = `translate(${box.x.toFixed(1)}px, ${box.y.toFixed(1)}px)`;
    }

    const vars = {
      "--warm": at.warm, "--clear": at.clear, "--round": at.round, "--site": site,
      "--shot": clamp01(at.device * 5), "--real": clamp01((at.device - 0.84) / 0.16),
    };
    for (const [k, v] of Object.entries(vars)) el.style.setProperty(k, v.toFixed(3));

    const now = p < 0.34 ? 0 : p < 0.6 ? 1 : 2;
    if (now !== active) {
      active = now;
      texts.forEach((t, i) => t.toggleAttribute("data-active", i === now));
    }
  };

  const update = () => {
    if (!live.matches) return;
    const rect = el.getBoundingClientRect();
    const vh = window.innerHeight;
    if (rect.bottom < -vh || rect.top > vh * 2) return;
    const p = clamp01(-rect.top / (rect.height - vh));
    if (Math.abs(p - last) < 0.0002) return;
    last = p;
    draw(p);
  };

  const reset = () => {
    el.toggleAttribute("data-live", live.matches);
    if (live.matches) { measure(); update(); return; }
    styled.forEach((node) => node.removeAttribute("style"));
    el.removeAttribute("style");
  };

  reset();
  document.fonts?.ready.then(() => cleanups.length && reset());
  cleanups.push(onScroll(update));
  window.addEventListener("resize", reset, { passive: true });
  live.addEventListener("change", reset);
  cleanups.push(() => {
    window.removeEventListener("resize", reset);
    live.removeEventListener("change", reset);
  });
  return destroy;
}

export function destroy() {
  cleanups.splice(0).forEach((fn) => fn());
}
