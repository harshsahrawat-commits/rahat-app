/**
 * An uploaded PDF or photo, sent to whoever may open it. The caller first asks
 * the database, as the person, for where the file is: a function that answers
 * nothing for a file that is not theirs to open. Only once it has answered are
 * the bytes fetched from the private bucket with the secret key.
 *
 * It opens in the browser, so a parent reads it or prints it at once; the type
 * is one of three Rahat checked on the stored bytes when it was put on. Sent
 * as a stream, since a photo may be larger than one plain answer can hold.
 *
 * Server only.
 */

import { createAdminClient } from "@/lib/supabase/admin";
import { attachmentHeader } from "./print/downloads";
import { WORKSPACE_BUCKET } from "./rules";

export type ServedFile = { ok: true; response: Response } | { ok: false; why: "gone" | "failed" };

/** What the database answered: where the file is, nothing when it is not theirs to open, or an error. */
type Found = { data: { storage_path: string; content_type: string; original_name: string }[] | null; error: unknown };

export async function serveUpload(found: Found): Promise<ServedFile> {
  if (found.error) {
    console.error("[serve-upload] read failed:", found.error);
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
    console.error("[serve-upload] fetching the file failed:", error);
    return { ok: false, why: "failed" };
  }
}
