/**
 * Changes to a deck's slides and boxes (the slides plan, section 9 of
 * docs/documents-plan.md, pull request 1), each answering a new deck and
 * leaving the old one as it was, so the editor's Ctrl+Z keeps every step:
 * adding a slide in a layout, duplicating, deleting, hiding and reordering
 * slides (drag in the slides list, as in PowerPoint and Google Slides),
 * pasting copied slides, and on one slide adding, changing, duplicating,
 * deleting and restacking boxes. A deck keeps at least one slide and at most
 * MAX_SLIDES, a slide at most MAX_BOXES boxes; a change that would break a
 * limit answers the deck unchanged. Pure.
 */

import { offsetCopy } from "./geometry";
import { applyLayout, newSlide, type LayoutId } from "./layouts";
import { MAX_BOXES, MAX_SLIDES, newSlideId, type Box, type Deck, type Slide, type Theme } from "./model";

type NewId = () => string;

const indexOf = (deck: Deck, slideId: string) => deck.slides.findIndex((s) => s.id === slideId);

/** A copy of a slide with new ids for it and its boxes, so it can sit in the same deck. */
export function copySlide(slide: Slide, newId: NewId = newSlideId): Slide {
  return { ...structuredClone(slide), id: newId(), boxes: slide.boxes.map((b) => ({ ...structuredClone(b), id: newId() })) };
}

/** The deck with a new slide in a layout after the slide named (or at the end), and the new slide's id. */
export function addSlide(deck: Deck, layout: LayoutId, afterId: string | null, newId: NewId = newSlideId): { deck: Deck; slideId: string | null } {
  if (deck.slides.length >= MAX_SLIDES) return { deck, slideId: null };
  const after = afterId === null ? deck.slides.length - 1 : indexOf(deck, afterId);
  if (afterId !== null && after === -1) return { deck, slideId: null };
  const slide = newSlide(layout, newId);
  const slides = [...deck.slides];
  slides.splice(after + 1, 0, slide);
  return { deck: { ...deck, slides }, slideId: slide.id };
}

/** The deck with copies of slides pasted after the slide named, each with new ids, as many as the limit allows; and the first copy's id. */
export function pasteSlides(deck: Deck, copied: Slide[], afterId: string, newId: NewId = newSlideId): { deck: Deck; slideId: string | null } {
  const at = indexOf(deck, afterId);
  const room = MAX_SLIDES - deck.slides.length;
  if (at === -1 || room <= 0 || copied.length === 0) return { deck, slideId: null };
  const copies = copied.slice(0, room).map((s) => copySlide(s, newId));
  const slides = [...deck.slides];
  slides.splice(at + 1, 0, ...copies);
  return { deck: { ...deck, slides }, slideId: copies[0]!.id };
}

/** The deck with a copy of a slide just after it, and the copy's id. */
export function duplicateSlide(deck: Deck, slideId: string, newId: NewId = newSlideId): { deck: Deck; slideId: string | null } {
  const slide = deck.slides.find((s) => s.id === slideId);
  return slide ? pasteSlides(deck, [slide], slideId, newId) : { deck, slideId: null };
}

/** The deck without a slide; the last slide is never deleted. */
export function deleteSlide(deck: Deck, slideId: string): Deck {
  if (deck.slides.length <= 1 || indexOf(deck, slideId) === -1) return deck;
  return { ...deck, slides: deck.slides.filter((s) => s.id !== slideId) };
}

/** The deck with a slide moved to another place in the list, counted in the list as it is before the move. */
export function moveSlide(deck: Deck, slideId: string, to: number): Deck {
  const from = indexOf(deck, slideId);
  if (from === -1) return deck;
  const target = Math.max(0, Math.min(deck.slides.length - 1, to));
  if (target === from) return deck;
  const slides = [...deck.slides];
  const [slide] = slides.splice(from, 1);
  slides.splice(target, 0, slide!);
  return { ...deck, slides };
}

