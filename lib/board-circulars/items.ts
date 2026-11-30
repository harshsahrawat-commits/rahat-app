/**
 * The board's circulars as items for the person who receives them
 * (docs/board-circulars.md, "Where they reach the principal"; the owner,
 * 31 October 2026): two plain lines that say whether the school must act and
 * by when.
 *
 * - A circular that asks schools to act by a date is under "Waiting for you"
 *   until that day, due on it, with one button, "Done", which clears it for
 *   that person alone: the vice principal's Done is not the principal's.
 * - Every other circular, and one whose date has passed, is under "For your
 *   information" for 30 days from the day Rahat kept it.
 * - A circular still being read (it has Rahat's copy, no reading yet, and
 *   kept within READ_DAYS) waits for its reading, so it arrives once, with
 *   its lines. One Rahat could not read, or has no copy of, arrives by its
 *   title alone.
 *
 * A circular about assessment, marks or report cards adds "This may change
 * your report card layout." The Classes come from the reading's stages
 * (classesInWords).
 *
 * Pure: no Supabase, no React.
 */

import { addDays, todayInIndia } from "@/lib/attendance/register";
import { formatDate } from "@/lib/dates";
import type { InfoItem } from "@/lib/waiting/information";
import { INFO_DAYS } from "@/lib/waiting/information";
import type { WaitingItem } from "@/lib/waiting/items";
import { classesInWords } from "./judgments";
import type { BoardCircular } from "./read";
import { READ_DAYS } from "./reader";

export const CIRCULAR_COPY = {
  menu: "Board circulars",
  title: "Board circulars",
  intro: "Every circular CBSE has sent since Rahat began watching, in two plain lines: what it is about, and what it asks of your school and by when.",
  source: "Source: CBSE",
  board: "CBSE",
  openCopy: "Open the circular",
  openCopyLabel: (title: string) => `Open the circular: ${title}`,
  noCopy: "CBSE gave no PDF for this one.",
  unread: "Rahat couldn't read this one. Open it to see what it says.",
  reading: "Rahat is reading this one.",
  assessment: "This may change your report card layout.",
  actBy: (day: string) => `Act by ${formatDate(day)}`,
  actNoDate: "Asks schools to act; no last date given",
  information: "For information",
  dated: (day: string) => `Dated ${formatDate(day)}`,
  search: "Search the circulars",
  searchButton: "Search",
  clearSearch: "Show every circular",
  none: "No circulars yet. Rahat checks CBSE's site every morning, and new ones appear here.",
  noneFound: (words: string) => `No circular matches "${words}".`,
  notCbse: "Board circulars reach CBSE schools. Your school's board on Settings is not CBSE.",
  couldntCheck: "Rahat couldn't check CBSE's site today, so a circular sent today may not be here yet. Rahat tries again tomorrow morning.",
  /** The waiting item's button: clears it for this person. */
  done: "Done",
  /** The item's link. */
  open: "Read it",
  /** Waiting for you, and the Board circulars page, when the circulars could not be read (#1133). */
  couldntRead: {
    what: "Couldn't read the CBSE circulars just now",
    detail: "The rest of Waiting for you is up to date. Reload the page to try again.",
    action: "Open Board circulars",
    page: "Couldn't read the circulars just now. Reload the page to try again.",
  },
} as const;

/** Whether Rahat is still reading the circular: it has a copy, no reading, and is within its days of tries. */
export function stillReading(c: Pick<BoardCircular, "hasCopy" | "reading" | "foundAt">, today: string): boolean {
  return c.hasCopy && c.reading === null && todayInIndia(new Date(c.foundAt)) > addDays(today, -READ_DAYS);
}

/** The item's two lines: the first plain line, and the rest with the Classes and the assessment note. */
function lines(c: BoardCircular): { what: string; detail: string | null } {
  if (!c.reading) {
    return { what: `${CIRCULAR_COPY.board}: ${c.title}`, detail: c.hasCopy ? CIRCULAR_COPY.unread : CIRCULAR_COPY.noCopy };
  }
  const [first, ...rest] = c.reading.summary.split("\n");
  const classes = classesInWords(c.reading.stages, c.reading.everyClass);
  const detail = [rest.join(" ").trim(), classes, c.reading.aboutAssessment ? CIRCULAR_COPY.assessment : null].filter((p): p is string => Boolean(p));
  return { what: `${CIRCULAR_COPY.board}: ${first!.trim()}`, detail: detail.length > 0 ? detail.join(" · ") : null };
}

/** Whether to say "Rahat couldn't check CBSE today": the last check failed, and it was today's, in India. */
export function couldntCheckToday(last: { checkedAt: string; failed: boolean } | null, today: string): boolean {
  return Boolean(last?.failed) && todayInIndia(new Date(last!.checkedAt)) === today;
}

/**
 * When the circular first reached the person's lists, for the New tag: when
 * it was first read (a correction does not make it New again); for one Rahat could not read, the day after its reading days;
 * for one with no copy, when it was found.
 */
export function firstShownAt(c: BoardCircular): string {
  if (c.reading) return c.firstReadAt ?? c.reading.readAt;
  if (!c.hasCopy) return c.foundAt;
  return `${addDays(todayInIndia(new Date(c.foundAt)), READ_DAYS)}T00:00:00+05:30`;
}

/** Where the circular is read on the page. */
export function circularHref(slug: string, id: string): string {
  return `/${slug}/circulars#circular-${id}`;
}

/** The items for the person's circulars kept in the last 30 days, or still due. */
export function circularItems(slug: string, circulars: readonly BoardCircular[], today: string): { waiting: WaitingItem[]; information: InfoItem[] } {
  const waiting: WaitingItem[] = [];
  const information: InfoItem[] = [];
  const from = addDays(today, -(INFO_DAYS - 1));
  for (const c of circulars) {
    if (stillReading(c, today)) continue;
    const keptOn = todayInIndia(new Date(c.foundAt));
    const shownAt = firstShownAt(c);
    const { what, detail } = lines(c);
    const r = c.reading;
    if (r && r.action === "by_date" && r.actBy && r.actBy >= today) {
      waiting.push({
        key: `circular:${c.id}:act-by`,
        what,
        detail,
        dueOn: r.actBy,
        arrivedOn: todayInIndia(new Date(shownAt)),
        arrived: null,
        urgent: false,
        href: circularHref(slug, c.id),
        action: CIRCULAR_COPY.done,
        clears: true,
        alsoOpens: CIRCULAR_COPY.open,
      });
    } else if (keptOn >= from) {
      information.push({ key: `circular:${c.id}`, what, detail, arrivedAt: shownAt, href: circularHref(slug, c.id), action: CIRCULAR_COPY.open });
    }
  }
  return { waiting, information };
}

/**
 * "Waiting for you"'s line when the person's circulars could not be read, so
 * a circular still to act on is never silently missing (#1133). It shows
 * wherever the list is drawn (the home page and School set-up),
 * and arrives once a day. It is Urgent, so it rings the bell: a circular due
 * tomorrow cannot hide behind "All clear" (the bell's rule: never "nothing
 * today" when it could not read; the coordinator's call of 30 November 2026,
 * which the owner may change).
 */
export function circularsUnreadItem(slug: string, today: string): WaitingItem {
  const w = CIRCULAR_COPY.couldntRead;
  return { key: `circulars-unread:${today}`, what: w.what, detail: w.detail, dueOn: null, arrivedOn: today, arrived: null, urgent: true, href: `/${slug}/circulars`, action: w.action };
}
