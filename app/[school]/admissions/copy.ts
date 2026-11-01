/**
 * The words of the office's list of applications (docs/admissions.md, step
 * 6), in the school's own words for Class (lib/terms.ts).
 */

import type { Status } from "@/lib/admissions/applications";
import type { Terms } from "@/lib/terms";

export function applicationsCopy(t: Terms) {
  return {
    title: "Applications",
    intro: "Every application and waiting-list entry from your school's QR form, newest first.",
    settings: "Admissions settings",
    poster: "QR poster",
    filters: {
      session: "Session",
      allSessions: "All sessions",
      klass: t.Class,
      allClasses: `All ${t.Classes}`,
      status: "Show",
      all: "All",
    },
    statuses: {
      submitted: "New",
      under_review: "Under review",
      waiting_list: "Waiting list",
      offered: "Seat offered",
      accepted: "Accepted",
      declined: "Declined",
      withdrawn: "Withdrawn",
    } satisfies Record<Status, string>,
    count: (shown: number, all: number) =>
      shown === all
        ? all === 1
          ? "1 application."
          : `${all} applications.`
        : `${shown} of ${all} applications.`,
    columns: {
      child: "Child",
      klass: t.Class,
      received: "Received",
      status: "Status",
      contact: "Main contact",
      documents: "Documents",
      reference: "Reference",
    },
    duplicate: "Possible duplicate",
    duplicateHint: "Another application has the same name and date of birth.",
    ageOutside: "Outside the age rule",
    documents: (n: number) => (n === 0 ? "None" : n === 1 ? "1 file" : `${n} files`),
    noContact: "—",
    empty: "No applications yet. Parents apply from your school's QR poster.",
    noneMatch: "No applications match these filters.",
    showAll: "Show all",
    /** Beside the count while any filter is on: the whole list, which is also what Rahat opens next time. */
    clearFilters: "Clear filters",
  };
}
