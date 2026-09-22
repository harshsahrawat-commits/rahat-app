/**
 * A school's settings, read for a page or an action, with the request's own
 * Supabase client. Staff read settings through RLS (is_school_staff), so every
 * member of staff sees the same words for Class and Section.
 *
 * A failed read throws (readData), so the page shows "couldn't load" instead of
 * quietly falling back to the defaults: a school that says Grade must never be
 * shown Class because of a database hiccup.
 */

import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { settingsFromRows, type SchoolSettings } from "./registry";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export async function readSchoolSettings(
  supabase: ServerSupabase,
  schoolId: string,
): Promise<SchoolSettings> {
  const rows = readData(
    await supabase.from("school_settings").select("key, value").eq("school_id", schoolId),
  );
  // A list read yields [] when the school has chosen nothing; readData has
  // already thrown on a real failure.
  return settingsFromRows(rows ?? []);
}
