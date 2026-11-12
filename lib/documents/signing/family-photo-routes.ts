/**
 * What the parent's signature photo endpoints share (app/api/parent/
 * signature): the signed-in parent at a steady pace, and the school named in
 * the JSON body. The work is ./family-photo.ts; who may keep a photo where is
 * the database's.
 *
 * Server only.
 */

import { resolveApiSession, type ApiSession } from "@/lib/supabase/api-session";
import type { RateLimiter } from "@/lib/rate-limit";
import { isUuid } from "@/lib/school/sessions";
import { FAMILY_SIGNATURE_PHOTO_WORDS } from "../words";
import { familyJson } from "./family-routes";

/** The signed-in parent and the school in the body, or the answer to give instead. A malformed school is answered like a stranger's. */
export async function familyPhotoRequest(
  req: Request,
  limiter: RateLimiter,
): Promise<{ ok: true; session: ApiSession; schoolId: string; body: Record<string, unknown> } | { ok: false; response: Response }> {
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
  let body: Record<string, unknown> = {};
  try {
    const parsed: unknown = await req.json();
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) body = parsed as Record<string, unknown>;
  } catch {
    // An empty or broken body names no school, answered below.
  }
  const schoolId = typeof body.schoolId === "string" ? body.schoolId.toLowerCase() : "";
  if (!isUuid(schoolId)) return { ok: false, response: familyJson({ ok: false, error: FAMILY_SIGNATURE_PHOTO_WORDS.errors.notYours }, 404) };
  return { ok: true, session, schoolId, body };
}
