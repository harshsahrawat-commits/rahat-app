import { NextResponse, type NextRequest } from "next/server";
import { DOCUMENTS_BUCKET, type DocumentKind } from "@/lib/admissions/documents";
import { getClientIp } from "@/lib/client-ip";
import { arrivedFolder } from "@/lib/documents/arrived-file";
import { isJsonRequest } from "@/lib/json-request";
import { createRateLimiter } from "@/lib/rate-limit";
import { SLUG_PATTERN } from "@/lib/school/reserved-slugs";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * POST /api/apply/<school>/documents — after a parent's phone has uploaded
 * the application's files through its one-time links, record what arrived
 * (docs/admissions.md, step 4). Public: the body names only the reference.
 *
 * The database function record_application_documents, which only Rahat's
 * server may run, looks in that application's folder of the private bucket
 * and records the files the storage service has finished taking in, named and
 * sized as the rules allow, for an application sent in the last day. Knowing
 * a reference lets nobody add a file: only the upload links can, and they
 * were given to the phone that sent the form.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// A form records its files once, and again after a retry.
const perAddress = createRateLimiter({ windowMs: 10 * 60_000, max: 20 });

const REFERENCE = /^ADM-[0-9A-F]{4}-[0-9A-F]{4}$/;

type Answer =
  | { ok: true; received: { kind: DocumentKind; n: number }[] }
  | { ok: false; error: "invalid_request" | "not_found" | "rate_limited" | "save_failed" };

const answer = (body: Answer, status = 200) => NextResponse.json(body, { status });

export async function POST(req: NextRequest, { params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  if (!SLUG_PATTERN.test(school) || school.length > 63) return answer({ ok: false, error: "not_found" }, 404);
  if (!isJsonRequest(req.headers)) {
    return answer({ ok: false, error: "invalid_request" }, 415);
  }
  const raw = await req.text();
  if (Buffer.byteLength(raw, "utf8") > 1024) return answer({ ok: false, error: "invalid_request" }, 413);
  let body: { reference?: unknown };
  try {
    body = JSON.parse(raw);
  } catch {
    return answer({ ok: false, error: "invalid_request" }, 400);
  }
  if (!body || typeof body.reference !== "string" || !REFERENCE.test(body.reference)) {
    return answer({ ok: false, error: "invalid_request" }, 400);
  }

  const ip = getClientIp(req);
  if (!perAddress.check(ip).ok) return answer({ ok: false, error: "rate_limited" }, 429);

  try {
    const admin = createAdminClient();
    // What came up is made clean and put in the application's folder before
    // the database records it (#1916). The folder is named for two hours after
    // the form, which is as long as the upload links work; after that only
    // what is already there is recorded.
    const target = await admin.rpc("admission_upload_target", { p_slug: school, p_reference: body.reference });
    if (target.error) throw target.error;
    const ids = target.data as { school_id: string; application_id: string } | null;
    if (ids) {
      const clean = await arrivedFolder(DOCUMENTS_BUCKET, `${ids.school_id}/${ids.application_id}`, "", { dropUnreadable: true });
      if (!clean.ok) throw new Error(clean.why);
    }
    const { data, error } = await admin.rpc("record_application_documents", {
      p_slug: school,
      p_reference: body.reference,
    });
    if (error) {
      if (error.hint === "application_unknown") return answer({ ok: false, error: "not_found" }, 404);
      console.error("[apply/documents] Failed to record:", error);
      perAddress.forget(ip);
      return answer({ ok: false, error: "save_failed" }, 502);
    }
    return answer({ ok: true, received: (data ?? []) as unknown as { kind: DocumentKind; n: number }[] });
  } catch (err) {
    console.error("[apply/documents] Unexpected error recording:", err);
    perAddress.forget(ip);
    return answer({ ok: false, error: "save_failed" }, 502);
  }
}
