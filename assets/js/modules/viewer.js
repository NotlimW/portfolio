/**
 * viewer.js — the pictures and films in the creative wall, opened up.
 *
 * A click grows the tile from its own place and crop to the whole picture,
 * over a blurred page, and closing puts it back. Films get play, a scrubber,
 * sound and volume in a bar under the picture, so nothing covers the work.
 *
 *   <figure class="creative-wall__item" …>   <img>, or
 *     <video src="clip.mp4" poster="clip.webp" aria-label="What it shows"
 *            muted loop playsinline preload="none"></video>
 *   data-full="big.mp4"   optional: a larger or longer file for the popup
 *
 * Films in the wall play without sound while they are on screen.
 */

import { stop as stopScroll, start as startScroll } from "./smooth-scroll.js";
import { motionAllowed } from "./motion-prefs.js";

const GROW = { duration: 620, easing: "cubic-bezier(0.45, 0.05, 0.1, 1)", fill: "both" };
const SHRINK = { ...GROW, duration: 460 };
const FADE = { duration: 180, easing: "ease-out", fill: "both" };
const SKIP = 5;           // seconds per arrow key

const ICONS = {
  play: '<path d="M8 5.2v13.6a.6.6 0 0 0 .92.5l10.6-6.8a.6.6 0 0 0 0-1L8.92 4.7A.6.6 0 0 0 8 5.2Z" fill="currentColor"/>',
  pause: '<path d="M8 5.5v13M16 5.5v13" stroke-width="3"/>',
  sound: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4Z" fill="currentColor"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11"/>',
  muted: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4Z" fill="currentColor"/><path d="m16 9.5 5 5m0-5-5 5"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
};
const icon = (name) =>
  `<svg class="viewer__icon" data-icon="${name}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;

const MARKUP = `
  <div class="viewer__ground"></div>
  <div class="viewer__media"></div>
  <div class="viewer__bar" role="group" aria-label="Video controls">
    <button class="viewer__btn" type="button" data-cursor-label="" data-play>${icon("play")}${icon("pause")}</button>
    <input class="viewer__range viewer__seek" type="range" min="0" max="1" step="any" value="0" aria-label="Position" data-seek>
    <span class="viewer__time" data-time>0:00 / 0:00</span>
    <button class="viewer__btn viewer__sound" type="button" data-cursor-label="" data-sound>${icon("sound")}${icon("muted")}</button>
    <input class="viewer__range viewer__volume" type="range" min="0" max="1" step="0.01" aria-label="Volume" data-volume>
  </div>
  <button class="viewer__btn viewer__close" type="button" aria-label="Close" data-cursor-label="" data-close>${icon("close")}</button>`;

let dialog = null;
let ui = {};
let tile = null;          // the open tile: { frame, media, button, keyboard }
let video = null;         // the film in the popup
let moving = null;        // the running grow or shrink
let frameId = 0;
let seeking = false;      // the scrubber is held
let resume = false;       // it was playing when the scrubber was taken
let sound = { on: false, level: 0.8 };   // kept from one film to the next
let cursor = null;        // the pointer's dot, lent to the popup while it is open
let observer = null;
let cleanups = [];

const clock = (s) => {
  const t = Math.max(0, Math.floor(s || 0));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
};

/* ---- From the tile to the popup and back -------------------------------- */

/** The transform and crop that lay the popup's picture exactly over its tile. */
function overTile() {
  const box = ui.media.getBoundingClientRect();
  const { offsetWidth: w, offsetHeight: h } = ui.media;
  // Measured without whatever the running animation is doing to it.
  const at = { x: ui.media.offsetLeft + w / 2, y: ui.media.offsetTop + h / 2 };
  if (!box.width) return null;

  const pic = tile.media.getBoundingClientRect();
  const crop = tile.frame.getBoundingClientRect();
  if (!pic.width || !crop.width) return null;
  const cx = pic.left + pic.width / 2, cy = pic.top + pic.height / 2;
  const s = Math.max(pic.width / w, pic.height / h);
  const side = (n) => `${Math.max(0, n).toFixed(2)}px`;
  const radius = parseFloat(getComputedStyle(tile.frame).borderTopLeftRadius) || 0;
  return {
    transform: `translate(${(cx - at.x).toFixed(2)}px, ${(cy - at.y).toFixed(2)}px) scale(${s.toFixed(5)})`,
    clipPath: `inset(${side((crop.top - cy) / s + h / 2)} ${side(w / 2 - (crop.right - cx) / s)} `
      + `${side(h / 2 - (crop.bottom - cy) / s)} ${side((crop.left - cx) / s + w / 2)} round ${(radius / s).toFixed(2)}px)`,
    opacity: getComputedStyle(tile.frame).opacity,
  };
}

const rest = () => ({
  transform: "translate(0px, 0px) scale(1)",
  clipPath: `inset(0px 0px 0px 0px round ${getComputedStyle(ui.media).getPropertyValue("--round").trim() || "8px"})`,
  opacity: 1,
});

/** Runs from wherever the picture is now, so closing can interrupt opening. */
function move(to, from, timing) {
  let start = from;
  if (!start) {
    const now = getComputedStyle(ui.media);
    start = { transform: now.transform, clipPath: now.clipPath, opacity: now.opacity };
    if (start.transform === "none") start = rest();
  }
  moving?.cancel();
  moving = ui.media.animate([start, to], timing);
  return moving.finished.catch(() => null);
}

/* ---- Open and close ----------------------------------------------------- */

/** A still of what the tile shows this instant, to hold until the film runs. */
function still(media) {
  if (media instanceof HTMLVideoElement) {
    if (media.readyState >= 2) {
      const canvas = document.createElement("canvas");
      canvas.width = media.videoWidth;
      canvas.height = media.videoHeight;
      canvas.getContext("2d").drawImage(media, 0, 0);
      return canvas;
    }
    const poster = new Image();
    poster.src = media.poster;
    poster.alt = "";
    return poster;
  }
  const copy = new Image();
  copy.decoding = "sync";
  copy.src = media.currentSrc || media.src;
  copy.alt = media.alt;
  return copy;
}

function ratioOf({ media, frame }) {
  const w = media.videoWidth || media.naturalWidth;
  const h = media.videoHeight || media.naturalHeight;
  return w && h ? w / h : frame.offsetWidth / frame.offsetHeight;
}

function open(next) {
  if (dialog.open) return;
  tile = next;
  const { media, frame } = tile;
  const film = media instanceof HTMLVideoElement;
  const label = media.getAttribute("aria-label") || media.alt || "";

  dialog.setAttribute("aria-label", label);
  dialog.toggleAttribute("data-film", film);
  dialog.style.setProperty("--ar", ratioOf(tile).toFixed(4));
  ui.media.replaceChildren(still(media));
  if (film) load(media, label);
  else if (media.dataset.full) {
    const full = new Image();
    full.alt = "";
    full.src = media.dataset.full;
    full.decode().then(() => { if (tile === next) ui.media.append(full); }).catch(() => {});
  }

  stopScroll();
  // An open dialog covers everything outside it, the pointer's dot too.
  if (cursor) dialog.append(cursor);
  dialog.showModal();
  dialog.focus({ preventScroll: true });

  const from = motionAllowed() ? overTile() : null;
  frame.style.visibility = "hidden";
  dialog.dataset.state = "open";
  if (from) move(rest(), from, GROW);
  else move(rest(), { ...rest(), opacity: 0 }, FADE);
  window.dispatchEvent(new Event("cursor:refresh"));

  // The first frame draws the film and the blur, which takes a moment. Set
  // off after it, so the start of the movement is never skipped.
  const opening = moving;
  opening.pause();
  requestAnimationFrame(() => requestAnimationFrame(() => { if (moving === opening) opening.play(); }));
}

async function close() {
  if (!dialog.open || dialog.dataset.state !== "open") return;
  dialog.dataset.state = "closing";
  video?.pause();

  const to = motionAllowed() ? overTile() : null;
  await (to ? move(to, null, SHRINK) : move({ ...rest(), opacity: 0 }, null, FADE));
  if (dialog.open) dialog.close();
}

/** Every way out ends here, also the browser closing the dialog by itself. */
function closed() {
  cancelAnimationFrame(frameId);
  frameId = 0;
  seeking = false;
  if (tile) {
    const { frame, media, button, keyboard } = tile;
    frame.style.visibility = "";
    button.focus({ preventScroll: true, focusVisible: keyboard });
    if (video && media instanceof HTMLVideoElement) {
      // The wall carries on from where the popup stopped.
      if (!media.dataset.full && media.readyState) media.currentTime = video.currentTime;
      if (media.dataset.seen === "true" && motionAllowed()) media.play().catch(() => {});
    }
  }
  if (video) { video.pause(); video.removeAttribute("src"); video.load(); }
  video = null;
  tile = null;
  moving?.cancel();
  moving = null;
  ui.media.replaceChildren();
  delete dialog.dataset.state;
  if (cursor) document.body.prepend(cursor);
  window.dispatchEvent(new Event("cursor:refresh"));
  startScroll();
}

/* ---- The film ----------------------------------------------------------- */

function load(media, label) {
  media.pause();
  const film = document.createElement("video");
  video = film;
  film.playsInline = true;
  film.loop = true;
  film.preload = "auto";
  film.setAttribute("aria-label", label);
  film.volume = sound.level;
  film.muted = !sound.on;
  // iOS leaves the volume to the buttons on the phone.
  dialog.toggleAttribute("data-fixed-volume", Math.abs(film.volume - sound.level) > 0.01);

  const at = media.dataset.full ? 0 : media.currentTime;
  film.addEventListener("loadedmetadata", () => {
    if (at) film.currentTime = at;
    dialog.style.setProperty("--ar", (film.videoWidth / film.videoHeight).toFixed(4));
    paint();
  });
  ["play", "pause", "seeked", "volumechange", "durationchange"].forEach((type) => film.addEventListener(type, paint));
  film.addEventListener("error", () => { if (video === film) dialog.removeAttribute("data-film"); });
  film.addEventListener("click", toggle);
  film.src = media.dataset.full || media.currentSrc || media.src;
  ui.media.append(film);
  play();
  paint();
}

function play() {
  const film = video;
  film?.play().catch((error) => {
    // Sound without a fresh click can be refused: play on without it.
    if (error.name !== "NotAllowedError" || film.muted) return;
    film.muted = true;
    film.play().catch(() => {});
  });
}

function toggle() {
  if (!video) return;
  if (video.paused) play();
  else video.pause();
}

function seek(to) {
  const { duration } = video;
  if (!Number.isFinite(duration)) return;
  video.currentTime = Math.min(duration - 0.05, Math.max(0, to));
  paint();
}

function setVolume(level) {
  sound.level = level > 0 ? level : sound.level;
  sound.on = level > 0;
  video.volume = level > 0 ? level : video.volume;
  video.muted = !sound.on;
}

function toggleSound() {
  sound.on = video.muted;
  video.volume = sound.level;
  video.muted = !sound.on;
}

/** Writes the bar from the film, every frame while it plays. */
function paint() {
  cancelAnimationFrame(frameId);
  frameId = 0;
  if (!video) return;
  const running = !video.paused || (seeking && resume);
  const duration = Number.isFinite(video.duration) ? video.duration : 0;
  const now = seeking ? Number(ui.seek.value) : video.currentTime;

  dialog.toggleAttribute("data-playing", running);
  dialog.toggleAttribute("data-muted", video.muted);
  set(ui.play, "aria-label", running ? "Pause" : "Play");
  set(ui.sound, "aria-label", video.muted ? "Turn sound on" : "Turn sound off");

  if (duration) {
    ui.seek.max = duration;
    if (!seeking) ui.seek.value = now;
    ui.seek.style.setProperty("--fill", (now / duration).toFixed(4));
  }
  const time = `${clock(now)} / ${clock(duration)}`;
  if (ui.time.textContent !== time) {
    ui.time.textContent = time;
    ui.seek.setAttribute("aria-valuetext", `${clock(now)} of ${clock(duration)}`);
  }
  const level = video.muted ? 0 : video.volume;
  if (document.activeElement !== ui.volume || Number(ui.volume.value) !== level) ui.volume.value = level;
  ui.volume.style.setProperty("--fill", level);

  if (!video.paused) frameId = requestAnimationFrame(paint);
}

const set = (el, name, value) => { if (el.getAttribute(name) !== value) el.setAttribute(name, value); };

function onSeek() {
  if (!video) return;
  if (!seeking) {
    seeking = true;
    resume = !video.paused;
    video.pause();
  }
  video.currentTime = Math.min(Number(ui.seek.value), (video.duration || 0) - 0.05);
  paint();
}

function onSeekEnd() {
  if (!seeking) return;
  seeking = false;
  if (resume) play();
  paint();
}

/* ---- Keys --------------------------------------------------------------- */

const PAGE_KEYS = new Set([" ", "ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"]);

function onKey(event) {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  const { key, target } = event;
  const onButton = target.closest("button");
  const onVolume = target === ui.volume;

  if (video && !onVolume && (key === "ArrowLeft" || key === "ArrowRight")) {
    event.preventDefault();
    seek(video.currentTime + (key === "ArrowLeft" ? -SKIP : SKIP));
  } else if (video && (key === "k" || (key === " " && !onButton))) {
    event.preventDefault();
    if (!event.repeat) toggle();
  } else if (video && key === "m") {
    if (!event.repeat) toggleSound();
  } else if (PAGE_KEYS.has(key) && !onButton && target.type !== "range") {
    event.preventDefault();   // the page behind stays where it is
  }
}

/* ---- Wiring ------------------------------------------------------------- */

const on = (el, type, fn, options) => {
  el.addEventListener(type, fn, options);
  cleanups.push(() => el.removeEventListener(type, fn, options));
};

function build() {
  dialog = document.createElement("dialog");
  dialog.className = "viewer";
  dialog.tabIndex = -1;
  dialog.dataset.ground = "dark";
  dialog.innerHTML = MARKUP;
  document.body.append(dialog);
  const get = (name) => dialog.querySelector(`[data-${name}]`);
  ui = {
    media: dialog.querySelector(".viewer__media"),
    play: get("play"), seek: get("seek"), time: get("time"),
    sound: get("sound"), volume: get("volume"),
  };

  on(get("close"), "click", close);
  on(dialog, "click", (event) => {
    if (event.target === dialog || event.target.classList.contains("viewer__ground")) close();
  });
  on(dialog, "cancel", (event) => { event.preventDefault(); close(); });
  on(dialog, "close", closed);
  on(dialog, "keydown", onKey);
  // The page behind must not scroll. The sliders keep their own touch.
  on(dialog, "wheel", (event) => event.preventDefault(), { passive: false });
  on(dialog, "touchmove", (event) => {
    if (event.target.type !== "range") event.preventDefault();
  }, { passive: false });

  on(ui.play, "click", toggle);
  on(ui.sound, "click", toggleSound);
  on(ui.seek, "input", onSeek);
  on(ui.seek, "change", onSeekEnd);
  on(ui.volume, "input", () => video && setVolume(Number(ui.volume.value)));
}

export function init(root = document) {
  const frames = [...root.querySelectorAll("[data-masonry] .creative-wall__frame")];
  if (!frames.length || typeof HTMLDialogElement === "undefined") return () => {};
  build();
  cursor = root.querySelector("[data-cursor]");

  // Films in the wall only run while they are on screen.
  observer = new IntersectionObserver((entries) => entries.forEach(({ target, isIntersecting }) => {
    target.dataset.seen = String(isIntersecting);
    if (isIntersecting && motionAllowed() && tile?.media !== target) target.play().catch(() => {});
    else target.pause();
  }), { threshold: 0.2 });

  frames.forEach((frame) => {
    const media = frame.querySelector("video, img");
    if (!media) return;
    const film = media instanceof HTMLVideoElement;
    if (film) { media.muted = true; observer.observe(media); }

    const button = document.createElement("button");
    button.type = "button";
    button.className = "creative-wall__open";
    button.dataset.cursorLabel = film ? "Play" : "View";
    button.setAttribute("aria-label", `${film ? "Play" : "View"}: ${media.getAttribute("aria-label") || media.alt || "ad"}`);
    button.setAttribute("aria-haspopup", "dialog");
    frame.append(button);
    cleanups.push(() => button.remove());
    // A click from the keyboard has no pointer count: it gets its ring back.
    on(button, "click", (event) => open({ frame, media, button, keyboard: event.detail === 0 }));
  });

  return destroy;
}

export function destroy() {
  if (dialog?.open) dialog.close();
  observer?.disconnect();
  observer = null;
  cleanups.forEach((fn) => fn());
  cleanups = [];
  dialog?.remove();
  dialog = cursor = null;
}
