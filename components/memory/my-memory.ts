/**
 * My memory on the staff side (the memory plan, pull request 5; layout A, one
 * list, newest first): what a member of staff wrote in Rahat, put into the
 * lists the page shows. The rows come from the database's own reads, which
 * answer only what this reader may see: their own diary (my_memory_list,
 * migration 20261031120000) and their own current notes on record about the
 * children and applications they still reach (record_notes' row rule).
 *
 * - The main list holds notes and promises from the diary and the notes put
 *   on the record, newest first. Each says what it is about and who reads it.
 * - "Coming up" holds the promises still to keep, soonest first.
 * - "How I like to work" holds the preferences.
 *
 * The filter (words, a child, a kind, and whether to show what is no longer
 * true) travels in the address, so it works without the browser running
 * anything. Search through Supermemory comes later (pull request 8); until
 * then the words are matched in the person's own entries.
 *
 * Kept out of the page so a test can read it: vitest here cannot render a
 * component.
 */

import { todayInIndia } from "@/lib/attendance/register";
import { dayWithWeekday } from "@/lib/school/dates";
import { MY_MEMORY_COPY } from "./copy";
import { noteView, type NoteView } from "./note-views";

const COPY = MY_MEMORY_COPY;

/** A row of my_memory_list: one current version of the person's own diary. */
export type DiaryRow = {
  entry_id: string;
  kind: string;
  body: string;
  about_on: string;
  until_on: string | null;
  due_on: string | null;
  done_at: string | null;
  noted_at: string;
  corrected: boolean;
  student_id: string | null;
  child_name: string | null;
  child_masked: boolean;
  section_id: string | null;
  section: string | null;
  application_id: string | null;
  staff_id: string | null;
  colleague: string | null;
};

/** One of the person's own current notes on record, with the child's name when it is about a child. */
export type OwnRecordRow = {
  id: string;
  student_id: string | null;
  application_id: string | null;
  body: string;
  about_on: string;
  until_on: string | null;
  noted_at: string;
  corrected: boolean;
  child_name: string | null;
};

export type MemoryKindFilter = "all" | "notes" | "promises" | "record";

export type MemoryItem = {
  view: NoteView;
  /** What it is about: "Priya Singh", "Section 8-B", "Not about a child". */
  heading: string;
  /** Who reads it: "Only you", "On the record: read by the staff who teach Priya". */
  readers: string;
  /** The child it is about, for the filter; null when it is about no child the person reaches. */
  childId: string | null;
  childName: string | null;
  group: Exclude<MemoryKindFilter, "all">;
  notedAt: string;
};

const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

function aboutDiary(row: DiaryRow, sectionWord: string): string {
  if (row.child_masked) return COPY.aboutMasked;
  if (row.student_id && row.child_name) return row.child_name;
  if (row.section_id && row.section) return COPY.aboutSection(sectionWord, row.section);
  if (row.application_id) return COPY.aboutApplication;
  if (row.staff_id && row.colleague) return COPY.aboutColleague(row.colleague);
  return COPY.notAboutChild;
}

/** A diary note or promise as the list shows it. */
export function diaryItem(row: DiaryRow, sectionWord: string): MemoryItem {
  return {
    view: noteView({ ...row, on_record: false, mine: true, writer_name: null }),
    heading: aboutDiary(row, sectionWord),
    readers: COPY.onlyYou,
    childId: row.child_masked ? null : row.student_id,
    childName: row.child_masked ? null : row.child_name,
    group: row.kind === "commitment" ? "promises" : "notes",
    notedAt: row.noted_at,
  };
}

/** A note the person put on the record, as the list shows it. */
export function recordItem(row: OwnRecordRow): MemoryItem {
  // A child whose name the reader can no longer read is named as such.
  const child = row.student_id ? row.child_name : null;
  const heading = row.student_id
    ? (child ?? COPY.aboutMasked)
    : row.application_id
      ? COPY.aboutApplication
      : COPY.notAboutChild;
  const readers = child ? COPY.onRecordChild(firstName(child)) : row.application_id ? COPY.onRecordApplication : COPY.onRecordPlain;
  return {
    view: noteView({
      entry_id: row.id,
      on_record: true,
      mine: true,
      kind: "note",
      body: row.body,
      about_on: row.about_on,
      until_on: row.until_on,
      due_on: null,
      done_at: null,
      noted_at: row.noted_at,
      corrected: row.corrected,
      writer_name: null,
    }),
    heading,
    readers,
    childId: child ? row.student_id : null,
    childName: child,
    group: "record",
    notedAt: row.noted_at,
  };
}

