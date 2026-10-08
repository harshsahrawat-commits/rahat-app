/**
 * The draw of lots, the pure part (docs/admissions.md, steps 19 and 20):
 * which draws an entry Class's list needs, how a draw's time is written and
 * read in India's time, whether the families have the two days' notice Delhi
 * asks for (circular of 22 November 2025, paragraph 16), the order the office
 * builds as the slips come out, and the order a draw held on screen gives
 * from the parents' number, which anyone can repeat. The database holds the
 * rules and has the last word (schedule_entry_draws, record_entry_draw and
 * draw_entry_on_screen, migrations 20261007140000 and 20261008200000).
 */

import { unitOf, type ListEntry, type ListGroup } from "./entry-lists";

export type DrawKind = "lottery" | "tie";
/** How a draw is held: with paper slips, or on screen from a number the parents make. */
export type DrawMethod = "physical" | "on_screen";

/** A block of a list that goes to a draw: a lottery group, or a tie at its points in a group. */
export type DrawBlock = { seatGroup: ListGroup; kind: DrawKind; points: number | null };

/** One string per block, the same for a draw row and for the block it is for. */
export const blockKey = (b: DrawBlock) => `${b.seatGroup}:${b.kind}:${b.points ?? ""}`;

/**
 * The draws a list needs now, from its children in the draw: one per lottery
 * group, and one per tie, by the tie's points (twins at the higher twin's).
 * `fills` says how each group is filled.
 */
export function blocksNeeded(entries: readonly ListEntry[], fills: (g: ListGroup) => "points" | "lottery"): DrawBlock[] {
  const unitPoints = new Map<string, number>();
  for (const e of entries) unitPoints.set(unitOf(e), Math.max(unitPoints.get(unitOf(e)) ?? 0, e.points));
  const blocks = new Map<string, DrawBlock>();
  for (const e of entries) {
    if (e.outcome !== "draw") continue;
    const kind: DrawKind = fills(e.seatGroup) === "lottery" ? "lottery" : "tie";
    const block: DrawBlock = { seatGroup: e.seatGroup, kind, points: kind === "tie" ? (unitPoints.get(unitOf(e)) ?? e.points) : null };
    blocks.set(blockKey(block), block);
  }
  return [...blocks.values()].sort(compareBlocks);
}

const GROUP_ORDER: ListGroup[] = ["sibling", "alumni", "staff_child", "general"];

/** The order the lists page shows its groups in: the set-aside groups, then the general seats; a lottery first, then ties from the most points down. */
export function compareBlocks(a: DrawBlock, b: DrawBlock): number {
  return (
    GROUP_ORDER.indexOf(a.seatGroup) - GROUP_ORDER.indexOf(b.seatGroup) ||
    (a.kind === b.kind ? (b.points ?? 0) - (a.points ?? 0) : a.kind === "lottery" ? -1 : 1)
  );
}

// ─── time, in India ─────────────────────────────────────────────────────────

/** A date ("2027-01-21") and a time ("10:00") in India, as the moment the database stores. */
export function istMoment(date: string, time: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const at = new Date(`${date}T${time}:00+05:30`);
  return Number.isNaN(at.getTime()) ? null : at.toISOString();
}

/** The date and the time in India of a stored moment, for the form's fields. */
export function istParts(iso: string): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, time: `${get("hour")}:${get("minute")}` };
}

/** "Thursday, 21 January 2027", in India's time. */
export function drawDay(iso: string): string {
  const parts = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "long", year: "numeric" }).formatToParts(new Date(iso));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("weekday")}, ${get("day")} ${get("month")} ${get("year")}`;
}

/** "Thursday, 21 January 2027, 10:00 am", in India's time. */
export function drawWhen(iso: string): string {
  const parts = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true }).formatToParts(new Date(iso));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${drawDay(iso)}, ${get("hour")}:${get("minute")} ${get("dayPeriod").toLowerCase()}`;
}

/**
 * Whether families told now have Delhi's two days' notice: the draw's day in
 * India is at least two days after today's.
 */
export function enoughNotice(drawIso: string, now: Date = new Date()): boolean {
  const utcDay = (iso: string) => {
    const [y, m, d] = istParts(iso).date.split("-").map(Number) as [number, number, number];
    return Date.UTC(y, m - 1, d);
  };
  return (utcDay(drawIso) - utcDay(now.toISOString())) / 86_400_000 >= 2;
}

/** Whether a draw can be recorded yet: from its day, in India. */
export function drawDayReached(drawIso: string, now: Date = new Date()): boolean {
  return istParts(now.toISOString()).date >= istParts(drawIso).date;
}

// ─── the order, as the slips come out ───────────────────────────────────────

/** A slip of a draw: the child, or a set of twins, named by one of its applications. */
export type Slip = { key: string; names: string[]; references: string[] };

/** The order with the next slip added, once; a slip already drawn is not added again. */
export function drawSlip(order: readonly string[], key: string): string[] {
  return order.includes(key) ? [...order] : [...order, key];
}

/** The order with the last slip taken back. */
export function undoSlip(order: readonly string[]): string[] {
  return order.slice(0, -1);
}

/** Every slip drawn, each once. */
export function orderComplete(order: readonly string[], slips: readonly Slip[]): boolean {
  return order.length === slips.length && slips.every((s) => order.includes(s.key));
}

// ─── the order, on screen (step 20) ─────────────────────────────────────────

/** The number the parents make: six to twelve digits (draw_entry_on_screen). */
export const screenNumber = (typed: string): string | null => {
  const n = typed.replace(/[\s-]/g, "");
  return /^[0-9]{6,12}$/.test(n) ? n : null;
};

/** A slip's reference for the order: its own, or for twins the smaller one, character by character. */
export const slipReference = (references: readonly string[]): string => [...references].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))[0] ?? "";

const hex = (bytes: ArrayBuffer) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");

/**
 * The order a draw held on screen gives: each slip (by its reference) in
 * order of the SHA-256 of "<number>:<reference>" in hexadecimal, smallest
 * first, as the database draws it. Runs in a browser or on the server, so
 * anyone can repeat it from the number.
 */
export async function screenOrder(number: string, references: readonly string[]): Promise<string[]> {
  const encoder = new TextEncoder();
  const keyed = await Promise.all(
    references.map(async (reference) => ({ reference, digest: hex(await crypto.subtle.digest("SHA-256", encoder.encode(`${number}:${reference}`))) })),
  );
  const byCode = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  return keyed.sort((a, b) => byCode(a.digest, b.digest) || byCode(a.reference, b.reference)).map((k) => k.reference);
}

