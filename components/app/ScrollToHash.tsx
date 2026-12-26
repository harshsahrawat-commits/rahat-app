"use client";

/**
 * Brings the part of a page that a link names into view once the page has
 * arrived, as a link to one child's part of the Students list does. The browser and Next.js jump to a link's #part
 * as soon as the page starts to show, but a set-up page streams in behind its
 * loading line (app/[school]/admin/loading.tsx), so at that moment the part is
 * not there yet and the page stays at the top. Drawn inside the page, this
 * runs only once the page's content is in.
 *
 * A part that arrives after the rest of its page holds one of its own, naming
 * itself in `only`: a link to another part has already landed by then, and the
 * person may have moved on.
 *
 * On the family's page of a child each section arrives by itself, so what loads
 * above the part pushes it down after the jump, and "See results" from the
 * family's home left the mother in the attendance. With `settle` the part is
 * brought back each time the page grows, until she scrolls, taps, types or goes
 * back. The limit is long because on a slow phone the sections take many
 * seconds, and it ends there so that nothing moves a page she has long been
 * reading.
 *
 * A mother of one child is already on the child's page when she presses "See
 * results" (it is her home), so the link changes only the # and nothing here
 * would run again. With `settle` a press on such a link starts it afresh; the
 * part is read from the link itself, because the address changes a moment later.
 */

import { useEffect } from "react";

const SETTLE_MS = 20_000;
const HERS = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

/** The id a #part names; a hand-typed one that is not valid encoding is looked for as it is. */
function partOf(hash: string): string {
  const id = hash.slice(1);
  try {
    return decodeURIComponent(id);
  } catch {
    return id;
  }
}

/**
 * At once rather than the page's smooth scroll: the person asked for this
 * part, and a long glide down the page reads as the page moving.
 */
function bring(id: string): void {
  document.getElementById(id)?.scrollIntoView({ block: "start", behavior: "instant" });
}

/** Brings the part back each time the page grows, until she does something, the limit passes or it is stopped. */
function keepInView(id: string): () => void {
  // Where the part, the page and its height stood after the last time it was brought back.
  let was = { part: 0, page: 0, height: 0 };
  // A part that has not arrived has no place in the page: 0, so that her moving the page does not read as the part moving.
  const now = () => {
    const part = document.getElementById(id);
    return {
      part: part ? part.getBoundingClientRect().top + window.scrollY : 0,
      page: window.scrollY,
      height: document.body.offsetHeight,
    };
  };
  const go = () => {
    bring(id);
    was = now();
  };
  const grown = new ResizeObserver(go);
  grown.observe(document.body);
  // On a laptop the child's details stand beside the sections, and while they are the longer of the two a section can
  // grow with the page no taller: so each one above the part is watched too.
  const watchAbove = () => {
    for (let above = document.getElementById(id)?.previousElementSibling; above; above = above.previousElementSibling) grown.observe(above);
  };
  watchAbove();
  // A section that shows nothing until its read answers (Early collection) is put in later, so it is watched then
  // (#1685). Watching a new one calls go() once; watching one again does nothing. The part itself can be the one put in
  // later (School bus): the whole page is watched until it is there, since beside longer details the page may not grow
  // with it, and from then on its own column alone.
  let column = document.getElementById(id)?.parentElement ?? null;
  const putIn = new MutationObserver(() => {
    if (!column) {
      column = document.getElementById(id)?.parentElement ?? null;
      if (!column) return;
      putIn.disconnect();
      putIn.observe(column, { childList: true });
      go();
    }
    watchAbove();
  });
  putIn.observe(column ?? document.body, { childList: true, subtree: column === null });
  const stop = () => {
    putIn.disconnect();
    grown.disconnect();
    window.clearTimeout(timer);
    for (const event of HERS) window.removeEventListener(event, stop);
    window.removeEventListener("scroll", scrolled);
    window.removeEventListener("popstate", moved);
  };
  // A screen reader, or a tap on the phone's status bar, moves the page with none of the events above. The page moved
  // while the part stayed where it was in it: that was her, not a section arriving.
  const scrolled = () => {
    const is = now();
    if (Math.abs(is.page - was.page) > 1 && Math.abs(is.part - was.part) <= 1 && is.height === was.height) stop();
  };
  // Her Back button. A plain link, as under Rahat's answer, sends the same event for its own press, still naming the part.
  const moved = () => {
    if (partOf(window.location.hash) !== id) stop();
  };
  const timer = window.setTimeout(stop, SETTLE_MS);
  for (const event of HERS) window.addEventListener(event, stop, { passive: true });
  window.addEventListener("scroll", scrolled, { passive: true });
  window.addEventListener("popstate", moved);
  go();
  return stop;
}

export default function ScrollToHash({ only, settle = false }: { only?: string; settle?: boolean }) {
  useEffect(() => {
    let stop = () => {};
    const show = (hash: string) => {
      const id = partOf(hash);
      if (!id || (only !== undefined && id !== only)) return;
      if (!settle) return bring(id);
      stop();
      stop = keepInView(id);
    };
    show(window.location.hash);
    if (!settle) return;
    const pressed = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      if (link && link.origin === window.location.origin && link.pathname === window.location.pathname) show(link.hash);
    };
    window.addEventListener("click", pressed);
    return () => {
      window.removeEventListener("click", pressed);
      stop();
    };
  }, [only, settle]);
  return null;
}
