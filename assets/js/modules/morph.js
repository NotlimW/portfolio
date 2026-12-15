/**
 * morph.js — Brand: one set of shapes that the scroll turns from a message
 * into a system and then into a website.
 *
 * The moves across the pin:
 *   words   the colour rises over the page as a half circle, the words come
 *           into focus and the block rounds its corners
 *   kit     the block shrinks to its place and the other parts join it
 *   site    the same parts move to where they sit on the page
 *   window  the page settles into a browser window on the brand's own ground
 *   phone   the app comes up beside it and dims the lamp, on the site as
 *           well; the ground sets again, so the section ends on the page it started on
 *
 * Upright windows get a taller page. Without motion the CSS shows the finished
 * kit and a still of the website, and this does nothing.
 */

import { onScroll } from "./smooth-scroll.js";

const LIVE = "(prefers-reduced-motion: no-preference) and (min-height: 34rem)";

/* Tiles as [x, y, width, height] in % of the page. `rest` is the page's scale
   in its window, `bar` the window's top bar in % of the page width, `phone`
   the phone's height as a share of the page. */
const WIDE = {
  aspect: 1.75,
  rest: 0.82,
  bar: 3.6,
  phone: 0.8,
  radius: 1.3,
  kit: {
    logo: [0, 0, 36, 31], type: [0, 33.4, 17.3, 31], ink: [18.7, 33.4, 17.3, 31],
    primary: [0, 66.8, 36, 33.2], photo: [37.4, 0, 62.6, 100],
  },
  site: {
    logo: [4, 4.4, 10, 7.6], photo: [42, 16, 54, 50], primary: [4, 69, 29.8, 26],
    type: [35.1, 69, 29.8, 26], ink: [66.2, 69, 29.8, 26],
  },
};

const TALL = {
  aspect: 0.772,
  rest: 0.86,
  bar: 6.4,
  phone: 0.6,
  radius: 2.4,
  kit: {
    logo: [0, 0, 60, 20], type: [62.5, 0, 37.5, 20], photo: [0, 21.9, 100, 46],
    primary: [0, 69.8, 60, 30.2], ink: [62.5, 69.8, 37.5, 30.2],
  },
  site: {
    logo: [5, 4, 18, 6], photo: [5, 12.6, 90, 37], primary: [5, 70.5, 43.8, 24.5],
    type: [51.2, 70.5, 43.8, 11.3], ink: [51.2, 83.7, 43.8, 11.3],
  },
};

/* Where each part comes in from, in windows, and how late. */
const ENTRY = {
  primary: [0, 0, 0],
  photo: [1.1, 0.12, 0.1],
  logo: [-1.1, 0, 0.2],
  type: [-1.1, 0, 0.27],
  ink: [0.1, 1.1, 0.34],
};

/* [from, to] of every move, as shares of the pinned stretch. */
const MOVES = {
  warm: [0, 0.11],
  clear: [0.08, 0.17],
  round: [0.15, 0.23],
  kit: [0.25, 0.43],
  site: [0.5, 0.62],
  window: [0.66, 0.77],
  phone: [0.71, 0.82],
  read: [0.82, 0.96],
  leave: [0.9, 0.99],
};

const cleanups = [];
const clamp01 = (n) => Math.min(1, Math.max(0, n));
const lerp = (a, b, k) => a + (b - a) * k;
const smooth = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const part = (p, [from, to]) => clamp01((p - from) / (to - from));

export function init(root = document) {
  const el = root.querySelector("[data-morph]");
  if (!el) return () => {};

  const live = window.matchMedia(LIVE);
  const page = el.querySelector(".morph__page");
  const phone = el.querySelector(".morph__phone");
  const texts = [...el.querySelectorAll(".morph__text")];
  const tiles = Object.fromEntries(Object.keys(ENTRY).map((name) => [name, el.querySelector(`.kit__${name}`)]));
  const styled = [page, phone, ...Object.values(tiles)];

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

    /* The window and the phone at rest share the box the flat page had. */
    const s = set.rest;
    const barH = (set.bar / 100) * w * s;
    const rest = { s, x: box.x, y: box.y + barH + (h - h * s - barH) / 2 };
    const ph = h * set.phone;
    const pw = ph * 0.48;

    el.dataset.morph = tall ? "tall" : "wide";
    page.style.width = `${w}px`;
    page.style.height = `${h}px`;
    phone.style.width = `${pw}px`;
    phone.style.height = `${ph}px`;
    m = { vw, vh, set, box, rest, dock: [box.x + w - pw, box.y + h - ph] };
    last = -1;
  };

  const draw = (p) => {
    const { vw, vh, set, box, rest, dock } = m;
    const at = Object.fromEntries(Object.entries(MOVES).map(([k, v]) => [k, part(p, v)]));
    const site = smooth(at.site);
    const framed = smooth(at.window);
    const called = smooth(at.phone);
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
        radius = lerp(round * Math.min(vw, vh) * 0.026, r, k);
        el.style.setProperty("--kit", k.toFixed(3));
        const reach = smooth(at.warm) * Math.hypot(vw / 2, vh) * 1.01;
        tile.style.clipPath = at.warm < 1 ? `circle(${reach.toFixed(1)}px at 50% 100%)` : "none";
      }
      const [x, y, w, h] = from.map((v, i) => lerp(lerp(v, b[i], k), c[i], site));
      tile.style.width = `${w.toFixed(1)}px`;
      tile.style.height = `${h.toFixed(1)}px`;
      tile.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      tile.style.borderRadius = `${radius.toFixed(1)}px`;
    }

    const px = lerp(box.x, rest.x, framed);
    const py = lerp(box.y, rest.y, framed);
    page.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px) scale(${lerp(1, rest.s, framed).toFixed(4)})`;
    phone.style.transform = `translate(${dock[0].toFixed(1)}px, ${lerp(vh + 40, dock[1], called).toFixed(1)}px)`;

    const vars = {
      "--warm": at.warm, "--clear": at.clear, "--round": at.round, "--site": site,
      "--window": framed, "--ground": framed * (1 - smooth(at.leave)), "--read": smooth(at.read),
    };
    for (const [k, v] of Object.entries(vars)) el.style.setProperty(k, v.toFixed(3));

    const now = p < 0.32 ? 0 : p < 0.55 ? 1 : 2;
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
