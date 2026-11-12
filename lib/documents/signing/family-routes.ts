/**
 * What the family's signing endpoints share (app/api/parent/notices/
 * [noticeId]/sign/*): the signed-in parent, a steady pace, the notice and
 * child named in the address and the body, and answers that are private to
 * one family and never cached. The work is ./family.ts; who may do each is
 * the database's.
 *
 * Server only.
 */

import { NextResponse } from "next/server";
import { resolveApiSession, type ApiSession } from "@/lib/supabase/api-session";
import type { RateLimiter } from "@/lib/rate-limit";
import { isUuid } from "@/lib/school/sessions";
import { FAMILY_SIGNING_WORDS } from "../words";

/** The words when Rahat itself couldn't do it: never the parent's fault. */
export const FAMILY_COULDNT = "Couldn't reach Rahat just now. Try again in a moment.";

/** Every family answer is private and uncacheable. */
export function familyJson(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store", ...headers } });
}

/** A family signing outcome as an answer: refusals in words, Rahat's own failure as a 502 that gives the rate slot back. */
export function familyOutcome<T extends { ok: boolean; error?: string }>(outcome: T, session: ApiSession, limiter: RateLimiter) {
  if (outcome.ok) return familyJson(outcome);
  if (outcome.error === FAMILY_COULDNT) {
    limiter.forget(session.user.id);
    return familyJson(outcome, 502);
  }
  return familyJson(outcome, 409);
}

/**
 * The signed-in parent, the notice in the address and the child in the JSON
 * body, at a steady pace; or the answer to give instead. A malformed id is
 * answered like a stranger's.
 */
export async function familyRequest(
  req: Request,
  params: Promise<{ noticeId: string }>,
  limiter: RateLimiter,
): Promise<{ ok: true; session: ApiSession; noticeId: string; studentId: string; body: Record<string, unknown> } | { ok: false; response: Response }> {
  const session = await resolveApiSession(req);
  if (!session) return { ok: false, response: familyJson({ ok: false, error: "Sign in again." }, 401) };
  const limit = limiter.check(session.user.id);
  if (!limit.ok) {
    return {
      ok: false,
      response: familyJson({ ok: false, error: "Too many at once. Wait a moment." }, 429, {
        "Retry-After": String(Math.max(1, Math.ceil(limit.retryAfterMs / 1000))),
      }),
    };
  }
  const { noticeId } = await params;
  let body: Record<string, unknown> = {};
  try {
    const parsed: unknown = await req.json();
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) body = parsed as Record<string, unknown>;
  } catch {
    // An empty or broken body names no child, answered below.
  }
  const studentId = typeof body.studentId === "string" ? body.studentId.toLowerCase() : "";
  if (!isUuid(noticeId) || !isUuid(studentId)) {
    return { ok: false, response: familyJson({ ok: false, error: FAMILY_SIGNING_WORDS.errors.notHere }, 404) };
  }
  return { ok: true, session, noticeId: noticeId.toLowerCase(), studentId, body };
}
