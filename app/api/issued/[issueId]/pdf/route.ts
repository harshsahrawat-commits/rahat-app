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
 * GET /api/issued/<id>/pdf?school=<id> — an issued document's PDF, exactly as
 * it was printed once on Issue (the documents' core, pull request 10, part
 * a). Never made again: these are the bytes the check code stands for.
 *
 * The issue and its file's row are read through the caller's own client, so
 * the database decides who may have it (issued_documents' rule: staff who
 * may see the child's details, its issuer, the admin, or any staff for the
 * school's own; file_readable()). Only then is the file fetched from the
 * private bucket with the secret key.
 */
export async function GET(req: Request, { params }: { params: Promise<{ issueId: string }> }) {
  const session = await resolveApiSession(req);
  if (!session) return problem(words.signIn, 401);

  const { issueId } = await params;
  const school = new URL(req.url).searchParams.get("school") ?? "";
  if (!isUuid(issueId) || !isUuid(school)) return problem(words.gone, 400);

  const limit = limiter.check(session.user.id);
  if (!limit.ok) return problem(words.tooMany, 429, { "Retry-After": String(Math.max(1, Math.ceil(limit.retryAfterMs / 1000))) });

  let path: string;
  let name: string;
  try {
    const issue = await session.supabase
      .from("issued_documents")
      .select("number, title, pdf_file_id")
      .eq("id", issueId)
      .eq("school_id", school)
      .maybeSingle();
    if (issue.error) throw issue.error;
    if (!issue.data?.pdf_file_id) return problem(words.gone, 404);
    const file = await session.supabase
      .from("files")
      .select("storage_path")
      .eq("id", issue.data.pdf_file_id)
      .eq("school_id", school)
      .maybeSingle();
    if (file.error) throw file.error;
    if (!file.data) return problem(words.gone, 404);
    path = file.data.storage_path;
    name = `${issue.data.number.replaceAll("/", "-")} ${issue.data.title}.pdf`;
  } catch (error) {
    limiter.forget(session.user.id);
    console.error("[issued/pdf] read failed:", error);
    return problem(words.failed, 502);
  }

  const got = await createAdminClient().storage.from(WORKSPACE_BUCKET).download(path);
  if (got.error || !got.data) {
    console.error("[issued/pdf] fetching the file failed:", got.error);
    return problem(words.failed, 502);
  }
  return new Response(await got.data.arrayBuffer(), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": attachmentHeader(name),
      "Cache-Control": "private, no-store",
    },
  });
}

/** A refusal the page shows as it is; about one person's document, so never cached. */
function problem(error: string, status: number, headers: Record<string, string> = {}) {
  return NextResponse.json({ ok: false, error }, { status, headers: { "Cache-Control": "private, no-store", ...headers } });
}
