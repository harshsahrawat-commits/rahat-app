import { NextResponse } from "next/server";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createRateLimiter } from "@/lib/rate-limit";
import { readDocument } from "@/lib/documents/reads";
import { readOnServer, viewKindOf } from "@/lib/documents/reading/kinds";
import { previewOf } from "@/lib/documents/reading/preview";
import { WORKSPACE_BUCKET } from "@/lib/documents/rules";
import { FILE_WORDS as words } from "@/lib/documents/words";
import { isUuid } from "@/lib/school/sessions";

export const runtime = "nodejs";
// A long Word file with many pictures takes a few seconds to read.
export const maxDuration = 60;

// Reading a file unpacks it on the server, so one person's previews are
// kept to a steady pace: more than anyone opens, fewer than a script would.
const limiter = createRateLimiter({ windowMs: 60_000, max: 30 });

/**
 * GET /api/documents/<id>/preview?school=<id> — what the Workspace shows of
 * an uploaded Word, Excel, CSV, PowerPoint or text file (the documents'
 * core, pull request 6; lib/documents/reading/preview.ts). A PDF and a
 * picture are shown by the browser from a ten-minute link instead, and the
 * older Word, Excel and PowerPoint formats are opened as they are.
 *
 * A read, so a route, as the download route beside it is. The document and
 * its file's row are read through the caller's own client, so the database
 * decides who may read the file, exactly as it decides who may open the
 * document (document_access(), file_readable()); only then is the file
 * fetched from the private bucket with the secret key, read in memory and
 * dropped. Nothing is stored, and no model is called.
 */
export async function GET(req: Request, { params }: { params: Promise<{ documentId: string }> }) {
  const session = await resolveApiSession(req);
  if (!session) return problem(words.signIn, 401);

  const { documentId } = await params;
  const school = new URL(req.url).searchParams.get("school") ?? "";
  if (!isUuid(documentId) || !isUuid(school)) return problem(words.gone, 400);

  const limit = limiter.check(session.user.id);
  if (!limit.ok) return problem(words.tooMany, 429, { "Retry-After": String(Math.max(1, Math.ceil(limit.retryAfterMs / 1000))) });

  let path: string;
  let contentType: string;
  try {
    const view = await readDocument(session.supabase, { schoolId: school, documentId, userId: session.user.id });
    if (!view) return problem(words.gone, 404);
    if (view.kind !== "upload" || !view.file) return problem(words.notUpload, 409);
    if (view.deletedAt) return problem(words.deleted, 409);
    contentType = view.file.contentType;
    const kind = viewKindOf(contentType);
    if (!readOnServer(kind)) return problem(kind === "old" ? words.old : words.shownAsItIs, 409);
    const row = await session.supabase.from("files").select("storage_path").eq("id", view.file.id).eq("school_id", school).maybeSingle();
    if (row.error) throw row.error;
    if (!row.data) return problem(words.gone, 404);
    path = row.data.storage_path;
  } catch (error) {
    limiter.forget(session.user.id);
    console.error("[documents/preview] read failed:", error);
    return problem(words.failed, 502);
  }

  let bytes: Uint8Array;
  try {
    const got = await createAdminClient().storage.from(WORKSPACE_BUCKET).download(path);
    if (got.error || !got.data) throw got.error ?? new Error("no file");
    bytes = new Uint8Array(await got.data.arrayBuffer());
  } catch (error) {
    console.error("[documents/preview] couldn't fetch the file:", error);
    return problem(words.failed, 502);
  }

  try {
    const read = await previewOf(bytes, contentType);
    if (!read.ok) return problem(words[read.problem], 422);
    return NextResponse.json({ ok: true, preview: read.preview }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("[documents/preview] reading failed:", error);
    return problem(words.unreadable, 422);
  }
}

/** A refusal the page shows as it is; about one person's file, so never cached. */
function problem(error: string, status: number, headers: Record<string, string> = {}) {
  return NextResponse.json({ ok: false, error }, { status, headers: { "Cache-Control": "private, no-store", ...headers } });
}
