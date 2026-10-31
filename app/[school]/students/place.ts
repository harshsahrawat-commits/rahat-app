/**
 * Where a child is today, from their places in Sections (enrollments), for
 * the Students page's search and its list of children in no Section today
 * (#445). Every member of staff reads enrollments, so every one of them sees
 * the same line; the leaving date and reason on the admission are kept to
 * those who look after admissions, so they are not used here.
 *
 * A place ends as promoted, repeated, section_changed, completed or
 * withdrawn (enrollments_status_check). "Withdrawn" is also how a child is
 * taken out of a Section while staying at the school (end_place, #78), so
 * the line says "Withdrawn from 8-B", never "left the school".
 */

/**
 * One place a child has held, or will hold, with its Section's label. An open
 * place's last day is its session's last day (enrollments_guard), so the
 * caller passes that as validTo; null only when no last day is known.
 */
export type Stint = {
  validFrom: string;
  validTo: string | null;
  status: string;
  label: string;
};

export type Place =
  | { kind: "in"; label: string }
  | { kind: "joins"; label: string; on: string }
  | { kind: "withdrawn"; label: string; on: string }
  | { kind: "completed"; label: string; on: string }
  | { kind: "ended"; label: string; on: string }
  | { kind: "never" };

/**
 * Where the child is on `today` (YYYY-MM-DD): the Section they are in, or
 * else what their latest place says (one still to start, or one that ended
 * and how), or that they have never had one.
 */
export function placeOf(stints: readonly Stint[], today: string): Place {
  const now = stints.find((s) => s.validFrom <= today && (s.validTo === null || s.validTo >= today));
  if (now) return { kind: "in", label: now.label };
  // The latest place by its first day; between two that start the same day,
  // the one still open, then the one that ended last.
  const latest = [...stints].sort(
    (a, b) =>
      b.validFrom.localeCompare(a.validFrom) ||
      (a.validTo === null ? -1 : b.validTo === null ? 1 : b.validTo.localeCompare(a.validTo)),
  )[0];
  if (!latest) return { kind: "never" };
  if (latest.validFrom > today) return { kind: "joins", label: latest.label, on: latest.validFrom };
  // Not current and already started, so it ended before today.
  const on = latest.validTo ?? latest.validFrom;
  if (latest.status === "withdrawn") return { kind: "withdrawn", label: latest.label, on };
  if (latest.status === "completed") return { kind: "completed", label: latest.label, on };
  return { kind: "ended", label: latest.label, on };
}
