import { NextResponse } from "next/server";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { createRateLimiter } from "@/lib/rate-limit";
import { isUuid } from "@/lib/school/sessions";
import type { PackageRow } from "@/lib/leaving/transfer-package";

export const runtime = "nodejs";

// Its own limiter, as the documents endpoint has: the child's page asks several endpoints at once.
const limiter = createRateLimiter({ windowMs: 60_000, max: 60 });

/**
 * GET /api/parent/children/[studentId]/transfer-package — a leaving child's
 * school transfer package for the family (L8c of docs/leaving-plan.md, Part
 * 7): each part, whether it applies and is ready, and the standing issue's
 * id and number, read from `transfer_package_for_family()` (migration
 * 20261202180000, #1166), which only the child's own family reads, and
 * always as the family sees it, also for a parent who works in the office.
 * Empty when the child is not leaving. The child's page shows the line "Aarav's school transfer
 * package: 4 of 5 ready" and joins the ready documents the family can see
 * into one download (app/parent/DocumentsSection.tsx); each PDF still comes
 * from ../documents/[issueId]/pdf, so nothing here hands over a file.
 *
 * 404, never 403, for a child who is not the caller's, as the documents
 * endpoint answers (#202, gap 5): the caller's own list of children
 * (`parent_children_display()`) decides first.
 */
export async function GET(req: Request, { params }: { params: Promise<{ studentId: string }> }) {
  const session = await resolveApiSession(req);
  if (!session) return json({ ok: false, error: "Sign in again." }, 401);

  const limit = limiter.check(session.user.id);
  if (!limit.ok) {
    const retryAfterSec = Math.max(1, Math.ceil(limit.retryAfterMs / 1000));
    return json({ ok: false, error: "Too many at once. Wait a moment." }, 429, { "Retry-After": String(retryAfterSec) });
  }

  const { studentId } = await params;
  if (!isUuid(studentId)) return json({ ok: false, error: "That child isn't on your list." }, 404);

  const { data: own, error: ownError } = await session.supabase.rpc("parent_children_display");
  if (ownError) return failed(session.user.id, ownError);
  const child = (own ?? []).find((row) => row.student_id === studentId);
  if (!child) return json({ ok: false, error: "That child isn't on your list." }, 404);

  const { data: rows, error } = await session.supabase.rpc("transfer_package_for_family", { p_school: child.school_id, p_student: studentId });
  if (error) {
    // A child on the caller's list whose package the database still refuses (a link not yet confirmed) is not theirs to read.
    if (error.hint === "transfer_not_allowed") return json({ ok: false, error: "That child isn't on your list." }, 404);
    return failed(session.user.id, error);
  }
  // Field by field, so a function that grows a column never widens what a family is sent.
  const parts: PackageRow[] = (rows ?? []).map((r) => ({
    part: r.part,
    applies: r.applies,
    ready: r.ready,
    issue_id: r.issue_id,
    number: r.number,
    issued_on: r.issued_on,
    last_day: r.last_day,
    recorded: r.recorded,
  }));
  return json({ ok: true, parts });
}

function failed(userId: string, error: unknown) {
  // Never the parent's fault: give the rate slot back so a genuine retry isn't locked out.
  limiter.forget(userId);
  console.error("[parent/children/:id/transfer-package] read failed:", error);
  return json({ ok: false, error: "Couldn't load right now. Try again in a moment." }, 502);
}

/** Every parent response is private and uncacheable: one family's documents. */
function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store", ...headers } });
}
