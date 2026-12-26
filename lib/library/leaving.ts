/**
 * The library books someone who is leaving still has, for the list shown
 * before a last day is saved (docs/library.md, part 4; docs/leaving.md): a
 * child's for whoever may admit that child, a member of staff's for the
 * admin (library_leaving_books(), migration 20261223210000, which refuses
 * anyone else and answers nothing while the library is off). Someone who may
 * see the rest of a child's list but not the child's books gets the list
 * without them: child_leaving_stands() still answers whoever may admit
 * children anywhere in the school (#1814). Any other failed read throws, so
 * the list never says a leaver has no book when nobody knows.
 * With a last day being typed, each book is due as it will be once that day is
 * saved, which the database works out (20261224220000); without one, the saved
 * last day already counts.
 */

import type { LibraryBookItem } from "@/lib/school/leaving-stands";
import { readData } from "@/lib/supabase/read-guard";
import type { createClient } from "@/lib/supabase/server";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export async function readLeavingBooks(
  supabase: ServerSupabase,
  schoolId: string,
  who: { student: string } | { staff: string },
  lastDay: string | null,
): Promise<LibraryBookItem[]> {
  const read = await supabase.rpc("library_leaving_books", {
    p_school: schoolId,
    p_student: "student" in who ? who.student : null,
    p_staff: "staff" in who ? who.staff : null,
    ...(lastDay ? { p_day: lastDay } : {}),
  });
  if ("student" in who && read.error?.hint === "leaving_not_allowed") return [];
  const rows = readData(read) ?? [];
  return rows.map((r) => ({ kind: "book", title: r.title, number: r.accession_no, due: r.due_on }));
}
