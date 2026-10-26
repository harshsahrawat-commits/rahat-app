/**
 * Where /app sends a signed-in person, worked out from the schools they are on
 * the staff of and the address remembered for them. Kept apart from the page
 * so it can be tested without rendering it.
 *
 * WHICH SCHOOL (#312). A person on the staff of one school goes straight there.
 * Someone on the staff of several goes to the one a remembered address names,
 * and otherwise chooses: never "their first school", which was whichever row
 * the database happened to answer first. A school whose staff they have left
 * counts only when they work nowhere else, and then they go to it, where its
 * page tells them their time there has ended (#307). No school at all is a
 * parent, who goes to /parent: never /sign-in, which loops (see page.tsx).
 */

import { destinationFor, schoolOfNext } from "@/lib/redirects";
import type { MySchool } from "@/lib/supabase/access";

export type Entry = { goTo: string } | { choose: MySchool[] };

export function entryFor(next: string | undefined, schools: readonly MySchool[]): Entry {
  const current = schools.filter((s) => !s.hasLeft);

  if (current.length > 1) {
    const named = schoolOfNext(next, current.map((s) => s.slug));
    const chosen = current.find((s) => s.slug === named);
    if (!chosen) return { choose: current };
    return { goTo: destinationFor(next, chosen.slug, chosen.role === "admin") };
  }

  const only = current[0];
  if (only) return { goTo: destinationFor(next, only.slug, only.role === "admin") };
  // A person who has left goes to the school's own address for its farewell,
  // never its set-up area, even if they were its admin.
  return { goTo: destinationFor(next, lastLeft(schools)?.slug ?? null) };
}

/** The school a person left most recently, or null when they have left none. */
function lastLeft(schools: readonly MySchool[]): MySchool | null {
  let latest: MySchool | null = null;
  for (const s of schools) {
    if (s.hasLeft && (!latest || (s.leftOn ?? "") > (latest.leftOn ?? ""))) latest = s;
  }
  return latest;
}
