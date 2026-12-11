/**
 * My memory on the staff side (the memory plan, pull request 5; layout B, a
 * card per child: the owner's choice of 1 November 2026, over one long list,
 * which looked cluttered): what a member of staff wrote in Rahat, put into
 * what the page shows. The rows come from the database's own reads, which
 * answer only what this reader may see: their own diary (my_memory_list,
 * migration 20261031120000) and their own current notes on record about the
 * children and applications they still reach (record_notes' row rule).
 *
 * - "Promises" holds the promises still to keep, soonest first.
 * - The cards: one for each child the person wrote about, the newest first,
 *   then one for each Section and colleague, the admission applications, the
 *   children they no longer teach, what is about no child, and "How I like
 *   to work". A card shows its newest entries and links to the rest: the
 *   child's page, where every note about the child is, or the card's whole
 *   list on this page (?about=), where each can be corrected, closed, done
 *   or deleted.
 * - Words to find (?q=) show every entry holding them, as one list, the
 *   preferences among them (searchPool).
 *
 * The filter (the words, the card, and whether to show what is no longer
 * true) travels in the address, so it works without the browser running
 * anything. The words are looked for by meaning through Supermemory (pull
 * request 8; searchItems): what it finds alike comes first, the closest
 * first, then any other entry holding the words. When Supermemory cannot
 * answer, the words are matched in the person's own entries alone.
 *
 * Kept out of the page so a test can read it: vitest here cannot render a
 * component.
 */

import { todayInIndia } from "@/lib/attendance/register";
import type { CopyHit } from "@/lib/memory/copy.mjs";
import { likeness, standingOut } from "@/lib/memory/related";
import { dayWithWeekday } from "@/lib/school/dates";
import { addText, cardEntries, CARD_SHOWN, openText, type CardEntry, type MemoryCard } from "./cards";
import { CARD_COPY, MY_MEMORY_COPY } from "./copy";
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

export type MemoryItem = {
  view: NoteView;
  /** What it is about: "Priya Singh", "Section 8-B", "Not about a child". */
  heading: string;
  /** Who reads it: "Only you", "On the record: read by the staff who teach Priya". */
  readers: string;
  /**
   * The card it sits on: "child:<id>", "section:<id>", "colleague:<id>",
   * "application", "masked" (a child the person no longer reaches), "none",
   * or "ways" for a preference.
   */
  card: string;
  /** The short line a card shows under the words: "Only you, noted Tuesday, 20 October 2026." */
  tag: string;
  /** The child it is about; null when it is about no child the person reaches. */
  childId: string | null;
  childName: string | null;
  notedAt: string;
};

const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

function aboutDiary(row: DiaryRow, sectionWord: string): string {
  if (row.child_masked) return COPY.aboutMasked;
  if (row.student_id && row.child_name) return row.child_name;
  if (row.section_id && row.section) return COPY.aboutSection(sectionWord, row.section);
  if (row.application_id) return COPY.aboutApplication;
  if (row.staff_id && row.colleague) return COPY.aboutColleague(row.colleague);
  return COPY.notAboutChild;
}

/** The card a diary entry sits on, by the same steps as what it is about. */
function diaryCard(row: DiaryRow): string {
  if (row.kind === "preference") return "ways";
  if (row.child_masked) return "masked";
  if (row.student_id && row.child_name) return `child:${row.student_id}`;
  if (row.section_id && row.section) return `section:${row.section_id}`;
  if (row.application_id) return "application";
  if (row.staff_id && row.colleague) return `colleague:${row.staff_id}`;
  return "none";
}

/** "Only you, noted Tuesday, 20 October 2026.", or for a promise still open "Only you, promise, by Friday, 6 November 2026." */
function tagOf(view: NoteView, onRecord: boolean): string {
  const who = onRecord ? COPY.onRecordPlain : COPY.onlyYou;
  return view.promise && !view.closed ? `${who}, ${lowerFirst(view.promise)}.` : `${who}, ${lowerFirst(view.meta)}`;
}

/** A diary note, promise or preference as the page shows it. */
export function diaryItem(row: DiaryRow, sectionWord: string): MemoryItem {
  const view = noteView({ ...row, on_record: false, mine: true, writer_name: null });
  return {
    view,
    // A preference is about how the person works, so a search names it so.
    heading: row.kind === "preference" ? COPY.howIWork : aboutDiary(row, sectionWord),
    readers: COPY.onlyYou,
    card: diaryCard(row),
    // A preference's card says who reads it once, above them all.
    tag: row.kind === "preference" ? "" : tagOf(view, false),
    childId: row.child_masked ? null : row.student_id,
    childName: row.child_masked ? null : row.child_name,
    notedAt: row.noted_at,
  };
}

