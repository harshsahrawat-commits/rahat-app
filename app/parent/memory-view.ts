/**
 * My memory on the parent side (the memory plan, pull request 5; decision 5:
 * parents keep notes and preferences, private to them): the parent's own
 * diary at one school, as GET /api/parent/memory answers it, put into what
 * the page shows. Laid out as a card per child (layout B, the owner's choice
 * of 1 November 2026): a card for each of their children at the school, even
 * one with nothing noted yet, then one for a child no longer linked to them,
 * one for what is about no child, and "What I prefer". A card shows its
 * newest notes; its link opens the card's whole list in place, with what is
 * no longer true kept apart. A parent's diary holds no promises and nothing
 * on the record: those are the staff side's.
 *
 * Kept out of the page so a test can read it: vitest here cannot render a
 * component.
 */

import { addText, cardEntries, openText, type CardEntry, type MemoryCard } from "@/components/memory/cards";
import { CARD_COPY } from "@/components/memory/copy";
import type { DiaryRow } from "@/components/memory/my-memory";
import { noteView, type NoteView } from "@/components/memory/note-views";
import { PARENT_COPY } from "./copy";

const COPY = PARENT_COPY.memory;

export type ParentNote = {
  view: NoteView;
  /** Which child it is about: "Riya Sharma", or "Not about a child". */
  heading: string;
  childId: string | null;
  /** The card it sits on: "child:<id>", "masked" (a child no longer linked), "none", or "ways" for a preference. */
  card: string;
};

function parentNote(row: DiaryRow): ParentNote {
  const named = !row.child_masked && row.student_id && row.child_name;
  const heading = row.child_masked ? COPY.noLongerLinked : named ? row.child_name! : COPY.notAboutChild;
  return {
    view: noteView({ ...row, on_record: false, mine: true, writer_name: null }),
    heading,
    childId: row.child_masked ? null : row.student_id,
    card: row.kind === "preference" ? "ways" : row.child_masked ? "masked" : named ? `child:${row.student_id}` : "none",
  };
}

export type ParentMemory = {
  notes: ParentNote[];
  notesClosed: ParentNote[];
  preferences: ParentNote[];
  preferencesClosed: ParentNote[];
};

/** The parent's diary at a school in the lists the page shows, each newest first as the endpoint sends it. */
export function parentMemory(rows: readonly DiaryRow[]): ParentMemory {
  const all = rows.map(parentNote);
  const notes = all.filter((n) => n.view.kind !== "preference");
  const preferences = all.filter((n) => n.view.kind === "preference");
  return {
    notes: notes.filter((n) => !n.view.closed),
    notesClosed: notes.filter((n) => n.view.closed),
    preferences: preferences.filter((n) => !n.view.closed),
    preferencesClosed: preferences.filter((n) => n.view.closed),
  };
}

/** A card's newest notes: the words and the day they were noted ("Noted Wednesday, 28 October 2026."). */
const entryOf = (n: ParentNote): CardEntry => ({
  entryId: n.view.entryId,
  body: n.view.body,
  tag: n.view.kind === "preference" ? "" : n.view.meta,
  closed: n.view.closed,
});

/** A card's heading, from its key; null for a card the parent holds nothing on. */
export function parentCardHeading(key: string, memory: ParentMemory, children: readonly { id: string; fullName: string }[]): string | null {
  if (key === "ways") return COPY.preferencesHeading;
  if (key === "masked") return COPY.noLongerLinkedCard;
  if (key === "none") return COPY.notAboutChild;
  const id = key.startsWith("child:") ? key.slice("child:".length) : null;
  const child = children.find((c) => c.id === id);
  if (child) return child.fullName;
  return [...memory.notes, ...memory.notesClosed].find((n) => n.card === key)?.heading ?? null;
}

/**
 * The cards of one school's diary: a card for each of the parent's children
 * there, in the family list's order, even with nothing noted yet; then a
 * child they wrote about who is not among them, a child no longer linked,
 * what is about no child, and "What I prefer". A card counts and shows what
 * still holds; its link opens its whole list in place, so it carries no
 * address. A card whose notes are all no longer true keeps its link, to
 * those notes, so nothing the parent wrote is out of reach.
 */
export function parentCards(memory: ParentMemory, children: readonly { id: string; fullName: string; classLabel: string | null }[]): MemoryCard[] {
  const group = (notes: readonly ParentNote[]) => {
    const groups = new Map<string, ParentNote[]>();
    for (const n of notes) {
      const list = groups.get(n.card);
      if (list) list.push(n);
      else groups.set(n.card, [n]);
    }
    return groups;
  };
  const current = group(memory.notes);
  const closed = group(memory.notesClosed);
  const card = (key: string, heading: string, sub: (n: number) => string): MemoryCard => {
    const list = current.get(key) ?? [];
    const gone = closed.get(key)?.length ?? 0;
    return {
      key,
      heading,
      sub: sub(list.length),
      entries: cardEntries(list, entryOf),
      link: list.length > 0 ? { text: openText(list.length), href: null } : gone > 0 ? { text: CARD_COPY.seeClosed(gone), href: null } : null,
      empty: list.length === 0 && gone > 0 ? CARD_COPY.nothingTrue : CARD_COPY.nothingYet,
    };
  };
  // A count only of what still holds, so a card of closed notes alone says none.
  const count = (n: number) => (n === 0 ? "" : CARD_COPY.count(n));
  const listed = new Set(children.map((c) => `child:${c.id}`));
  const cards = children.map((c) =>
    card(`child:${c.id}`, c.fullName, (n) => (n === 0 ? (c.classLabel ?? "") : c.classLabel ? CARD_COPY.place(c.classLabel, n) : CARD_COPY.count(n))),
  );
  // Newest first, as the endpoint sends them: what still holds before what does not.
  const others = new Map<string, string>();
  for (const n of [...memory.notes, ...memory.notesClosed]) {
    if (n.card.startsWith("child:") && !listed.has(n.card) && !others.has(n.card)) others.set(n.card, n.heading);
  }
  for (const [key, heading] of others) cards.push(card(key, heading, count));
  const holds = (key: string) => current.has(key) || closed.has(key);
  if (holds("masked")) cards.push(card("masked", COPY.noLongerLinkedCard, count));
  if (holds("none")) cards.push(card("none", COPY.notAboutChild, count));
  cards.push({
    key: "ways",
    heading: COPY.preferencesHeading,
    sub: "",
    entries: cardEntries(memory.preferences, entryOf),
    link: { text: addText(memory.preferences.length), href: null },
    empty: COPY.preferencesNone,
  });
  return cards;
}

/** One card's whole list: what still holds, newest first, and what is no longer true, apart. */
export function parentCardNotes(memory: ParentMemory, key: string): { notes: ParentNote[]; closed: ParentNote[] } {
  if (key === "ways") return { notes: memory.preferences, closed: memory.preferencesClosed };
  return { notes: memory.notes.filter((n) => n.card === key), closed: memory.notesClosed.filter((n) => n.card === key) };
}
