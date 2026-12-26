/**
 * What the endpoints a family hands homework in with share (app/api/parent/
 * children/[studentId]/homework/[homeworkId]/hand-in/*): the signed-in
 * parent, a steady pace, the child and the piece named in the address, and
 * the JSON body. The answers are the family's other endpoints' own
 * (lib/documents/signing/family-routes.ts).
 *
 * Server only.
 */

import { familyJson } from "@/lib/documents/signing/family-routes";
import type { RateLimiter } from "@/lib/rate-limit";
import { isUuid } from "@/lib/school/sessions";
import { resolveApiSession, type ApiSession } from "@/lib/supabase/api-session";
import { HAND_IN_WORDS } from "./hand-in-words";

export type HandInParams = { params: Promise<{ studentId: string; homeworkId: string }> };

export async function handInRequest(
  req: Request,
  { params }: HandInParams,
  limiter: RateLimiter,
): Promise<
  | { ok: true; session: ApiSession; piece: { studentId: string; homeworkId: string; userId: string }; body: Record<string, unknown> }
  | { ok: false; response: Response }
> {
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
  const { studentId, homeworkId } = await params;
  if (!isUuid(studentId) || !isUuid(homeworkId)) {
    return { ok: false, response: familyJson({ ok: false, error: HAND_IN_WORDS.errors.notHere }, 404) };
  }
  let body: Record<string, unknown> = {};
  try {
    const parsed: unknown = await req.json();
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) body = parsed as Record<string, unknown>;
  } catch {
    // An empty or broken body names nothing, which each endpoint refuses in words.
  }
  return { ok: true, session, piece: { studentId: studentId.toLowerCase(), homeworkId: homeworkId.toLowerCase(), userId: session.user.id }, body };
}
