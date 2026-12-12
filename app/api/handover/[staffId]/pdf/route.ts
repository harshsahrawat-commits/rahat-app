// A leaver's handover as one PDF (L16d, plan check 9): the parts the person asking may see, read as them, so
// Mr Verma's copy holds his two parts and the admin's all six. The page's Download PDF button calls it.
import { NextResponse } from "next/server";
import { printedFrom, readHandover } from "@/app/[school]/handover/[staffId]/read";
import { todayInIndia } from "@/lib/attendance/register";
import { attachmentHeader, DOWNLOAD_KINDS, downloadName } from "@/lib/documents/print/downloads";
import { printPdf } from "@/lib/documents/print/pdf";
import { HANDOVER_WORDS as W } from "@/lib/leaving/handover-package";
import { handoverTitle, printableHandover, type PrintedHandover } from "@/lib/leaving/handover-print";
import { createRateLimiter } from "@/lib/rate-limit";
import { isAdminRole } from "@/lib/roles";
import { staffActorAt } from "@/lib/school/staff-actor";
import { isUuid } from "@/lib/school/sessions";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { readData } from "@/lib/supabase/read-guard";

export const runtime = "nodejs";
// A cold function unpacks Chromium (about three seconds) before the first print,
// and a print is tried twice, so the route keeps Vercel's default of five minutes,
// as the payslip's PDF does.
export const maxDuration = 300;

// Printing starts a browser tab, so one person's downloads are kept to a
// steady pace, as the payslips' and the Workspace's are.
const limiter = createRateLimiter({ windowMs: 60_000, max: 30 });

/**
 * GET /api/handover/<leaver's staff id>/pdf?school=<school id> — a leaver's
 * handover package as one PDF (L16d of docs/leaving-plan.md, Part 10; check
 * 9 of the plan Harsh approved on 3 December 2026).
 *
 * It is read exactly as the package page reads it, through the caller's own
 * client: the database's handover_package() decides which parts they see and
 * every part's contents are read as them, so Mr Verma's PDF holds his two
 * parts and the admin's all six. Someone the package shows nothing to gets
 * the page's "nothing here" as a 404. Nothing is stored: each download is
 * printed afresh.
 */
export async function GET(req: Request, { params }: { params: Promise<{ staffId: string }> }) {
  const session = await resolveApiSession(req);
  if (!session) return problem(W.pdf.signIn, 401);

  const { staffId } = await params;
  const schoolId = new URL(req.url).searchParams.get("school");
  if (!isUuid(staffId) || !schoolId || !isUuid(schoolId)) return problem(W.pdf.gone, 404);

  const limit = limiter.check(session.user.id);
  if (!limit.ok) {
    return problem(W.pdf.tooMany, 429, { "Retry-After": String(Math.max(1, Math.ceil(limit.retryAfterMs / 1000))) });
  }

  let printed: PrintedHandover;
  try {
    const found = await staffActorAt(session.supabase, session.user.id, { id: schoolId.toLowerCase() });
    if (!found.ok) {
      if (found.refusal === "try_again") throw new Error("could not read the person's staff row");
      return problem(found.refusal === "sign_in" ? W.pdf.signIn : W.pdf.gone, found.refusal === "sign_in" ? 401 : 404);
    }
    const { actor } = found;
    const view = await readHandover(actor, actor.slug, staffId.toLowerCase());
    if (!view) return problem(W.pdf.gone, 404);
    const school = readData(await actor.supabase.from("schools").select("name").eq("id", actor.schoolId).maybeSingle());
    const admin = isAdminRole(actor.role);
    printed = printedFrom(view, admin, school?.name ?? "", todayInIndia());
  } catch (error) {
    limiter.forget(session.user.id);
    console.error("[handover/pdf] read failed:", error);
    return problem(W.pdf.failed, 502);
  }

  try {
    const bytes = await printPdf(await printableHandover(printed));
    return new Response(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": DOWNLOAD_KINDS.pdf.type,
        "Content-Disposition": attachmentHeader(downloadName(handoverTitle(printed), "pdf")),
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("[handover/pdf] printing failed:", error);
    return problem(W.pdf.failed, 502);
  }
}

/** A refusal the browser shows as it is; about a colleague's work, so never cached. */
function problem(error: string, status: number, headers: Record<string, string> = {}) {
  return NextResponse.json({ ok: false, error }, { status, headers: { "Cache-Control": "private, no-store", ...headers } });
}
