/**
 * The PDFs and photos a member of staff added to a notice to families (the
 * owner, 22 December 2026: a form given out on paper goes through Rahat as
 * well), in the order they were added. Who may see them is the database's
 * rule (notice_files_open_to_me(), migration 20261224210000): the sender, the
 * school's admin and principal, whoever holds a leaver's notice, and, until it
 * is withdrawn, a confirmed parent of a child it reached. Everyone else reads
 * an empty list.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

/** One file on a notice, as a page lists it: `id` opens it, and is not the upload's own. */
export type NoticeFile = { id: string; name: string };

export const addedFilesOf = (db: SupabaseClient<Database>, noticeId: string) =>
  db.from("notice_added_files").select("id, name").eq("notice_id", noticeId).order("position", { ascending: true });
