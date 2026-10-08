import { NextResponse, type NextRequest } from "next/server";
import { accessCodeHash } from "@/lib/admissions/access-code";
import { readStatusRequest } from "@/lib/admissions/status-request";
import type { StatusView } from "@/lib/admissions/status-view";
import { getClientIp } from "@/lib/client-ip";
import { createRateLimiter } from "@/lib/rate-limit";
import { SLUG_PATTERN } from "@/lib/school/reserved-slugs";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * POST /api/apply/<school>/status — a family opens its application's own
 * page with the reference and the private code (docs/admissions.md, step 18).
 * Public: no sign-in. The code travels in the body, never in an address; the
 * database compares only its hash (admission_status, which only Rahat's
 * server may run). A wrong reference and a wrong code answer the same, so
 * the page can't be used to learn which references exist. A few tries a
 * minute from one address is plenty for a parent and far too few to guess a
 * code.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Process-local per Vercel instance, like the form's (lib/rate-limit.ts).
const perAddress = createRateLimiter({ windowMs: 10 * 60_000, max: 20 });

type Answer = { ok: true; status: StatusView } | { ok: false; error: "invalid_request" | "too_large" | "not_found" | "invalid" | "unknown" | "rate_limited" | "failed" };
const answer = (body: Answer, status = 200) => NextResponse.json(body, { status, headers: { "cache-control": "no-store" } });

export async function POST(req: NextRequest, { params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  if (!SLUG_PATTERN.test(school) || school.length > 63) return answer({ ok: false, error: "not_found" }, 404);
  const asked = await readStatusRequest(req);
  if (asked === "too_large") return answer({ ok: false, error: "too_large" }, 413);
  if (asked === "invalid_request") return answer({ ok: false, error: "invalid_request" }, 400);
  if (asked === "invalid" || !asked.code) return answer({ ok: false, error: "unknown" }, 404);

  if (!perAddress.check(getClientIp(req)).ok) return answer({ ok: false, error: "rate_limited" }, 429);

  try {
    const { data, error } = await createAdminClient().rpc("admission_status", {
      p_slug: school,
      p_reference: asked.reference,
      p_code_hash: accessCodeHash(asked.reference, asked.code),
    });
    if (error) throw error;
    if (!data) return answer({ ok: false, error: "unknown" }, 404);
    return answer({ ok: true, status: data as unknown as StatusView });
  } catch (err) {
    console.error("[apply/status] Couldn't read the application:", err);
    return answer({ ok: false, error: "failed" }, 502);
  }
}
