import { NextResponse, type NextRequest } from "next/server";
import { accessCodeHash, newAccessCode } from "@/lib/admissions/access-code";
import { readStatusRequest } from "@/lib/admissions/status-request";
import { getClientIp } from "@/lib/client-ip";
import { sendStatusCode } from "@/lib/email/status-code";
import { createRateLimiter } from "@/lib/rate-limit";
import { passesRobotCheck } from "@/lib/robot-check";
import { SLUG_PATTERN } from "@/lib/school/reserved-slugs";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * POST /api/apply/<school>/status/code — a family that lost its private code
 * asks for a new one (docs/admissions.md, step 18). Public: no sign-in. The
 * new code replaces the old and goes only to the email the family chose for
 * its sign-in; this answer never says whether the reference exists or where
 * the email went, so it can't be used to learn either. The database changes a
 * code at most every ten minutes (set_admission_code), so nobody can keep a
 * family's code changing; three asks an hour from one address are plenty. The
 * "I'm not a robot" check (#349, lib/robot-check.ts) keeps a script from
 * sending these emails at all.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const perAddress = createRateLimiter({ windowMs: 60 * 60_000, max: 3 });

type Answer = { ok: true } | { ok: false; error: "invalid_request" | "too_large" | "not_found" | "invalid" | "robot_check" | "rate_limited" };
const answer = (body: Answer, status = 200) => NextResponse.json(body, { status, headers: { "cache-control": "no-store" } });

export async function POST(req: NextRequest, { params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  if (!SLUG_PATTERN.test(school) || school.length > 63) return answer({ ok: false, error: "not_found" }, 404);
  const asked = await readStatusRequest(req);
  if (asked === "too_large") return answer({ ok: false, error: "too_large" }, 413);
  if (asked === "invalid_request") return answer({ ok: false, error: "invalid_request" }, 400);
  if (asked === "invalid") return answer({ ok: false, error: "invalid" }, 400);

  const ip = getClientIp(req);
  // Before the limit, so a request without a pass never spends a family's ask.
  if (!(await passesRobotCheck(req, ip))) return answer({ ok: false, error: "robot_check" }, 403);
  if (!perAddress.check(ip).ok) return answer({ ok: false, error: "rate_limited" }, 429);

  try {
    const code = newAccessCode();
    const { data, error } = await createAdminClient().rpc("set_admission_code", {
      p_slug: school,
      p_reference: asked.reference,
      p_code_hash: accessCodeHash(asked.reference, code),
      p_replace: true,
    });
    if (error) throw error;
    const set = data as { set: boolean; school?: string; class_name?: string; session_name?: string; child?: string; family?: { name: string; email: string } | null } | null;
    if (set?.set && set.family?.email) {
      await sendStatusCode({
        to: set.family.email,
        parentName: set.family.name,
        childName: set.child ?? "",
        school: set.school ?? "",
        className: set.class_name ?? "",
        sessionName: set.session_name ?? "",
        reference: asked.reference,
        accessCode: code,
      });
    }
  } catch (err) {
    console.error("[apply/status/code] Couldn't give a new code:", err);
  }
  // The same answer whatever happened, so the reference's existence stays private.
  return answer({ ok: true });
}
