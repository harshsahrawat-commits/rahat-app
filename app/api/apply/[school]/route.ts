import { arrivingPath } from "@/lib/documents/rules";
import { NextResponse, type NextRequest } from "next/server";
import { accessCodeHash, newAccessCode } from "@/lib/admissions/access-code";
import { checkApplication, type WaitReason } from "@/lib/admissions/application";
import { checkDocuments, documentPath, DOCUMENTS_BUCKET, type DocumentKind } from "@/lib/admissions/documents";
import { proofsOfClaims } from "@/lib/admissions/entry-claims";
import { getClientIp } from "@/lib/client-ip";
import { isJsonRequest } from "@/lib/json-request";
import { istToday } from "@/lib/dates";
import { sendApplicationReceived } from "@/lib/email/application-received";
import { createRateLimiter } from "@/lib/rate-limit";
import { passesRobotCheck } from "@/lib/robot-check";
import { SLUG_PATTERN } from "@/lib/school/reserved-slugs";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/database.types";

/**
 * POST /api/apply/<school> — a parent sends the school's admission form, or
 * joins its waiting list (docs/admissions.md, step 3). Public: no sign-in.
 *
 * The route checks the size, a hidden trap field, the shape and every rule
 * that does not depend on the Class (checkApplication), the "I'm not a robot"
 * check (#349, lib/robot-check.ts), and soft limits per network address and
 * per school, as the waitlist does. Then the database
 * function submit_admission_application, which only Rahat's server may run,
 * checks the Class's own rules, decides between the application and the
 * waiting list from the Class's state at that moment, and saves it. A
 * confirmation email goes to the email the parents chose for the sign-in;
 * it is best effort, after the save.
 *
 * Documents (step 4): the form lists the files the parent chose (kind, page,
 * type, size); after the save, the answer carries a one-time upload link for
 * each, made with the service role for that application's folder of the
 * private bucket admission-documents, which never overwrites. The phone
 * uploads straight to it, then calls POST /api/apply/<school>/documents to
 * have what arrived recorded. A link that can't be made leaves the
 * application saved and says so.
 *
 * Entry level (step 14): for Nursery, KG or Class I in a published scheme the
 * application carries its group and claims, which the database checks against
 * the scheme, and the files may include the proof for each claim made. Outside
 * the scheme's window the database refuses the form (entry_closed).
 *
 * The private code (step 18): a new form gets one, shown once in the answer
 * and in the confirmation email; the database keeps only its hash
 * (set_admission_code). The same form sent again keeps the first code, and
 * the answer says it went in the first email.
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

export type UploadLink = { kind: DocumentKind; n: number; path: string; token: string };

type Answer =
  | {
      ok: true;
      reference: string;
      kind: "application" | "waiting_list";
      reason: WaitReason | null;
      emailedTo: string | null;
      uploads: UploadLink[];
      uploadsFailed: boolean;
      /** The day of the first list, for an entry-level application. */
      firstList: string | null;
      /** The private code for the application's own page; null when the same form came again, or it couldn't be made. */
      accessCode: string | null;
    }
  | {
      ok: false;
      error: "invalid_request" | "too_large" | "not_found" | "invalid" | "robot_check" | "class_unavailable" | "entry_closed" | "rate_limited" | "save_failed";
    };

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

  if (!isJsonRequest(req.headers)) {
    return answer({ ok: false, error: "invalid_request" }, 415);
  }
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return answer({ ok: false, error: "too_large" }, 413);
  const raw = await req.text();
  if (Buffer.byteLength(raw, "utf8") > MAX_BODY_BYTES) return answer({ ok: false, error: "too_large" }, 413);

  let body: { application?: unknown; website?: unknown; documents?: unknown };
  try {
    body = JSON.parse(raw);
  } catch {
    return answer({ ok: false, error: "invalid_request" }, 400);
  }
  if (!body || typeof body !== "object") return answer({ ok: false, error: "invalid_request" }, 400);

  // The hidden field a person never sees: whatever filled it in is told it
  // worked, and nothing is saved or sent.
  if (typeof body.website === "string" && body.website.trim() !== "") {
    return answer({ ok: true, reference: decoyReference(), kind: "application", reason: null, emailedTo: null, uploads: [], uploadsFailed: false, firstList: null, accessCode: null });
  }

  const t = istToday();
  const today = `${t.year}-${String(t.month).padStart(2, "0")}-${String(t.day).padStart(2, "0")}`;
  const application = checkApplication(body.application, today);
  if (!application) return answer({ ok: false, error: "invalid" }, 400);
  const documents = checkDocuments(body.documents, application.first_time_in_school, proofsOfClaims(application.entry ?? null));
  if (!documents) return answer({ ok: false, error: "invalid" }, 400);

  const ip = getClientIp(req);
  // Before the limits, so a request without a pass never spends a family's slot.
  if (!(await passesRobotCheck(req, ip))) return answer({ ok: false, error: "robot_check" }, 403);
  if (!perAddress.check(ip).ok) return answer({ ok: false, error: "rate_limited" }, 429);
  if (!perSchool.check(school).ok) {
    perAddress.forget(ip);
    return answer({ ok: false, error: "rate_limited" }, 429);
  }

  const admin = createAdminClient();
  let saved: {
    reference: string;
    duplicate: boolean;
    kind: "application" | "waiting_list";
    reason: WaitReason | null;
    school_name: string;
    class_name: string;
    session_name: string;
    first_list: string | null;
  };
  try {
    const { data, error } = await admin.rpc("submit_admission_application", {
      p_slug: school,
      p_application: application as unknown as Json,
    });
    if (error) {
      if (error.hint === "application_school_unknown") return answer({ ok: false, error: "not_found" }, 404);
      if (error.hint === "application_class_unavailable") return answer({ ok: false, error: "class_unavailable" }, 409);
      if (error.hint === "application_entry_closed") return answer({ ok: false, error: "entry_closed" }, 409);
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

  // The private code, once: the same form sent again keeps the first.
  let accessCode: string | null = null;
  if (!saved.duplicate) {
    try {
      const code = newAccessCode();
      const { data, error } = await admin.rpc("set_admission_code", {
        p_slug: school,
        p_reference: saved.reference,
        p_code_hash: accessCodeHash(saved.reference, code),
        p_replace: false,
      });
      if (error) throw error;
      if ((data as { set?: boolean } | null)?.set) accessCode = code;
    } catch (err) {
      console.error("[apply] Couldn't give the private code (the application is saved):", err);
    }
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
        firstList: saved.first_list ?? null,
        accessCode,
      });
      if (sent.ok) emailedTo = signIn.email;
    } catch (err) {
      console.error("[apply] Confirmation email failed (the application is saved):", err);
    }
  }

  // One-time upload links for the files chosen, also when the same form came
  // again: the phone may be retrying uploads that failed.
  let uploads: UploadLink[] = [];
  let uploadsFailed = false;
  if (documents.length > 0) {
    try {
      const target = await admin.rpc("admission_upload_target", { p_slug: school, p_reference: saved.reference });
      const ids = target.data as { school_id: string; application_id: string } | null;
      if (target.error || !ids) throw target.error ?? new Error("no upload target");
      uploads = await Promise.all(
        documents.map(async (doc) => {
          const path = documentPath(ids.school_id, ids.application_id, doc);
          const signed = await admin.storage.from(DOCUMENTS_BUCKET).createSignedUploadUrl(arrivingPath(path));
          if (signed.error || !signed.data) throw signed.error ?? new Error("no upload link");
          return { kind: doc.kind, n: doc.n, path: arrivingPath(path), token: signed.data.token };
        }),
      );
    } catch (err) {
      console.error("[apply] Couldn't make the upload links (the application is saved):", err);
      uploads = [];
      uploadsFailed = true;
    }
  }

  return answer({
    ok: true,
    reference: saved.reference,
    kind: saved.kind,
    reason: saved.reason,
    emailedTo,
    uploads,
    uploadsFailed,
    firstList: saved.first_list ?? null,
    accessCode,
  });
}
