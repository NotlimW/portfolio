/**
 * films.js — the films in a case ([data-film]) and its lifecycle ([data-life]).
 *
 * A film loads and plays only while it is on screen, always muted to begin
 * with. Its sound button starts it over with sound, one film at a time, and
 * the sound goes off again when the film leaves the screen. With reduced
 * motion nothing plays by itself: every film gets the browser's controls.
 */

import { prefersReducedMotion } from "./motion-prefs.js";

const cleanups = [];

function setSound(film, on) {
  film.muted = !on;
  film.parentElement.querySelector(".cs-sound")?.setAttribute("aria-pressed", String(on));
}

export function init() {
  const films = [...document.querySelectorAll("[data-film]")];
  const life = document.querySelector("[data-life]");

  if (life) {
    const seen = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      life.classList.add("is-in");
      seen.disconnect();
    }, { threshold: 0.3 });
    seen.observe(life);
    cleanups.push(() => seen.disconnect());
  }

  if (!films.length) return destroy;

  if (prefersReducedMotion()) {
    films.forEach((film) => {
      film.controls = true;
      film.preload = "metadata";
      film.parentElement.querySelector(".cs-sound")?.remove();
    });
    return destroy;
  }

  const onScreen = new IntersectionObserver((entries) => entries.forEach(({ target, isIntersecting }) => {
    if (isIntersecting) {
      target.play().catch(() => {});
    } else {
      target.pause();
      setSound(target, false);
    }
  }), { threshold: 0.35 });
  films.forEach((film) => onScreen.observe(film));
  cleanups.push(() => onScreen.disconnect());

  const onClick = (event) => {
    const button = event.target.closest(".cs-sound");
    if (!button) return;
    const film = button.parentElement.querySelector("[data-film]");
    const on = film.muted;
    films.forEach((other) => other !== film && setSound(other, false));
    setSound(film, on);
    if (on) film.currentTime = 0;
    film.play().catch(() => {});
  };
  document.addEventListener("click", onClick);
  cleanups.push(() => document.removeEventListener("click", onClick));

  return destroy;
}

export function destroy() {
  cleanups.splice(0).forEach((undo) => undo());
}
