/**
 * Parent-teacher meeting times by roll number (Harsh, 5 December 2026, audit
 * F-286: "the parents are expected to show at particular time gaps, depending
 * on their child's" roll number, "roll number 1 to 15 ... in the first hour",
 * set by each school in its onboarding week). The admin sets three numbers in
 * School set-up › Settings (the setting ptm_times, lib/settings/registry.ts):
 * when the first slot starts, how many roll numbers a slot holds and how long
 * it lasts. Each Section counts its own roll numbers, so roll number 1 of 8-A
 * and roll number 1 of 8-B both come in the first slot, to their own Class
 * teacher.
 *
 * A child whose roll number is missing or not a whole number (12A) gets no
 * time, and neither does one whose slot would end after midnight: the family
 * is told to ask the Class teacher, who sees them listed apart.
 *
 * The family's School calendar and My calendar (lib/calendar/parent.ts,
 * lib/my-calendar/family.ts) and the Class teacher's Your Class page all use
 * these, so a family and its Class teacher always read the same time.
 *
 * Pure: no Supabase, no React.
 */

import { clockWords } from "@/lib/agent/schedule";
import type { PtmTimes } from "@/lib/settings/registry";

/** One slot of a meeting day: from and to (24-hour), and the roll numbers it is for. */
export type PtmSlot = { from: string; to: string; firstRoll: number; lastRoll: number };

const DAY_MINUTES = 24 * 60;
const toMinutes = (at: string) => {
  const [h, m] = at.split(":").map(Number);
  return h * 60 + m;
};
const toClock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** The highest roll number wholeRoll reads: four digits. */
export const MAX_ROLL = 9999;

/** A roll number as a whole number from 1, or null for none, 0, "12A" and the like. */
export function wholeRoll(roll: string | null): number | null {
  const text = (roll ?? "").trim();
  if (!/^\d{1,4}$/.test(text)) return null;
  const n = Number(text);
  return n >= 1 ? n : null;
}

/** The slot a roll number's family comes in, or null when it has none. */
export function ptmSlot(roll: string | null, times: PtmTimes): PtmSlot | null {
  const n = wholeRoll(roll);
  if (n === null) return null;
  const k = Math.floor((n - 1) / times.per_slot);
  const start = toMinutes(times.from) + k * times.minutes;
  const end = start + times.minutes;
  if (end >= DAY_MINUTES) return null;
  return { from: toClock(start), to: toClock(end), firstRoll: k * times.per_slot + 1, lastRoll: (k + 1) * times.per_slot };
}

/**
 * The last roll number whose slot ends before midnight, the same test as
 * ptmSlot(); 0 when not even the first slot does. Settings says it, so the
 * admin knows where the times stop.
 */
export function lastRollWithTime(times: PtmTimes): number {
  return Math.max(0, Math.floor((DAY_MINUTES - 1 - toMinutes(times.from)) / times.minutes)) * times.per_slot;
}

/** A Section's children by slot, the slots in order and each in roll-number order; those with no time at the end, by name. */
export function sectionSlots<C extends { name: string; rollNo: string | null }>(
  children: readonly C[],
  times: PtmTimes,
): { slots: { slot: PtmSlot; children: C[] }[]; noTime: C[] } {
  const slots = new Map<string, { slot: PtmSlot; children: { child: C; roll: number }[] }>();
  const noTime: C[] = [];
  for (const child of children) {
    const slot = ptmSlot(child.rollNo, times);
    if (!slot) {
      noTime.push(child);
      continue;
    }
    const known = slots.get(slot.from) ?? { slot, children: [] };
    known.children.push({ child, roll: wholeRoll(child.rollNo)! });
    slots.set(slot.from, known);
  }
  return {
    slots: [...slots.values()]
      .sort((a, b) => a.slot.from.localeCompare(b.slot.from))
      .map((s) => ({ slot: s.slot, children: s.children.sort((a, b) => a.roll - b.roll).map((c) => c.child) })),
    noTime: noTime.sort((a, b) => a.name.localeCompare(b.name)),
  };
}

const rolls = (slot: PtmSlot) => (slot.firstRoll === slot.lastRoll ? `roll number ${slot.firstRoll}` : `roll numbers ${slot.firstRoll} to ${slot.lastRoll}`);

const slotWords = (slot: PtmSlot) => `${clockWords(slot.from)} to ${clockWords(slot.to)} (${rolls(slot)})`;

export const PTM_WORDS = {
  /** "10 am to 11 am (roll numbers 16 to 30)". */
  slot: slotWords,
  /** A child the school gives no time to: their roll number is missing or not a whole number, or their slot would end after midnight. */
  noTime: "No time by roll number. Ask the Class teacher.",
  /** A family's line for one child on the meeting day. */
  familyLine: (name: string, slot: PtmSlot | null) =>
    slot ? `${name}: ${slotWords(slot)}` : `${name}: no time by roll number. Ask the Class teacher.`,
} as const;
