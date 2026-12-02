/**
 * Who is asking, for "Your time at the school" (the leaving plan, Part 9 and
 * check 8; migration 20261202230000): a member of staff in the days after
 * their last day at the school in the address, while the school's
 * leaver_access_days last (2 unless School set-up says otherwise).
 *
 * The database decides the days (my_leaving_days()), and this only asks it,
 * so a screen never works the window out again. On those days the person is
 * no longer staff (my_staff_id() is null), so staffForPage() finds nothing,
 * and every read here goes through their own client: row-level security lets
 * them read their own payslips, their questions to the office and their own
 * files, read-only, and nothing else of the school.
 *
 * The school comes from the ADDRESS and the person's own staff row there
 * (my_schools()), never from another school's row (issue #34).
 */

import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { mySchools } from "@/lib/supabase/access";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export type LeaverActor = {
  supabase: ServerSupabase;
  schoolId: string;
  slug: string;
  /** The school's name, from the person's own staff row (the schools rule no longer shows it them). */
  schoolName: string;
  /** Their staff row at the school, by which their payslips and questions are theirs. */
  staffId: string;
  userId: string;
  /** Their last day, and the last day of Your time at the school, both India's dates. */
  lastDay: string;
  until: string;
};

async function findLeaver(slug: string): Promise<LeaverActor | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const school = (await mySchools()).find((s) => s.slug === slug && s.hasLeft);
  if (!school) return null;
  const days = readData(await supabase.rpc("my_leaving_days")) ?? [];
  const mine = days.find((d) => d.school_id === school.id);
  if (!mine) return null;
  return {
    supabase,
    schoolId: school.id,
    slug,
    schoolName: school.name,
    staffId: mine.staff_id,
    userId: user.id,
    lastDay: mine.last_day,
    until: mine.until_on,
  };
}

/**
 * For a page or the layout: the leaver in their days at this school, or
 * null. Cached per request, so the layout and the page share one read. A
 * failed read throws to the "couldn't load" screen, never a refusal.
 */
export const leaverForPage = cache(findLeaver);

/** For a server action: the leaver in their days at this school, or null; asked afresh each time. */
export async function leaverForAction(slug: string): Promise<LeaverActor | null> {
  return findLeaver(slug);
}
