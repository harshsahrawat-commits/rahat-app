import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createRateLimiter } from "@/lib/rate-limit";
import { extractFields } from "@/lib/ingestion/extract-fields";

export const runtime = "nodejs";
// A blob download + one multimodal model call with adaptive thinking can take
// 10-30s. Give it room.
export const maxDuration = 60;

// Per-user limit. Capture fires one extract per new document; this cap guards the
// model budget against a retry loop or stolen-cookie abuse. Sized for batch
// capture (a 20-photo batch is a normal onboarding flow) with headroom. In-memory
// per Vercel instance — fine for alpha (see lib/rate-limit.ts).
const limiter = createRateLimiter({ windowMs: 5 * 60_000, max: 40 });

export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Sign in again." }, { status: 401 });
  }

  const limit = limiter.check(user.id);
  if (!limit.ok) {
    const retryAfterSec = Math.max(1, Math.ceil(limit.retryAfterMs / 1000));
    return NextResponse.json(
      { ok: false, error: "Too many at once. Wait a moment." },
      { status: 429, headers: { "Retry-After": String(retryAfterSec) } },
    );
  }

  let body: { documentId?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid request." }, { status: 400 });
  }
  const documentId = typeof body.documentId === "string" ? body.documentId : "";
  if (!documentId) {
    return NextResponse.json({ ok: false, error: "Missing document." }, { status: 400 });
  }

  const result = await extractFields(documentId);

  // Extraction being unconfigured or failing is not the user's fault and must not
  // look like a broken capture — give the rate slot back so a genuine retry isn't
  // blocked. The document is safely stored and re-extractable later.
  if (!result.ok && "reason" in result && result.reason !== "not-found") {
    limiter.forget(user.id);
  }

  // 200 for every known outcome — the client treats this as a quiet background
  // step and never surfaces it as an error. (Auth/rate-limit handled above.)
  return NextResponse.json(result);
}
