/**
 * The words of a staff member's page (the memory page plan, task P2, Harsh's
 * decision 4 of 14 December 2026): Part A, her work in the school's records,
 * and Part B, what Rahat has learned about how she works. Every employee of
 * the school reads both. Kept apart from the page so tests can read them.
 *
 * Pure: no Supabase, no React.
 */

import type { Terms } from "@/lib/terms";

const day = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "long", timeZone: "UTC" });

/** "2 to 4 December", or "28 November to 2 December" across a month. */
const dayRange = (from: string, to: string) =>
  from.slice(0, 7) === to.slice(0, 7) ? `${Number(from.slice(8))} to ${day(to)}` : `${day(from)} to ${day(to)}`;

export const STAFF_PAGE_WORDS = {
  title: (name: string) => `${name} — Rahat`,
  notFound: "Not found — Rahat",
  /** Under her name, for everyone. */
  lead: (name: string) => `${name}'s work at the school, from the school's records. Every member of staff sees this page.`,
  /** Under her name, when she opens her own page. */
  leadOwn: "Your work at the school, from the school's records. Every member of staff sees this page.",
  partA: {
    heading: "In the school's records",
    none: "Nothing is recorded yet.",
    substitutions: "Substitutions",
    /** Under "Request change". */
    askHint: "Something missing or wrong? The admin updates these records in School set-up.",
    substitutionsLine: (count: number, latestOn: string | null) =>
      count === 0 ? "None this session." : latestOn ? `${count} this session, the latest on ${day(latestOn)}.` : `${count} this session.`,
    leave: "Leave",
    /** Days and dates only: why she was away, and which kind of leave, are never on this page. */
    leaveLine: (days: number, from: string | null, to: string | null) => {
      if (!from || !to) return "None this session.";
      const counted = days === 0.5 ? "Half a school day" : `${days} school ${days === 1 ? "day" : "days"}`;
      const when = from === to ? `on ${day(from)}` : `from ${dayRange(from, to)}`;
      return `${counted} this session, the latest ${when}.`;
    },
  },
  partB: {
    heading: "What Rahat has learned",
    lead: (name: string) => `How ${name} works, as the work records show it. Each line names its proof.`,
    leadOwn: "How you work, as your work records show it. Each line names its proof.",
    none: "Nothing yet. Rahat adds lines here once the work records show a clear pattern.",
    noneOwn: "Nothing yet. Rahat adds lines here as your work records show a clear pattern.",
  },
  /** On "Your responsibilities"-style lines (the same words as the home page's). */
  lines: {
    classTeacherOf: (section: string) => `Class teacher of ${section}`,
    subjectTeacher: (subject: string) => `Subject teacher, ${subject}`,
    departmentMember: (department: string) => (department === "Office" ? "In the Office" : `${department} department`),
    departmentHead: (department: string) => (department === "Office" ? "Head of the Office" : `Head of the ${department} department`),
  },
  /** On My details: the way to her own page. */
  myDetails: {
    heading: "Your page",
    /** In the school's own word for Classes ("Grades", "Standards"). */
    hint: (t: Terms) => `Your work at the school as every member of staff sees it: your ${t.Classes}, your responsibilities and your substitutions.`,
    open: "Open page",
  },
  /** On her page in School set-up, for the admin. */
  setUp: "Staff page",
} as const;