/** The deck with a slide hidden from a show, or shown again. */
export function setHidden(deck: Deck, slideId: string, hidden: boolean): Deck {
  return changeSlide(deck, slideId, (s) => {
    const rest = { ...s };
    delete rest.hidden;
    return hidden ? { ...rest, hidden: true } : rest;
  });
}

/** The deck with a slide's speaker notes; empty notes are none. */
export function setNotes(deck: Deck, slideId: string, notes: string): Deck {
  return changeSlide(deck, slideId, (s) => {
    const rest = { ...s };
    delete rest.notes;
    return notes.trim() === "" ? rest : { ...rest, notes };
  });
}

/** The deck with a slide put into another layout (./layouts.ts, applyLayout). */
export function setLayout(deck: Deck, slideId: string, layout: LayoutId, newId: NewId = newSlideId): Deck {
  return changeSlide(deck, slideId, (s) => {
    const next = applyLayout(s, layout, newId);
    return next.boxes.length > MAX_BOXES ? s : next;
  });
}

/** The deck in another theme. */
export function setTheme(deck: Deck, theme: Theme): Deck {
  return deck.theme === theme ? deck : { ...deck, theme };
}

/** The deck with one slide changed. */
export function changeSlide(deck: Deck, slideId: string, change: (slide: Slide) => Slide): Deck {
  const at = indexOf(deck, slideId);
  if (at === -1) return deck;
  const slides = [...deck.slides];
  slides[at] = change(slides[at]!);
  return { ...deck, slides };
}

/** The deck with a box added on top of a slide's others. */
export function addBox(deck: Deck, slideId: string, box: Box): Deck {
  return changeSlide(deck, slideId, (s) => (s.boxes.length >= MAX_BOXES ? s : { ...s, boxes: [...s.boxes, box] }));
}

/** The deck with one box on a slide changed, in its place in the stack. */
export function changeBox(deck: Deck, slideId: string, boxId: string, change: (box: Box) => Box): Deck {
  return changeSlide(deck, slideId, (s) => ({ ...s, boxes: s.boxes.map((b) => (b.id === boxId ? change(b) : b)) }));
}

/** The deck without a box. */
export function deleteBox(deck: Deck, slideId: string, boxId: string): Deck {
  return changeSlide(deck, slideId, (s) => ({ ...s, boxes: s.boxes.filter((b) => b.id !== boxId) }));
}

/** The deck with copies of boxes pasted on a slide, each with a new id, a little down and to the right of where it was; and the copies' ids. */
export function pasteBoxes(deck: Deck, slideId: string, copied: Box[], newId: NewId = newSlideId): { deck: Deck; boxIds: string[] } {
  const slide = deck.slides.find((s) => s.id === slideId);
  if (!slide) return { deck, boxIds: [] };
  const copies = copied.slice(0, Math.max(0, MAX_BOXES - slide.boxes.length)).map((b) => offsetCopy({ ...structuredClone(b), id: newId() }));
  if (copies.length === 0) return { deck, boxIds: [] };
  return { deck: changeSlide(deck, slideId, (s) => ({ ...s, boxes: [...s.boxes, ...copies] })), boxIds: copies.map((b) => b.id) };
}

/** The deck with a box brought to the front of a slide (drawn last) or sent to the back (drawn first). */
export function restackBox(deck: Deck, slideId: string, boxId: string, to: "front" | "back"): Deck {
  return changeSlide(deck, slideId, (s) => {
    const box = s.boxes.find((b) => b.id === boxId);
    if (!box) return s;
    const others = s.boxes.filter((b) => b.id !== boxId);
    return { ...s, boxes: to === "front" ? [...others, box] : [box, ...others] };
  });
}

/** The deck a person gets from New presentation: one title slide, in the school's own theme. */
export function emptyDeck(newId: NewId = newSlideId): Deck {
  return { type: "slides", version: 1, theme: "school", slides: [newSlide("title", newId)] };
}

/** The slides a show goes through: every slide not hidden, in order. */
export function shownSlides(deck: Deck): Slide[] {
  return deck.slides.filter((s) => !s.hidden);
}
