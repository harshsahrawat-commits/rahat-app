/**
 * What the Rahat team's home shows, worked out from what team_schools()
 * answers (migration 20261124010000): every school on Rahat, and whether its
 * onboarding case file is open (docs/adapting-plan.md, section 5.1). Pure, so
 * it is tested without rendering the page.
 */

export const TEAM_COPY = {
  /** The tab's name, for a member of the team only. */
  tabTitle: "Rahat team",
  /** Beside the wordmark: whose area this is. */
  area: "Rahat team",
  signOut: "Sign out",
  title: "Schools",
  lead: "Every school on Rahat, and whether its case file is open. Choose a school to open its case file. A case file is the Rahat team's alone: nobody at the school reads it.",
  empty: "No school is on Rahat yet.",
  columns: { school: "School", address: "Web address", caseFile: "Case file" },
  caseOpen: (day: string) => `Open since ${day}`,
  caseNone: "Not opened yet",
  tableLabel: "Schools on Rahat",
} as const;

/** One school, as team_schools() answers it. */
export type TeamSchoolRow = {
  school_id: string;
  slug: string;
  name: string;
  case_id: string | null;
  case_opened_at: string | null;
};

export type TeamSchool = {
  id: string;
  name: string;
  /** The school's address in Rahat, as it is typed: /dev-school. */
  address: string;
  /** Where its case file is: /team/dev-school. */
  caseHref: string;
  caseOpen: boolean;
  /** "Open since 12 Nov 2026", or "Not opened yet". */
  caseWords: string;
};

/** The day of a moment, by the date in India: "12 Nov 2026". */
export function dayInIndia(at: string): string {
  const moment = new Date(at);
  if (Number.isNaN(moment.getTime())) return at;
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(moment);
}

/** The schools in the order the database gave them (by name). */
export function teamSchools(rows: readonly TeamSchoolRow[]): TeamSchool[] {
  return rows.map((r) => {
    // A case always carries the moment it was opened: the database answers
    // both or neither.
    const openedAt = r.case_id !== null ? r.case_opened_at : null;
    return {
      id: r.school_id,
      name: r.name,
      address: `/${r.slug}`,
      caseHref: `/team/${r.slug}`,
      caseOpen: openedAt !== null,
      caseWords: openedAt !== null ? TEAM_COPY.caseOpen(dayInIndia(openedAt)) : TEAM_COPY.caseNone,
    };
  });
}
