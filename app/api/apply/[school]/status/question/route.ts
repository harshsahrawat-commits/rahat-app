import { NextResponse, type NextRequest } from "next/server";
import { accessCodeHash } from "@/lib/admissions/access-code";
import { readStatusRequest } from "@/lib/admissions/status-request";
import { getClientIp } from "@/lib/client-ip";
import { createRateLimiter } from "@/lib/rate-limit";
import { SLUG_PATTERN } from "@/lib/school/reserved-slugs";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * POST /api/apply/<school>/status/question — a family asks the school about
 * its entry-level points from the application's own page (docs/admissions.md,
 * step 18), with the reference and the private code. Public: no sign-in. The
 * database decides the rest (ask_admission_question, which only Rahat's
 * server may run): an entry Class, the scheme's window for questions, the
 * length, at most three waiting. The office answers on its Questions page,
 * and the answer is emailed.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const perAddress = createRateLimiter({ windowMs: 10 * 60_000, max: 10 });

export type QuestionError =
  | "invalid_request"
  | "too_large"
  | "not_found"
  | "invalid"
  | "unknown"
  | "entry_only"
  | "closed"
  | "too_many"
  | "rate_limited"
  | "failed";
type Answer = { ok: true } | { ok: false; error: QuestionError };
const answer = (body: Answer, status = 200) => NextResponse.json(body, { status, headers: { "cache-control": "no-store" } });

const HINTS: Record<string, { error: QuestionError; status: number }> = {
  admission_status_unknown: { error: "unknown", status: 404 },
  admission_questions_entry_only: { error: "entry_only", status: 409 },
  admission_questions_closed: { error: "closed", status: 409 },
  admission_question_invalid: { error: "invalid", status: 400 },
  admission_questions_too_many: { error: "too_many", status: 409 },
};

export async function POST(req: NextRequest, { params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  if (!SLUG_PATTERN.test(school) || school.length > 63) return answer({ ok: false, error: "not_found" }, 404);
  const asked = await readStatusRequest(req, 8_192);
  if (asked === "too_large") return answer({ ok: false, error: "too_large" }, 413);
  if (asked === "invalid_request") return answer({ ok: false, error: "invalid_request" }, 400);
  if (asked === "invalid" || !asked.code) return answer({ ok: false, error: "unknown" }, 404);
  if (!asked.question || asked.question.length > 1000) return answer({ ok: false, error: "invalid" }, 400);

  if (!perAddress.check(getClientIp(req)).ok) return answer({ ok: false, error: "rate_limited" }, 429);

  try {
    const { error } = await createAdminClient().rpc("ask_admission_question", {
      p_slug: school,
      p_reference: asked.reference,
      p_code_hash: accessCodeHash(asked.reference, asked.code),
      p_question: asked.question,
    });
    if (error) {
      const known = error.hint ? HINTS[error.hint] : undefined;
      if (known) return answer({ ok: false, error: known.error }, known.status);
      throw error;
    }
    return answer({ ok: true });
  } catch (err) {
    console.error("[apply/status/question] Couldn't save the question:", err);
    return answer({ ok: false, error: "failed" }, 502);
  }
}
