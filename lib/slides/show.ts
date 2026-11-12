/**
 * Presenting a deck (the slides plan, section 9 of docs/documents-plan.md,
 * pull request 4; Harsh's answer to Q3 of 11 November 2026): where a show
 * starts, how it moves, and the keys that move it, as PowerPoint and Google
 * Slides do. A show goes through the slides that are not hidden
 * (shownSlides), from the slide in view or from the first; after the last
 * comes a black screen that says the presentation has ended, as PowerPoint's
 * does, and one more step leaves. The deck can change while it is shown (a
 * colleague's newer version, or Rahat's change): the show stays on the slide
 * it was on, and a slide hidden or deleted meanwhile gives way to the one now
 * in its place. Speaker notes are never shown in a show; there is no
 * presenter view in version 1. Pure: SlideShow.tsx draws it.
 */

import { shownSlides } from "./edit";
import type { Deck, Slide } from "./model";

/**
 * Where a show is: on a shown slide, by its id, or on the black screen at the
 * end (id null); with its place among the shown slides when last seen, so a
 * slide that leaves the show gives way to the one now in its place.
 */
export type ShowAt = { id: string | null; i: number };

export type ShowMove = "next" | "previous" | "first" | "last" | "leave";

const on = (shown: Slide[], i: number): ShowAt => ({ id: shown[i]!.id, i });

/**
 * Where a show starts: from the first shown slide, or from the slide in view
 * (Google Slides' Present); past a hidden slide, the next shown slide after
 * it, or else the last before it. Null when every slide is hidden.
 */
export function showStart(deck: Deck, from: string | null): ShowAt | null {
  const shown = shownSlides(deck);
  if (shown.length === 0) return null;
  const at = from === null ? -1 : deck.slides.findIndex((s) => s.id === from);
  if (at === -1) return on(shown, 0);
  const pick = deck.slides.slice(at).find((s) => !s.hidden) ?? deck.slides.slice(0, at).findLast((s) => !s.hidden)!;
  return on(shown, shown.indexOf(pick));
}

/** The slide a show is on as the deck now stands, with its place among the shown slides; null on the black screen at the end, or when nothing is left to show. */
export function showSlide(deck: Deck, at: ShowAt): { slide: Slide; i: number; of: number } | null {
  const shown = shownSlides(deck);
  if (at.id === null || shown.length === 0) return null;
  const found = shown.findIndex((s) => s.id === at.id);
  const i = found === -1 ? Math.min(Math.max(0, at.i), shown.length - 1) : found;
  return { slide: shown[i]!, i, of: shown.length };
}

/** One move through a show; null leaves it (Esc, a step on from the black screen at the end, or nothing left to show). */
export function moveShow(deck: Deck, at: ShowAt, move: ShowMove): ShowAt | null {
  const shown = shownSlides(deck);
  if (move === "leave" || shown.length === 0) return null;
  const last = shown.length - 1;
  if (move === "first") return on(shown, 0);
  if (move === "last") return on(shown, last);
  const now = showSlide(deck, at);
  if (move === "next") {
    if (!now) return null;
    return now.i >= last ? { id: null, i: shown.length } : on(shown, now.i + 1);
  }
  // Back from the black screen is the last slide; back from the first stays there.
  if (!now) return on(shown, last);
  return on(shown, Math.max(0, now.i - 1));
}

/** The slide the editor shows once a show ends: the one it ended on, or the last shown slide when it ended on the black screen. */
export function slideAfterShow(deck: Deck, at: ShowAt): string | null {
  const now = showSlide(deck, at);
  if (now) return now.slide.id;
  return shownSlides(deck).at(-1)?.id ?? null;
}

type Key = { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey?: boolean };

/**
 * The keys that move a show, PowerPoint's and Google Slides' own: the arrow
 * keys, Page Down and Page Up (what a presentation clicker sends), Space,
 * Enter and Backspace, N and P, Home and End, and Esc to stop.
 */
export function showKey(e: Key): ShowMove | null {
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  switch (e.key) {
    case "ArrowRight":
    case "ArrowDown":
    case "PageDown":
    case " ":
    case "Enter":
    case "n":
    case "N":
      return "next";
    case "ArrowLeft":
    case "ArrowUp":
    case "PageUp":
    case "Backspace":
    case "p":
    case "P":
      return "previous";
    case "Home":
      return "first";
    case "End":
      return "last";
    case "Escape":
      return "leave";
    default:
      return null;
  }
}

/** Ctrl+Enter (⌘+Enter on a Mac) presents from the slide in view, and with Shift from the first, as Google Slides' keys do on a Mac. */
export function presentKey(e: Key): "here" | "start" | null {
  if (e.key !== "Enter" || e.altKey || !(e.ctrlKey || e.metaKey)) return null;
  return e.shiftKey ? "start" : "here";
}

/** A finger swiped across a smart board or a tablet: to the left moves on, to the right goes back, as a phone's photos do; anything shorter or steeper is a tap. */
export function swipeMove(dx: number, dy: number): ShowMove | null {
  if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy) * 1.5) return null;
  return dx < 0 ? "next" : "previous";
}

/** The largest 16:9 slide that fits a screen, in whole pixels. */
export function showWidth(screenW: number, screenH: number): number {
  return Math.max(1, Math.floor(Math.min(screenW, (screenH * 16) / 9)));
}
