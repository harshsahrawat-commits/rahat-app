/**
 * What a page shows of the children a model thinks a teacher meant
 * (./meant.ts, docs/voice.md "A name Rahat could not place"): an offer for one
 * tap, worked out again from the page as it stands each time it is drawn, so
 * an offer that no longer fits is gone before she can press it.
 *
 * Pure: no React, no Supabase.
 */
import type { MarkValue } from "@/lib/marks/sheet";
import type { MeantChild } from "./ask-meant";
import { nameChange, putName, type NameChange } from "./doubtful-names";

type Row = { studentId: string; mark: MarkValue };

/** A mark whose name fitted no child, and the children it may be for, each with the mark they had when it was said. */
export type MarkOffer = { mark: string; children: Row[] };

/** The offer for a spoken mark; null when the model meant nobody, or nobody on the sheet as it stood when she spoke. */
export function markOffer(mark: string, meant: readonly MeantChild[], rowsThen: readonly Row[]): MarkOffer | null {
  const children = meant.flatMap((c) => rowsThen.filter((r) => r.studentId === c.id).map((r) => ({ studentId: r.studentId, mark: r.mark })));
  return children.length > 0 ? { mark, children } : null;
}

const same = (a: MarkValue, b: MarkValue) => a.kind === b.kind && (a.kind !== "marks" || b.kind !== "marks" || a.value === b.value);

/** The children still worth offering: one whose mark has changed since, said again or typed, has been dealt with. */
export function stillOffered(offer: MarkOffer, rowsNow: readonly Row[]): string[] {
  return offer.children.filter((c) => rowsNow.some((r) => r.studentId === c.studentId && same(r.mark, c.mark))).map((c) => c.studentId);
}

/** A word spoken into a box, and the names of the children it may mean. */
export type MeantWord = { word: string; children: string[] };

/** One question under the box: the words as heard, and what each button would write in their place. */
export type NameOffer = { heard: string; changes: NameChange[] };

/** The questions for the box as it stands: none for a word she has changed herself, or where the name would not fit in the box. */
export function nameOffers(box: string, words: readonly MeantWord[], max: number): NameOffer[] {
  const offers = new Map<string, NameChange[]>();
  for (const { word, children } of words) {
    for (const child of children) {
      const change = nameChange(box, word, child);
      if (!change || putName(box, change).length > max) continue;
      const mine = offers.get(change.heard) ?? [];
      if (!mine.some((c) => c.written === change.written)) offers.set(change.heard, [...mine, change]);
    }
  }
  return [...offers].map(([heard, changes]) => ({ heard, changes }));
}
