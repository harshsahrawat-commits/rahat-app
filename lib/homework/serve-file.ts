/**
 * One worksheet or photo of a piece of homework, sent to whoever may read the
 * piece (the owner, 22 December 2026). The database decides, by the caller's
 * own read of homework_file() (migration 20261223110000): a member of staff
 * who may read the class's homework, or, with a child named, his confirmed
 * family. Only then are the bytes fetched from the private bucket with the
 * secret key.
 *
 * It opens in the browser, so a parent reads it or prints it at once; the type
 * is one of three Rahat checked on the stored bytes when it was put on. Sent
 * as a stream, since a photo may be larger than one plain answer can hold.
 *
 * Server only.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { attachmentHeader } from "@/lib/documents/print/downloads";
import { WORKSPACE_BUCKET } from "@/lib/documents/rules";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/database.types";

export type ServedFile = { ok: true; response: Response } | { ok: false; why: "gone" | "failed" };

export async function serveHomeworkFile(db: SupabaseClient<Database>, fileId: string, studentId?: string): Promise<ServedFile> {
  const found = await db.rpc("homework_file", studentId ? { p_file: fileId, p_student: studentId } : { p_file: fileId });
  if (found.error) {
    console.error("[homework-file] read failed:", found.error);
    return { ok: false, why: "failed" };
  }
  const file = found.data?.[0];
  if (!file) return { ok: false, why: "gone" };
  try {
    const got = await createAdminClient().storage.from(WORKSPACE_BUCKET).download(file.storage_path);
    if (got.error || !got.data) throw got.error ?? new Error("nothing there");
    return {
      ok: true,
      response: new Response(got.data.stream(), {
        status: 200,
        headers: {
          "Content-Type": file.content_type,
          "Content-Disposition": attachmentHeader(file.original_name).replace(/^attachment/, "inline"),
          "Cache-Control": "private, no-store",
        },
      }),
    };
  } catch (error) {
    console.error("[homework-file] fetching the file failed:", error);
    return { ok: false, why: "failed" };
  }
}