/** The main list: notes, promises and notes on record, newest first; preferences are listed apart. */
export function memoryItems(diary: readonly DiaryRow[], record: readonly OwnRecordRow[], sectionWord: string): MemoryItem[] {
  const items = [
    ...diary.filter((r) => r.kind !== "preference").map((r) => diaryItem(r, sectionWord)),
    ...record.map(recordItem),
  ];
  return items.sort((a, b) => (a.notedAt < b.notedAt ? 1 : a.notedAt > b.notedAt ? -1 : a.view.entryId.localeCompare(b.view.entryId)));
}

export type MemoryFilter = {
  /** Words to find, as typed. */
  words: string;
  /** "" for any child, "none" for notes about no child, or a child's id. */
  about: string;
  kind: MemoryKindFilter;
  /** Whether what is no longer true is shown too. */
  closed: boolean;
  /** How many items show. */
  shown: number;
};

/** How many items show at first, and how many more each "Show older" adds. */
export const PAGE_SIZE = 20;
const MAX_SHOWN = 2000;

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

/** The filter as the address carries it; anything unexpected falls back to showing everything current. */
export function readFilter(query: Record<string, string | string[] | undefined>): MemoryFilter {
  const kind = one(query.kind);
  const shown = Number.parseInt(one(query.shown), 10);
  return {
    words: one(query.q).trim().slice(0, 200),
    about: one(query.about),
    kind: kind === "notes" || kind === "promises" || kind === "record" ? kind : "all",
    closed: one(query.closed) === "1",
    shown: Number.isInteger(shown) && shown > 0 ? Math.min(shown, MAX_SHOWN) : PAGE_SIZE,
  };
}

/** The address of the page with this filter, leaving out what is as it starts. */
export function filterHref(base: string, f: MemoryFilter): string {
  const q = new URLSearchParams();
  if (f.words) q.set("q", f.words);
  if (f.about) q.set("about", f.about);
  if (f.kind !== "all") q.set("kind", f.kind);
  if (f.closed) q.set("closed", "1");
  if (f.shown !== PAGE_SIZE) q.set("shown", String(f.shown));
  const s = q.toString();
  return s ? `${base}?${s}` : base;
}

/** The items the filter keeps, still newest first. */
export function filterItems(items: readonly MemoryItem[], f: MemoryFilter): MemoryItem[] {
  const words = f.words.toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter((item) => {
    if (!f.closed && item.view.closed) return false;
    if (f.kind !== "all" && item.group !== f.kind) return false;
    if (f.about === "none" ? item.childId !== null : f.about !== "" && item.childId !== f.about) return false;
    if (words.length === 0) return true;
    const text = `${item.view.body} ${item.heading}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

/** The children the person has written about, for the filter, by name. */
export function childChoices(items: readonly MemoryItem[]): { id: string; name: string }[] {
  const byId = new Map<string, string>();
  for (const item of items) if (item.childId && item.childName) byId.set(item.childId, item.childName);
  return [...byId].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, "en"));
}

export type ComingUp = { entryId: string; body: string; when: string; overdue: boolean };

/** The promises still to keep, soonest first: not done and still true. */
export function comingUp(diary: readonly DiaryRow[], today: string = todayInIndia()): ComingUp[] {
  return diary
    .filter((r) => r.kind === "commitment" && r.due_on && !r.done_at && !r.until_on)
    .sort((a, b) => (a.due_on! < b.due_on! ? -1 : a.due_on! > b.due_on! ? 1 : a.noted_at.localeCompare(b.noted_at)))
    .map((r) => {
      const day = dayWithWeekday(r.due_on!) ?? r.due_on!;
      const overdue = r.due_on! < today;
      return { entryId: r.entry_id, body: r.body, when: overdue ? COPY.wasDue(day) : COPY.dueBy(day), overdue };
    });
}

/** "How I like to work": the preferences still true, newest first, and those that are not, apart. */
export function preferences(diary: readonly DiaryRow[], sectionWord: string): { current: MemoryItem[]; closed: MemoryItem[] } {
  const all = diary.filter((r) => r.kind === "preference").map((r) => diaryItem(r, sectionWord));
  return { current: all.filter((i) => !i.view.closed), closed: all.filter((i) => i.view.closed) };
}
