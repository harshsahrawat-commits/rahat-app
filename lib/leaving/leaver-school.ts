// The school's own name and look on what a member of staff downloads in their
// last days after leaving (the leaving plan, Part 9, check 8). In those days
// the database no longer lets them read the school's row or its document
// settings (is_school_staff()), so their payslip and their files would print
// with no school. Once my_leaving_days() confirms they are in their last days
// at that school, these few facts of the school are read with the server's
// key, which may read only those columns (20261202120000).

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { createAdminClient } from "@/lib/supabase/admin";

type Db = SupabaseClient<Database>;

/** Whether the signed-in person is in their last days after leaving this school; the database decides. */
export async function inLastDaysAt(db: Db, schoolId: string): Promise<boolean> {
  const r = await db.rpc("my_leaving_days");
  if (r.error) throw r.error;
  return (r.data ?? []).some((l) => l.school_id === schoolId);
}

/** The school's name for a leaver's own download in their last days there, or null for anyone else. */
export async function leaverSchoolName(db: Db, schoolId: string): Promise<string | null> {
  if (!(await inLastDaysAt(db, schoolId))) return null;
  const r = await createAdminClient().from("schools").select("name").eq("id", schoolId).maybeSingle();
  if (r.error) throw r.error;
  return r.data?.name ?? null;
}
