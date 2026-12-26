/**
 * One worksheet or photo of a piece of homework, sent to whoever may read the
 * piece (the owner, 22 December 2026). The database decides, by the caller's
 * own read of homework_file() (migration 20261223110000): a member of staff
 * who may read the class's homework, or, with a child named, his confirmed
 * family.
 *
 * Server only.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { serveUpload, type ServedFile } from "@/lib/documents/serve-upload";
import type { Database } from "@/lib/supabase/database.types";

type Db = SupabaseClient<Database>;
const asked = (fileId: string, studentId?: string) => (studentId ? { p_file: fileId, p_student: studentId } : { p_file: fileId });

/** A teacher's worksheet or photo; name the child when a family asks. */
export const serveHomeworkFile = async (db: Db, fileId: string, studentId?: string): Promise<ServedFile> =>
  serveUpload(await db.rpc("homework_file", asked(fileId, studentId)));
