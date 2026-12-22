/**
 * What the Calendar page's server part hands its client parts (the school
 * calendar flow): one session's calendar, already counted and put in words.
 * Kept apart from the components so CalendarManager.tsx, DayForm.tsx and
 * Planner.tsx can share it without importing each other in a circle.
 */

import type { DayKind, Saturdays } from "@/lib/calendar/days";

export type DayView = {
  id: string;
  kind: DayKind;
  name: string;
  startsOn: string;
  endsOn: string;
  wholeSchool: boolean;
  classLevelIds: string[];
  marksDueOn: string | null;
  /** "10 October 2026". */
  marksDueInWords: string | null;
  /** "6 to 10 November 2026", or "14 November 2026". */
  datesInWords: string;
  /** "Whole school", or "Nursery to UKG and Class X". */
  classesInWords: string;
};

/** One upload of the year planner, its pages linked for ten minutes. */
export type PlannerFileView = {
  /** "30 Oct, 4:10 pm". */
  uploadedWords: string;
  /** Read in, so Rahat's clock erases or has erased its pages (audit F-096): its record stays, its pages open no more. */
  erased: boolean;
  /** A page's link is null when the server couldn't make it, or the upload is erased. */
  pages: { n: number; url: string | null }[];
};

export type CalendarView = {
  /** Today in India: a change from today to seven days on asks "Tell staff and families?". */
  today: string;
  session: { id: string; name: string; startsOn: string; endsOn: string };
  /** The school's Saturdays; null until the calendar is started. */
  saturdays: Saturdays | null;
  classWeeks: { id: string; classLevelId: string; className: string; saturdays: Saturdays }[];
  /** The school's Classes, in its order. */
  classes: { id: string; name: string }[];
  months: { key: string; label: string; schoolDays: number; days: DayView[] }[];
  counts: { classes: string; n: number }[];
  /** The session's year planner: the newest upload, and the earlier ones kept as records. */
  planner: { current: PlannerFileView | null; earlier: PlannerFileView[] };
};