/** A note the person put on the record, as the page shows it. */
export function recordItem(row: OwnRecordRow): MemoryItem {
  // A child whose name the reader can no longer read is named as such.
  const child = row.student_id ? row.child_name : null;
  const heading = row.student_id
    ? (child ?? COPY.aboutMasked)
    : row.application_id
      ? COPY.aboutApplication
      : COPY.notAboutChild;
  const readers = child ? COPY.onRecordChild(firstName(child)) : row.application_id ? COPY.onRecordApplication : COPY.onRecordPlain;
  const card = row.student_id ? (child ? `child:${row.student_id}` : "masked") : row.application_id ? "application" : "none";
  const view = noteView({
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
  });
  return {
    view,
    heading,
    readers,
    card,
    tag: tagOf(view, true),
    childId: child ? row.student_id : null,
    childName: child,
    notedAt: row.noted_at,
  };
}

const newestFirst = (a: MemoryItem, b: MemoryItem) =>
  a.notedAt < b.notedAt ? 1 : a.notedAt > b.notedAt ? -1 : a.view.entryId.localeCompare(b.view.entryId);

/** Every note, promise and note on record, newest first; preferences are kept apart. */
export function memoryItems(diary: readonly DiaryRow[], record: readonly OwnRecordRow[], sectionWord: string): MemoryItem[] {
  const items = [
    ...diary.filter((r) => r.kind !== "preference").map((r) => diaryItem(r, sectionWord)),
    ...record.map(recordItem),
  ];
  return items.sort(newestFirst);
}

/**
 * The items a card lists: all of them but a promise Rahat picked up from one
 * of the person's notes that is still to keep. That one repeats the note's
 * own words and shows under "Promises" instead (#488); once done or closed it
 * is on its card again, and a search finds it either way. `open` is
 * comingUp()'s answer.
 */
export function withoutOpenRahatPromises(items: readonly MemoryItem[], open: readonly ComingUp[]): MemoryItem[] {
  const hidden = new Set(open.filter((p) => p.byRahat).map((p) => p.entryId));
  return items.filter((i) => !hidden.has(i.view.entryId));
}

/**
 * What words to find are looked for in: every item and every preference,
 * newest first. The preferences have a card of their own, but a search
 * reaches them too, under "How I like to work".
 */
export function searchPool(items: readonly MemoryItem[], ways: { current: readonly MemoryItem[]; closed: readonly MemoryItem[] }): MemoryItem[] {
  return [...items, ...ways.current, ...ways.closed].sort(newestFirst);
}

export type MemoryFilter = {
  /** Words to find, as typed. */
  words: string;
  /** "" for every card, or the key of the one card whose whole list shows. */
  about: string;
  /** Whether what is no longer true is shown too. */
  closed: boolean;
  /** How many items a list shows. */
  shown: number;
};

/** How many items a list shows at first, and how many more each "Show older" adds. */
export const PAGE_SIZE = 20;
const MAX_SHOWN = 2000;

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

/** The filter as the address carries it; anything unexpected falls back to showing every card. */
export function readFilter(query: Record<string, string | string[] | undefined>): MemoryFilter {
  const shown = Number.parseInt(one(query.shown), 10);
  return {
    words: one(query.q).trim().slice(0, 200),
    about: one(query.about).slice(0, 100),
    closed: one(query.closed) === "1",
    shown: Number.isInteger(shown) && shown > 0 ? Math.min(shown, MAX_SHOWN) : PAGE_SIZE,
  };
}

