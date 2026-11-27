/**
 * Fetching a case's files to read them (docs/adapting-plan.md, section 5.2):
 * the bytes of each file the case itself recorded, from the place the
 * database keeps inside the case's own folder, with the secret key, which
 * touches storage alone. Each must carry the fingerprint the case recorded,
 * so what is read is the file that was handed over. Shared by the set-up
 * readers (app/actions/case-reading.ts) and the reading into findings
 * (app/actions/case-findings.ts).
 *
 * For the server only.
 */

import { createHash } from "node:crypto";
import { WORKSPACE_BUCKET } from "@/lib/documents/rules";
import type { createAdminClient } from "@/lib/supabase/admin";
import type { FetchedFile } from "./case-reading";

/** A file of a source as case_files is read, as far as fetching it needs. */
export type StoredFile = { file_id: string; storage_path: string; content_type: string; sha256: string; original_name: string };

/**
 * The files' bytes and the names they were uploaded under, in the order
 * given; or why not: "fetch" when one could
 * not be fetched, "changed" when one no longer carries the fingerprint the
 * case recorded. One at a time: a file is up to 25 MB in memory while it is
 * read.
 */
export async function fetchCaseFiles(admin: ReturnType<typeof createAdminClient>, files: readonly StoredFile[]): Promise<FetchedFile[] | "fetch" | "changed"> {
  const fetched: FetchedFile[] = [];
  for (const file of files) {
    let bytes: Buffer;
    try {
      const got = await admin.storage.from(WORKSPACE_BUCKET).download(file.storage_path);
      if (got.error || !got.data) throw got.error ?? new Error("no bytes");
      bytes = Buffer.from(await got.data.arrayBuffer());
    } catch (error) {
      console.error("[case-files] fetching a file failed:", error);
      return "fetch";
    }
    if (createHash("sha256").update(bytes).digest("hex") !== file.sha256) {
      console.error("[case-files] a stored file no longer carries the fingerprint the case recorded:", file.file_id);
      return "changed";
    }
    fetched.push({ contentType: file.content_type, bytes, name: file.original_name });
  }
  return fetched;
}
