import { NextResponse } from "next/server";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createRateLimiter } from "@/lib/rate-limit";
import { attachmentHeader } from "@/lib/documents/print/downloads";
import { WORKSPACE_BUCKET } from "@/lib/documents/rules";
import { DOWNLOAD_WORDS as words } from "@/lib/documents/words";
import { isUuid } from "@/lib/school/sessions";

export const runtime = "nodejs";

// One person's downloads, kept to a steady pace, as the Workspace's are.
const limiter = createRateLimiter({ windowMs: 60_000, max: 30 });

/**
 * GET /api/notices/<notice>/files/<row>?school=<id> — a file given in answer
 * to a notice, for staff (the signing tail's S5 and S6): a colleague's
 * submission of their copy of the template, for the notice's sender; the
 * person's own submission, for its giver; or a family's upload, for the
 * notice's sender and the staff who may read the child.
 *
 * Both reads are the caller's own, so the database decides who may have it:
 * notice_files_given() (migration 20261111060000) lists the notice's files,
 * with where each is kept, for its sender, and a family's upload also for
 * the admin, the principal and staff who may read the child; otherwise the person's own row of
 * notice_files and its file's row (file_readable(): their own upload) name
 * it. Only then is the file fetched from the private bucket with the secret
 * key. A file the person may not read and a malformed id get the same
 * "gone".
 */
export async function GET(req: Request, { params }: { params: Promise<{ noticeId: string; fileRowId: string }> }) {
  const session = await resolveApiSession(req);
  if (!session) return problem(words.signIn, 401);

  const { noticeId, fileRowId } = await params;
  const school = new URL(req.url).searchParams.get("school") ?? "";
  if (!isUuid(noticeId) || !isUuid(fileRowId) || !isUuid(school)) return problem(words.gone, 400);

  const limit = limiter.check(session.user.id);
  if (!limit.ok) return problem(words.tooMany, 429, { "Retry-After": String(Math.max(1, Math.ceil(limit.retryAfterMs / 1000))) });

  const notice = noticeId.toLowerCase();
  const row = fileRowId.toLowerCase();
  let found: { path: string; name: string } | null;
  try {
    found = await locate(session.supabase, { school, notice, row });
  } catch (error) {
    limiter.forget(session.user.id);
    console.error("[notices/files] read failed:", error);
    return problem(words.failed, 502);
  }
  if (!found) return problem(words.gone, 404);

  const got = await createAdminClient().storage.from(WORKSPACE_BUCKET).download(found.path);
  if (got.error || !got.data) {
    console.error("[notices/files] fetching the file failed:", got.error);
    return problem(words.failed, 502);
  }
  return new Response(await got.data.arrayBuffer(), {
    status: 200,
    headers: {
      "Content-Type": typeOf(found.path),
      "Content-Disposition": attachmentHeader(found.name),
      "Cache-Control": "private, no-store",
    },
  });
}

/** The type a kept file is served as, from the ending of its stored name: a family's photo or PDF, or a submitted PDF. */
function typeOf(path: string): string {
  const ending = path.match(/\.([a-z0-9]{1,5})$/)?.[1];
  return ending === "png" ? "image/png" : ending === "jpg" ? "image/jpeg" : ending === "pdf" ? "application/pdf" : "application/octet-stream";
}

type Client = NonNullable<Awaited<ReturnType<typeof resolveApiSession>>>["supabase"];

/** Where the file is kept and its name, as the person may read it; null when they may not. Throws a failed read. */
async function locate(db: Client, r: { school: string; notice: string; row: string }): Promise<{ path: string; name: string } | null> {
  const listed = await db.rpc("notice_files_given", { p_notice: r.notice });
  if (listed.error) throw listed.error;
  const given = (listed.data ?? []).find((f) => f.file_row_id === r.row);
  if (given) return { path: given.storage_path, name: given.original_name };

  // The person's own submission: their notice_files row, then their own file's row.
  const mine = await db.from("notice_files").select("file_id").eq("id", r.row).eq("notice_id", r.notice).eq("school_id", r.school).maybeSingle();
  if (mine.error) throw mine.error;
  if (!mine.data) return null;
  const file = await db.from("files").select("storage_path, original_name").eq("id", mine.data.file_id).eq("school_id", r.school).maybeSingle();
  if (file.error) throw file.error;
  return file.data ? { path: file.data.storage_path, name: file.data.original_name } : null;
}

/** A refusal the page shows as it is; about one person's file, so never cached. */
function problem(error: string, status: number, headers: Record<string, string> = {}) {
  return NextResponse.json({ ok: false, error }, { status, headers: { "Cache-Control": "private, no-store", ...headers } });
}
