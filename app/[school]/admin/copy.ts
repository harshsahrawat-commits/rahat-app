/**
 * Every word the admin's set-up area shows, in one place, so the voice can be
 * checked (copy.test.ts) and later steps can swap the school's own words for
 * Class and Section (docs/school-architecture.md, part 10, "Settings").
 *
 * Plain apostrophes, sentence case, no exclamation marks. Class and Section
 * carry capitals because they are the school's terms (part 1).
 */

export type SetUpArea = {
  /** The last part of the address: /<school>/admin/<slug>. */
  slug: string;
  title: string;
  /** One line saying what the admin will set up here. */
  summary: string;
};

/** The set-up areas, in the order a school is set up. Steps 3 and 4 of the
 * school rebuild build each one; until then each page says it is not ready. */
export const SET_UP_AREAS: readonly SetUpArea[] = [
  {
    slug: "session",
    title: "Session and terms",
    summary: "Your academic session, such as 2026-27, its dates, and its terms.",
  },
  {
    slug: "classes",
    title: "Classes and Sections",
    summary:
      "Your Classes in the order your school runs them, from Nursery to Class XII or however you name them, and each session's Sections.",
  },
  {
    slug: "subjects",
    title: "Subjects",
    summary:
      "The subjects your school teaches, and which are taught in each Class, to the whole Section or by each child's choice.",
  },
  {
    slug: "staff",
    title: "Staff",
    summary: "Each person's designation, and who is Class teacher or co-class teacher of each Section.",
  },
  {
    slug: "teaching",
    title: "Who teaches what",
    summary: "Which teacher teaches each subject, to a whole Section or to a teaching group.",
  },
  {
    slug: "settings",
    title: "Settings",
    summary: "The words your school uses for Class and Section, and your pass mark.",
  },
];

export const ADMIN_COPY = {
  areaName: "School set-up",
  titles: {
    area: "School set-up — Rahat",
    forArea: (title: string) => `${title} — School set-up — Rahat`,
    notFound: "Page not found — Rahat",
  },
  railLabel: "School set-up",
  overviewLink: "Overview",
  overview: {
    title: "School set-up",
    intro:
      "This is where you tell Rahat how your school works: its sessions, Classes and Sections, subjects, staff, and who teaches what. Rahat then fits itself to your school, instead of your school fitting Rahat.",
    listTitle: "What to set up",
    notReady: "Not ready yet",
    stepLabel: (n: number) => `Step ${n}`,
    note:
      "These open one at a time as Rahat grows. Nothing here changes how teachers, the office or parents use Rahat today.",
  },
  area: {
    notReadyTitle: "Not ready yet.",
    notReadyBody:
      "This part of School set-up is being built. It will appear here when it is ready, and nothing you do in Rahat today needs it.",
    back: "← Back to the overview",
  },
  loading: "One moment…",
} as const;

/** The area with this address, or null. */
export function findArea(slug: string): SetUpArea | null {
  return SET_UP_AREAS.find((a) => a.slug === slug) ?? null;
}
