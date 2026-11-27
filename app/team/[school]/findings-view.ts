/**
 * The findings Rahat read in a document or a photo of a school's case file,
 * as the Rahat team sees them (docs/adapting-plan.md, section 5.2, step 3;
 * pull request A5): each finding with its page, its kind, the document's own
 * words and what to look at, Rahat's own words beside a correction, the
 * ones struck out, and a line for the case's list. Pure, so it is tested
 * without rendering the page (vitest here cannot load a .tsx file).
 *
 * The case file is the Rahat team's alone (the owner's decisions 8 and 18):
 * these words are never shown to anyone at a school.
 */

import { NOT_A_SCHOOL_DOCUMENT, type FindingRead } from "@/lib/adapting/case-findings";
import { dayInIndia } from "../team-view";
import { READ_COPY } from "./reading-copy";

const w = READ_COPY.findings;

/** One record of a reading, as case_readings is read. */
export type ReadingRead = { id: string; source_id: string; reader: string; outcome: string; title: string | null; cut_short: boolean; added_at: string };

export type FindingView = {
  id: string;
  /** Its place among the standing findings, counted from 1, for the buttons' names; 0 for one struck out. */
  number: number;
  /** "Page 3", or "No page". */
  page: string;
  kind: string;
  /** The kind's key, for the correction's choice. */
  kindKey: string;
  sentence: string;
  /** The document's own words, as written; "" when none were given. */
  words: string;
  /** Why it needs a person's eye; null when Rahat was sure, or once a member corrected it. */
  unsure: string | null;
  /** Rahat's own sentence and kind beside a correction; null when it was not corrected. */
  asRead: string | null;
  /** "Corrected on 24 Nov 2026", or null. */
  correctedWords: string | null;
  /** "Struck out on 24 Nov 2026", or null for a standing finding. */
  struckWords: string | null;
};

export type FindingsView = {
  /** Whether Rahat has ever been asked to read this source into findings. */
  asked: boolean;
  /** "Rahat read this as Staff handbook 2026-27", from the last reading that read it; null when none did. */
  title: string | null;
  /** The facts under the heading: when it was read, how many findings, how many to look at. */
  facts: string[];
  /** What the member should know first: a file that says more than one reading holds, a last reading that did not finish. */
  notes: string[];
  standing: FindingView[];
  struck: FindingView[];
};

const kindWords = (kind: string) => w.kinds[kind] ?? kind;

/** In the document's order: by page (a finding with none last), then as Rahat read them. */
function documentOrder(a: FindingRead, b: FindingRead): number {
  return (a.page ?? Number.MAX_SAFE_INTEGER) - (b.page ?? Number.MAX_SAFE_INTEGER) || Date.parse(a.added_at) - Date.parse(b.added_at) || a.id.localeCompare(b.id);
}

function findingView(f: FindingRead, number: number): FindingView {
  const corrected = f.corrected_at !== null;
  return {
    id: f.id,
    number,
    page: f.page !== null ? w.page(f.page) : w.noPage,
    kind: kindWords(f.kind),
    kindKey: f.kind,
    sentence: f.sentence,
    words: f.words,
    // A member who corrected it has looked at it. One read right stays marked
    // until it can be stamped as checked (issue #1027).
    unsure: corrected ? null : f.unsure,
    asRead: corrected ? w.asRead(f.read_sentence, kindWords(f.read_kind)) : null,
    correctedWords: corrected ? w.corrected(dayInIndia(f.corrected_at!)) : null,
    struckWords: f.struck_at !== null ? w.struckOn(dayInIndia(f.struck_at)) : null,
  };
}

/** How many standing findings still need a person's eye: Rahat was unsure, and nobody corrected them. */
const toLookAt = (standing: readonly FindingRead[]) => standing.filter((f) => f.unsure !== null && f.corrected_at === null).length;

/** Newest first, by when it was recorded. */
const newestFirst = (a: ReadingRead, b: ReadingRead) => Date.parse(b.added_at) - Date.parse(a.added_at) || b.id.localeCompare(a.id);

/** Why a reading did not finish, in words, from the outcome the case recorded. */
function failedWords(outcome: string): string {
  if (outcome === "not_kept") return READ_COPY.findings.errors.keep;
  return w.failures[outcome] ?? w.failures.failed!;
}

/**
 * A source's findings, standing in the document's order and struck out
 * apart, with what the case's record of readings says of the last reading.
 */
export function findingsOf(sourceId: string, findings: readonly FindingRead[], readings: readonly ReadingRead[]): FindingsView {
  const own = findings.filter((f) => f.source_id === sourceId).sort(documentOrder);
  const standing = own.filter((f) => f.struck_at === null);
  const struck = own.filter((f) => f.struck_at !== null);
  const recorded = readings.filter((r) => r.source_id === sourceId && r.reader === "findings").sort(newestFirst);
  const lastRead = recorded.find((r) => r.outcome === "read") ?? null;
  const last = recorded[0] ?? null;

  const facts: string[] = [];
  if (lastRead) facts.push(w.readOn(dayInIndia(lastRead.added_at)));
  if (lastRead || standing.length > 0) {
    facts.push(w.count(standing.length));
    const look = toLookAt(standing);
    facts.push(look > 0 ? w.toLook(look) : w.noneToLook);
  }

  const notes: string[] = [];
  if (last && last.outcome !== "read") {
    const why = last.outcome === NOT_A_SCHOOL_DOCUMENT ? w.notSchool : w.lastFailed(failedWords(last.outcome));
    notes.push(standing.length > 0 ? `${why} ${w.fromBefore}` : why);
  } else if (lastRead && standing.length === 0) {
    notes.push(w.none);
  }
  if (lastRead?.cut_short) notes.push(w.cutShort);

  return {
    asked: recorded.length > 0 || own.length > 0,
    title: lastRead?.title ? w.readAs(lastRead.title) : null,
    facts,
    notes,
    standing: standing.map((f, i) => findingView(f, i + 1)),
    struck: struck.map((f) => findingView(f, 0)),
  };
}

/**
 * For the case's list: one line on what Rahat found in a document or a
 * photo ("Findings: 23, 4 to look at", or that the last reading did not
 * finish when nothing stands), or none when it was never read into findings. A note has none, and nor does a source that was removed.
 */
export function findingsLines(
  sources: readonly { id: string; kind: string; removed_at: string | null }[],
  findings: readonly FindingRead[],
  readings: readonly ReadingRead[],
): Map<string, string> {
  const lines = new Map<string, string>();
  for (const s of sources) {
    if (s.removed_at !== null || (s.kind !== "document" && s.kind !== "photo")) continue;
    const view = findingsOf(s.id, findings, readings);
    if (!view.asked) continue;
    const standing = findings.filter((f) => f.source_id === s.id && f.struck_at === null);
    // A reading that did not finish found nothing: "none" would say it did.
    const last = readings.filter((r) => r.source_id === s.id && r.reader === "findings").sort(newestFirst)[0];
    const unfinished = last !== undefined && last.outcome !== "read" && last.outcome !== NOT_A_SCHOOL_DOCUMENT;
    lines.set(s.id, standing.length === 0 && unfinished ? w.lineUnfinished : w.line(standing.length, toLookAt(standing)));
  }
  return lines;
}
