/**
 * One PDF or photo added to a notice to families, sent to whoever may open it
 * (the owner, 22 December 2026). The database decides, by the caller's own
 * read of notice_added_file() (migration 20261224210000): the same people who
 * see it listed (./added-files.ts).
 *
 * Server only.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { serveUpload, type ServedFile } from "@/lib/documents/serve-upload";
import type { Database } from "@/lib/supabase/database.types";

export const serveNoticeFile = async (db: SupabaseClient<Database>, noticeId: string, fileId: string): Promise<ServedFile> =>
  serveUpload(await db.rpc("notice_added_file", { p_notice: noticeId.toLowerCase(), p_file: fileId.toLowerCase() }));
