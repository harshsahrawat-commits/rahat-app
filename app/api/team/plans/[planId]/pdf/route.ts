/**
 * GET /api/team/plans/<version>/pdf?case=<id>: one version of a school's
 * week-two plan as a PDF (docs/adapting-plan.md, section 5.5), for the owner
 * to send to the principal and the school's other decision makers once he
 * has checked it (the owner, 28 November 2026). Only the newest version,
 * and only once he checked it, prints: what the school reads is what he
 * read, and never a version a newer one replaced.
 *
 * The version is read through the caller's own sign-in, through the team's
 * functions, which refuse anyone not on the Rahat team, so nobody at a
 * school learns a case file is there (the owner's decisions 8 and 18).
 * Nothing is stored: each download is printed afresh from the saved version,
 * which never changes. The plan carries no name of who said what.
 */

import { CASE_COPY } from "@/app/team/[school]/case-view";
import { PLAN_COPY, savedPlan } from "@/app/team/[school]/plan/plan-view";
import { caseRows } from "@/lib/adapting/case-db";
import { isCaseId } from "@/lib/adapting/case-entry";
import { planTitle, printablePlan } from "@/lib/adapting/plan-print";
import { attachmentHeader, DOWNLOAD_KINDS, downloadName } from "@/lib/documents/print/downloads";
import { printPdf } from "@/lib/documents/print/pdf";
import { createRateLimiter } from "@/lib/rate-limit";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { onTeamWithCode } from "@/lib/supabase/team-code-step";

export const runtime = "nodejs";
// A cold function unpacks Chromium (about three seconds) before the first print,
// and a print is tried twice, so the route keeps Vercel's default of five minutes,
// as the Calendar page states it.
export const maxDuration = 300;

// Printing starts a browser tab, so one member's downloads are kept to a steady pace.
const limiter = createRateLimiter({ windowMs: 60_000, max: 30 });

const words = PLAN_COPY.pdf;

export async function GET(req: Request, { params }: { params: Promise<{ planId: string }> }) {
  const session = await resolveApiSession(req);
  if (!session) return problem(CASE_COPY.refusals.signIn, 401);

  const { planId } = await params;
  const caseId = new URL(req.url).searchParams.get("case") ?? "";
  if (!isCaseId(planId) || !isCaseId(caseId)) return problem(CASE_COPY.refusals.notFound, 404);

  const limit = limiter.check(session.user.id);
  if (!limit.ok) return problem(words.tooMany, 429, { "Retry-After": String(Math.max(1, Math.ceil(limit.retryAfterMs / 1000))) });

  let html: string;
  let title: string;
  try {
    const onTeam = await onTeamWithCode(session.supabase, session.token);
    if (onTeam.error) throw onTeam.error;
    if (onTeam.data !== true) return problem(CASE_COPY.refusals.notFound, 404);
    const plans = await caseRows(session.supabase, "case_plans", caseId.toLowerCase());
    if (plans.error) throw plans.error;
    const row = plans.data.find((p) => p.id === planId.toLowerCase());
    if (!row) return problem(words.gone, 404);
    if (plans.data.some((p) => p.version_no > row.version_no)) return problem(PLAN_COPY.refusals.notLatest, 409);
    if (row.checked_at === null) return problem(words.notChecked, 409);
    const saved = savedPlan(row.body);
    if (!saved) return problem(PLAN_COPY.refusals.cannotRead, 409);
    title = planTitle(saved.plan, row.version_no);
    html = await printablePlan(saved.plan, row.version_no);
  } catch (error) {
    limiter.forget(session.user.id);
    console.error("[team/plans/pdf] read failed:", error);
    return problem(words.failed, 502);
  }

  try {
    const bytes = await printPdf(html);
    return new Response(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": DOWNLOAD_KINDS.pdf.type,
        "Content-Disposition": attachmentHeader(downloadName(title, "pdf")),
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    // Chromium failing is not the member's doing, so it does not count against them.
    limiter.forget(session.user.id);
    console.error("[team/plans/pdf] printing failed:", error);
    return problem(words.failed, 502);
  }
}

/** A refusal as plain words: the download opens in a new tab, where the member reads it. About one case, so never cached. */
function problem(error: string, status: number, headers: Record<string, string> = {}) {
  return new Response(error, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store", ...headers } });
}