/** The address of the page with this filter, leaving out what is as it starts. */
export function filterHref(base: string, f: MemoryFilter): string {
  const q = new URLSearchParams();
  if (f.words) q.set("q", f.words);
  if (f.about) q.set("about", f.about);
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
    if (f.about !== "" && item.card !== f.about) return false;
    if (words.length === 0) return true;
    const text = `${item.view.body} ${item.heading}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

/** How the words were looked for: by meaning through Supermemory, or matched in the person's own entries. */
export type SearchWay = "meaning" | "words";

/**
 * The items a filter keeps once its words are looked for by meaning. `hits`
 * is what Supermemory found alike (lib/memory/operations.ts,
 * searchOwnMemory), or null when it could not answer. Only the person's own
 * items can show: a hit that is not one of them is dropped. Of the rest, only
 * the entries that stand clear of the others by meaning (standingOut) count
 * as found, because Supermemory scores every entry a little alike; they come
 * first, the closest first. Then any other entry holding the words, newest
 * first, so one not yet copied to Supermemory is still found. Without hits,
 * or without words, it is the plain filter.
 */
export function searchItems(items: readonly MemoryItem[], f: MemoryFilter, hits: readonly CopyHit[] | null): { items: MemoryItem[]; way: SearchWay } {
  if (f.words === "" || hits === null) return { items: filterItems(items, f), way: "words" };
  const scores = likeness(hits);
  const rest = filterItems(items, { ...f, words: "" }).filter((i) => scores.has(i.view.entryId));
  const clear = standingOut(new Map(rest.map((i) => [i.view.entryId, scores.get(i.view.entryId)!])));
  const found = rest
    .filter((i) => clear.has(i.view.entryId))
    .sort((a, b) => scores.get(b.view.entryId)! - scores.get(a.view.entryId)! || (a.notedAt < b.notedAt ? 1 : a.notedAt > b.notedAt ? -1 : 0));
  const matched = filterItems(items, f).filter((i) => !clear.has(i.view.entryId));
  return { items: [...found, ...matched], way: "meaning" };
}

/** What the page shows: every card, one card's whole list (?about=), or what the words found (?q=). */
export function memoryMode(f: MemoryFilter): "cards" | "card" | "search" {
  return f.words !== "" ? "search" : f.about !== "" ? "card" : "cards";
}

/** The order of the cards: children first, then Sections, colleagues, applications, children no longer taught, and what is about no child. */
const CARD_ORDER = ["child", "section", "colleague", "application", "masked", "none"];
const cardKind = (key: string) => key.split(":")[0]!;

/** A card's heading, from its key and its newest item; null for a card the person holds nothing on. */
export function cardHeading(key: string, newest: MemoryItem | undefined): string | null {
  if (key === "ways") return COPY.howIWork;
  if (!newest) return null;
  switch (cardKind(key)) {
    case "child":
      return newest.childName ?? newest.heading;
    case "application":
      return COPY.applicationsCard;
    case "masked":
      return COPY.maskedCard;
    case "none":
      return COPY.notAboutChild;
    default:
      return newest.heading;
  }
}

const entryOf = (item: MemoryItem): CardEntry => ({ entryId: item.view.entryId, body: item.view.body, tag: item.tag, closed: item.view.closed });

/**
 * The cards, from the items the filter keeps (newest first) and the
 * preferences to show. A child's card leads to the child's page, where every
 * note about the child is (#notes); any other card to its own whole list on
 * this page. `places` gives a child's Section today ("8-B"), when they have
 * one.
 */
export function memoryCards(
  items: readonly MemoryItem[],
  ways: readonly MemoryItem[],
  at: { slug: string; base: string; closed: boolean; places: ReadonlyMap<string, string> },
): MemoryCard[] {
  const groups = new Map<string, MemoryItem[]>();
  for (const item of items) {
    const list = groups.get(item.card);
    if (list) list.push(item);
    else groups.set(item.card, [item]);
  }
  const newest = (key: string) => groups.get(key)![0]!.notedAt;
  const keys = [...groups.keys()].sort(
    (a, b) =>
      CARD_ORDER.indexOf(cardKind(a)) - CARD_ORDER.indexOf(cardKind(b)) ||
      (newest(a) < newest(b) ? 1 : newest(a) > newest(b) ? -1 : a.localeCompare(b)),
  );
  const open = (key: string) => `${filterHref(at.base, { words: "", about: key, closed: at.closed, shown: PAGE_SIZE })}#your-notes`;

  const cards: MemoryCard[] = keys.map((key) => {
    const list = groups.get(key)!;
    const n = list.length;
    const heading = cardHeading(key, list[0])!;
    if (cardKind(key) === "child") {
      const id = key.slice("child:".length);
      const first = firstName(heading);
      const place = at.places.get(id);
      return {
        key,
        heading,
        sub: place ? CARD_COPY.place(place, n) : CARD_COPY.count(n),
        entries: cardEntries(list, entryOf),
        link: { text: n > CARD_SHOWN ? CARD_COPY.seeAllOnPage(n, first) : CARD_COPY.childPage(first), href: `/${at.slug}/students/${id}#notes` },
        empty: CARD_COPY.nothingYet,
      };
    }
    return { key, heading, sub: CARD_COPY.count(n), entries: cardEntries(list, entryOf), link: { text: openText(n), href: open(key) }, empty: CARD_COPY.nothingYet };
  });

  cards.push({
    key: "ways",
    heading: COPY.howIWork,
    sub: "",
    entries: cardEntries(ways, entryOf),
    link: { text: addText(ways.length), href: open("ways") },
    empty: COPY.howIWorkNone,
  });
  return cards;
}

export type ComingUp = { entryId: string; body: string; when: string; overdue: boolean; byRahat: boolean };

/**
 * The promises still to keep, soonest first: not done and still true.
 * `byRahat` holds the ids of those Rahat picked up from the person's notes
 * (the memory plan, pull request 9), which say so and carry "Not a promise".
 */
export function comingUp(diary: readonly DiaryRow[], today: string = todayInIndia(), byRahat: ReadonlySet<string> = new Set()): ComingUp[] {
  return diary
    .filter((r) => r.kind === "commitment" && r.due_on && !r.done_at && !r.until_on)
    .sort((a, b) => (a.due_on! < b.due_on! ? -1 : a.due_on! > b.due_on! ? 1 : a.noted_at.localeCompare(b.noted_at)))
    .map((r) => {
      const day = dayWithWeekday(r.due_on!) ?? r.due_on!;
      const overdue = r.due_on! < today;
      return { entryId: r.entry_id, body: r.body, when: overdue ? COPY.wasDue(day) : COPY.dueBy(day), overdue, byRahat: byRahat.has(r.entry_id) };
    });
}

/** "How I like to work": the preferences still true, newest first, and those that are not, apart. */
export function preferences(diary: readonly DiaryRow[], sectionWord: string): { current: MemoryItem[]; closed: MemoryItem[] } {
  const all = diary.filter((r) => r.kind === "preference").map((r) => diaryItem(r, sectionWord));
  return { current: all.filter((i) => !i.view.closed), closed: all.filter((i) => i.view.closed) };
}
