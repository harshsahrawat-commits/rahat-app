/**
 * The words of the Students page (app/[school]/students/page.tsx): the count,
 * the search, this session's Sections folded until opened, and the children
 * in no Section today (#445; the owner's choice (a) for Q5 of the habits
 * brief, 31 October 2026). "Recent" has habits' own words (lib/habits/copy.ts).
 *
 * The school's own words for Class and Section come from `t`. Plain
 * apostrophes, sentence case, English only.
 */

import { formatDate } from "@/lib/dates";
import type { Terms } from "@/lib/terms";
import type { Place } from "./place";

const n = (count: number) => count.toLocaleString("en-IN");
const children = (count: number) => (count === 1 ? "1 child" : `${n(count)} children`);

/** How many children a search shows at most. */
export const SEARCH_LIMIT = 50;
/** How many children in no Section the page shows at a time. */
export const OTHERS_PAGE = 100;

export function studentsCopy(t: Terms) {
  return {
    title: "Students",
    admit: "Admit child",
    count: (all: number, placed: number | null) =>
      all === 0
        ? "No students on the register yet."
        : `${all === 1 ? "1 student" : `${n(all)} students`} on the register${
            placed === null ? "." : `, ${n(placed)} of them in this session's ${t.Sections}.`
          }`,
    empty: "No children are on the register yet.",

    search: {
      label: "Find child",
      placeholder: "Name or admission number",
      button: "Find",
      clear: "Clear",
      found: (count: number, q: string) => `${children(count)} ${count === 1 ? "matches" : "match"} "${q}".`,
      none: (q: string) => `No child on the register matches "${q}".`,
      more: `More than ${SEARCH_LIMIT} children match. Type more of the name to find fewer.`,
    },

    sections: {
      heading: `This session's ${t.Sections}`,
      hint: `Open a ${t.Section} to see its children.`,
      none: `No ${t.Sections} are set up in this session yet.`,
      noSession: `No session is current yet, so there are no ${t.Sections} to show.`,
      chip: (label: string, count: number) => `${label}, ${children(count)}`,
      open: (label: string, count: number) => `${label}: ${children(count)} today`,
      fold: "Fold",
      empty: `No children are in this ${t.Section} today.`,
      roll: (rollNo: string) => `Roll ${rollNo}`,
    },

    // Whether families confirmed their child's details this session (the families plan, P5, reading 4).
    confirm: {
      heading: "Confirmation",
      hint: `Families confirm their child's details each session. Ask them again, with a reason, before a trip or an exam.`,
      /** `begun`: whether the school's first session has begun; before that only a family the office asked has anything to confirm. */
      line: (label: string, open: number, count: number, begun: boolean) =>
        !begun
          ? open === 0
            ? `${label}: nothing due now`
            : `${label}: ${n(open)} asked, not confirmed`
          : open === 0
            ? `${label}: all ${n(count)} confirmed`
            : `${label}: ${n(open)} of ${n(count)} not confirmed`,
      unplaced: `In no ${t.Section} yet`,
      names: "Names",
      namesOf: (label: string) => `Names not confirmed, ${label}`,
      fold: "Fold",
      everyone: "All families",
      /** The words of "Ask families", all plain text: they cross to the browser (AskFamilies.tsx). */
      form: {
        ask: "Ask families",
        askHint: "Each family is asked, in their Waiting for you, to confirm their child's details again, also one that has already confirmed. Nothing is blocked meanwhile.",
        who: "Who",
        pick: "Pick who to ask.",
        reason: "Reason",
        reasonHint: "Why you ask, such as \"Trip to Jaipur on 10 Jan\". At most 120 letters. The families see it.",
        send: "Send",
        cancel: "Cancel",
        tryAgain: "Couldn't send right now. Try again in a moment.",
      },
    },

    // Whether each family lets the school keep their child's record in Rahat (docs/parents-consent.md).
    consent: {
      heading: "Consent",
      hint: "Whether each family agreed that the school keeps their child's record in Rahat.",
      line: (label: string, no: number, waiting: number, count: number) =>
        no + waiting === 0
          ? `${label}: all ${n(count)} agreed`
          : `${label}: ${[...(no > 0 ? [`${n(no)} not agreed`] : []), ...(waiting > 0 ? [`${n(waiting)} not answered`] : [])].join(", ")}, of ${n(count)}`,
      notAgreed: "Not agreed",
      waiting: "Not answered",
      names: "Names",
      namesOf: (label: string) => `Names not agreed or not answered, ${label}`,
      fold: "Fold",
    },

    others: {
      heading: `Children who have left, or are not in a ${t.Section} yet`,
      count: (count: number) =>
        count === 1
          ? `1 child on the register is in no ${t.Section} today.`
          : `${n(count)} children on the register are in no ${t.Section} today.`,
      none: `Every child on the register is in a ${t.Section} today.`,
      show: "Show them",
      hide: "Hide them",
      range: (from: number, to: number, total: number) => `${n(from)} to ${n(to)} of ${n(total)}`,
      previous: `Previous ${OTHERS_PAGE}`,
      next: `Next ${OTHERS_PAGE}`,
    },

    place: (place: Place): string => {
      switch (place.kind) {
        case "in":
          return place.label;
        case "joins":
          return `Joins ${place.label} on ${formatDate(place.on)}`;
        case "withdrawn":
          return `Withdrawn from ${place.label} on ${formatDate(place.on)}`;
        case "completed":
          return `Completed ${place.label} on ${formatDate(place.on)}`;
        case "ended":
          return `Last in ${place.label}, until ${formatDate(place.on)}`;
        case "never":
          return `Not placed in a ${t.Section} yet`;
      }
    },

    adm: (admissionNo: string) => `Adm ${admissionNo}`,
    openRecord: (name: string) => `Open ${name}'s record`,
  };
}

export type StudentsCopy = ReturnType<typeof studentsCopy>;
