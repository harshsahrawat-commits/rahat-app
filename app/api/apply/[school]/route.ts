import { NextResponse, type NextRequest } from "next/server";
import { checkApplication, type WaitReason } from "@/lib/admissions/application";
import { getClientIp } from "@/lib/client-ip";
import { istToday } from "@/lib/dates";
import { sendApplicationReceived } from "@/lib/email/application-received";
import { createRateLimiter } from "@/lib/rate-limit";
import { SLUG_PATTERN } from "@/lib/school/reserved-slugs";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/database.types";

/**
 * POST /api/apply/<school> — a parent sends the school's admission form, or
 * joins its waiting list (docs/admissions.md, step 3). Public: no sign-in.
 *
 * The route checks the size, a hidden trap field, the shape and every rule
 * that does not depend on the Class (checkApplication), and soft limits per
 * network address and per school, as the waitlist does. Then the database
 * function submit_admission_application, which only Rahat's server may run,
 * checks the Class's own rules, decides between the application and the
 * waiting list from the Class's state at that moment, and saves it. A
 * confirmation email goes to the email the parents chose for the sign-in;
 * it is best effort, after the save.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// A parent sends one form, perhaps a second for a sibling or after a
// mistake; five in ten minutes from one address is plenty. A school's form
// may be busy on its first morning, but not 200 an hour. Process-local per
// Vercel instance, like the waitlist's (lib/rate-limit.ts).
const perAddress = createRateLimiter({ windowMs: 10 * 60_000, max: 5 });
const perSchool = createRateLimiter({ windowMs: 60 * 60_000, max: 200 });

// An application is a few kilobytes; 32 KB is roomy and still stops abuse
// before parsing.
const MAX_BODY_BYTES = 32_768;

type Answer =
  | { ok: true; reference: string; kind: "application" | "waiting_list"; reason: WaitReason | null; emailedTo: string | null }
  | { ok: false; error: "invalid_request" | "too_large" | "not_found" | "invalid" | "class_unavailable" | "rate_limited" | "save_failed" };

const answer = (body: Answer, status = 200) => NextResponse.json(body, { status });

/** A reference that looks real, for a bot that filled in the trap field. */
function decoyReference(): string {
  const hex = crypto.randomUUID().replace(/-/g, "").toUpperCase();
  return `ADM-${hex.slice(0, 4)}-${hex.slice(4, 8)}`;
}

const INVALID_CODES = new Set(["23514", "23502", "23505", "22P02", "22007", "22008"]);

export async function POST(req: NextRequest, { params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  if (!SLUG_PATTERN.test(school) || school.length > 63) return answer({ ok: false, error: "not_found" }, 404);

  if (!(req.headers.get("content-type") ?? "").toLowerCase().includes("application/json")) {
    return answer({ ok: false, error: "invalid_request" }, 415);
  }
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return answer({ ok: false, error: "too_large" }, 413);
  const raw = await req.text();
  if (Buffer.byteLength(raw, "utf8") > MAX_BODY_BYTES) return answer({ ok: false, error: "too_large" }, 413);

  let body: { application?: unknown; website?: unknown };
  try {
    body = JSON.parse(raw);
  } catch {
    return answer({ ok: false, error: "invalid_request" }, 400);
  }
  if (!body || typeof body !== "object") return answer({ ok: false, error: "invalid_request" }, 400);

  // The hidden field a person never sees: whatever filled it in is told it
  // worked, and nothing is saved or sent.
  if (typeof body.website === "string" && body.website.trim() !== "") {
    return answer({ ok: true, reference: decoyReference(), kind: "application", reason: null, emailedTo: null });
  }

  const t = istToday();
  const today = `${t.year}-${String(t.month).padStart(2, "0")}-${String(t.day).padStart(2, "0")}`;
  const application = checkApplication(body.application, today);
  if (!application) return answer({ ok: false, error: "invalid" }, 400);

  const ip = getClientIp(req);
  if (!perAddress.check(ip).ok) return answer({ ok: false, error: "rate_limited" }, 429);
  if (!perSchool.check(school).ok) {
    perAddress.forget(ip);
    return answer({ ok: false, error: "rate_limited" }, 429);
  }

  let saved: {
    reference: string;
    duplicate: boolean;
    kind: "application" | "waiting_list";
    reason: WaitReason | null;
    school_name: string;
    class_name: string;
    session_name: string;
  };
  try {
    const { data, error } = await createAdminClient().rpc("submit_admission_application", {
      p_slug: school,
      p_application: application as unknown as Json,
    });
    if (error) {
      if (error.hint === "application_school_unknown") return answer({ ok: false, error: "not_found" }, 404);
      if (error.hint === "application_class_unavailable") return answer({ ok: false, error: "class_unavailable" }, 409);
      if (error.hint === "application_invalid" || INVALID_CODES.has(error.code)) {
        console.error("[apply] Refused by the database:", error.message);
        return answer({ ok: false, error: "invalid" }, 400);
      }
      console.error("[apply] Failed to save:", error);
      perAddress.forget(ip);
      perSchool.forget(school);
      return answer({ ok: false, error: "save_failed" }, 502);
    }
    saved = data as unknown as typeof saved;
  } catch (err) {
    console.error("[apply] Unexpected error saving:", err);
    perAddress.forget(ip);
    perSchool.forget(school);
    return answer({ ok: false, error: "save_failed" }, 502);
  }

  // The family's sign-in email; checkApplication made sure there is one.
  const signIn = application.people.find((p) => p.for_sign_in)!;
  let emailedTo: string | null = null;
  if (!saved.duplicate) {
    try {
      const sent = await sendApplicationReceived({
        to: signIn.email!,
        parentName: signIn.full_name,
        childName: [application.first_name, application.last_name].filter(Boolean).join(" "),
        school: saved.school_name,
        className: saved.class_name,
        sessionName: saved.session_name,
        reference: saved.reference,
        kind: saved.kind,
        reason: saved.reason,
      });
      if (sent.ok) emailedTo = signIn.email;
    } catch (err) {
      console.error("[apply] Confirmation email failed (the application is saved):", err);
    }
  }

  return answer({ ok: true, reference: saved.reference, kind: saved.kind, reason: saved.reason, emailedTo });
}
