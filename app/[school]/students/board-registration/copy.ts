/**
 * The words of Board registration (page.tsx): what CBSE asks of each child in
 * Classes 9 to 12, what is missing or differs, and who can put it right
 * (Harsh, 22 December 2026). What is said of one detail is worked out in
 * rows.ts. The school's own words for Class and Section come from `t`.
 */

import { dayWords } from "@/lib/pay/payslip";
import type { Terms } from "@/lib/terms";

const n = (count: number) => count.toLocaleString("en-IN");

/** The name of the page, on the page itself and on the Students page's link to it. */
export const BOARD_REGISTRATION = "Board registration";

export function boardCopy(t: Terms) {
  return {
    back: "Students",
    title: BOARD_REGISTRATION,
    intro: `The details CBSE registers of each child in ${t.Classes} 9 to 12. These are the family's to change, so ask the family. Only an APAAR ID is yours to add.`,
    /**
     * The first and last day Rahat asks, whether they are next session's, and today, as YYYY-MM-DD. It never says that
     * the families were asked: a school that set CBSE as its board in September, or began on Rahat then, is asked for
     * from that day. Each child's own "Asked on" says when.
     */
    asks: (days: { from: string; until: string; over: boolean }, today: string) =>
      days.over
        ? `Rahat next asks families to check the details on ${dayWords(days.from)}, for the children in ${t.Classes} 9 to 12 then.`
        : today < days.from
        ? `Rahat asks these families to check the details on ${dayWords(days.from)}. A family that confirmed them in the 30 days before is not asked.`
        : `Rahat asks these families to check the details from ${dayWords(days.from)}, and until ${dayWords(days.until)} a child who joins is asked too. A family that confirmed them in the 30 days before is not asked.`,
    askAll: "Ask families",
    otherBoard: "This page is for schools with the CBSE board.",
    none: `No children in ${t.Classes} 9 to 12 to show this session.`,

    children: (count: number) => (count === 1 ? "1 child" : `${n(count)} children`),
    confirmed: (count: number, of: number) => (of > 0 && count === of ? "All confirmed" : `${n(count)} confirmed`),
    toCheck: (count: number) => (count === 0 ? "None to check" : `${n(count)} to check`),
    leaving: (count: number) => `${n(count)} leaving`,
    open: "Open",
    openLabel: (label: string) => `Open ${label}`,
    fold: "Fold",
    foldLabel: (label: string) => `Fold ${label}`,

    head: { child: "Child", genderCategory: "Gender, category", parents: "Parents", confirmation: "Confirmation", toCheck: "To check" },
    father: "Father",
    mother: "Mother",
    openRecord: (name: string) => `Open ${name}'s record`,
    adm: (no: string) => `Adm ${no}`,
    empty: "Empty",
    /** One of the two in the "Gender, category" column, named because either may be the empty one. */
    noDetail: (label: string) => `${label} empty`,
    notShown: "Not shown to you",
    leaves: (day: string) => `Leaves on ${dayWords(day)}, so not registered`,
    asked: (day: string) => `Asked on ${dayWords(day)}`,
    noParent: "No parent on Rahat yet, so nobody can be asked.",
    nothing: "Nothing",
    addLabel: (name: string) => `Add ${name}'s APAAR ID`,
    /** In the open box for an APAAR ID, when the person presses another box's button with words still in this one. */
    addFinishFirst: "Save or cancel this first.",

    /** Plain text only: they cross to the browser (Fixes.tsx). */
    fix: {
      ask: "Ask family",
      askLabel: (name: string, label: string) => `Ask ${name}'s family: ${label}`,
      note: "Note",
      noteHint: "The family sees this beside the detail on their child's page.",
      finishFirst: "Send or cancel this first.",
      send: "Send",
      cancel: "Cancel",
      tryAgain: "Couldn't send. Try again.",
    },
  } as const;
}

export type BoardCopy = ReturnType<typeof boardCopy>;
