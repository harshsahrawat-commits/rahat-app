import { CASE_COPY } from "@/app/team/[school]/case-view";
import { caseRows } from "@/lib/adapting/case-db";
import { isCaseId } from "@/lib/adapting/case-entry";
import { FILE_LINK_SECONDS, WORKSPACE_BUCKET } from "@/lib/documents/rules";
import { createRateLimiter } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { onTeamWithCode } from "@/lib/supabase/team-code-step";

export const runtime = "nodejs";

// One member's files, kept to a steady pace, as the Workspace's downloads are.
const limiter = createRateLimiter({ windowMs: 60_000, max: 60 });

const words = CASE_COPY.file;

/**
 * GET /api/team/files/<file>?case=<id>: opens a file of a school's case
 * file (docs/adapting-plan.md, section 5.1; pull request A2) for a member of
 * the Rahat team, by sending the browser to a ten-minute link to it. A
 * handbook can be 25 MB, more than a response from Rahat's server holds, so
 * the bytes come from storage and never pass through here.
 *
 * The case's record of the file, which holds where its bytes are, is read
 * through the caller's own sign-in, so the database decides who may have it:
 * only the Rahat team's functions read a case (lib/adapting/case-db.ts), and
 * they refuse anyone else. Only then is the link made with the secret key,
 * to the place the case itself recorded, which the database keeps inside the
 * case's own folder. Anyone else, a school's admin and principal included, is
 * told the page doesn't exist, as the team's pages tell them: nobody at a
 * school learns a case file is there (the owner's decisions 8 and 18).
 */
export async function GET(req: Request, { params }: { params: Promise<{ fileId: string }> }) {
  const session = await resolveApiSession(req);
  if (!session) return problem(CASE_COPY.refusals.signIn, 401);

  const { fileId } = await params;
  const caseId = new URL(req.url).searchParams.get("case") ?? "";
  if (!isCaseId(fileId) || !isCaseId(caseId)) return problem(CASE_COPY.refusals.notFound, 404);

  const limit = limiter.check(session.user.id);
  if (!limit.ok) return problem(words.tooMany, 429, { "Retry-After": String(Math.max(1, Math.ceil(limit.retryAfterMs / 1000))) });

  let path: string;
  try {
    const onTeam = await onTeamWithCode(session.supabase, session.token);
    if (onTeam.error) throw onTeam.error;
    if (onTeam.data !== true) return problem(CASE_COPY.refusals.notFound, 404);
    const files = await caseRows(session.supabase, "case_files", caseId.toLowerCase());
    if (files.error) throw files.error;
    const file = files.data.find((f) => f.file_id === fileId.toLowerCase());
    if (!file) return problem(words.gone, 404);
    path = file.storage_path;
  } catch (error) {
    limiter.forget(session.user.id);
    console.error("[team/files] read failed:", error);
    return problem(words.failed, 502);
  }

  try {
    const signed = await createAdminClient().storage.from(WORKSPACE_BUCKET).createSignedUrl(path, FILE_LINK_SECONDS);
    if (signed.error || !signed.data?.signedUrl) throw signed.error ?? new Error("no link");
    return new Response(null, { status: 303, headers: { Location: signed.data.signedUrl, "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" } });
  } catch (error) {
    console.error("[team/files] making the link failed:", error);
    return problem(words.failed, 502);
  }
}

/**
 * A refusal, as plain words: a file's name on the case page is a link that
 * opens in a new tab, so this is what the member reads there, and a line of
 * JSON would be no way to tell them. About one case's file, so never cached.
 */
function problem(error: string, status: number, headers: Record<string, string> = {}) {
  return new Response(error, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store", ...headers } });
}
