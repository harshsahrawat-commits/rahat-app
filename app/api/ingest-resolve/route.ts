import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createRateLimiter } from "@/lib/rate-limit";
import { resolveDocument } from "@/lib/ingestion/resolve-document";
import { runTriage, type TriageRunResult } from "@/lib/ingestion/triage-engine";

export const runtime = "nodejs";
// Resolution is one DB lookup, but the triage engine that follows it commits
// records / writes tasks in the same request — give the chain headroom.
export const maxDuration = 60;

// Per-user limit. Resolution is one cheap DB lookup per document (no model
// call); sized for batch capture with the same headroom logic as ingest-extract.
// In-memory per Vercel instance — fine for alpha (see lib/rate-limit.ts).
const limiter = createRateLimiter({ windowMs: 5 * 60_000, max: 60 });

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

  const result = await resolveDocument(documentId);

  // A failed resolve is never the user's fault and never a broken capture —
  // the chain is re-runnable end to end, so give the rate slot back.
  if (!result.ok && "reason" in result && result.reason !== "not-found") {
    limiter.forget(user.id);
  }

  // The self-verifying step (ADR 0012): triage runs server-side right after
  // resolution, as the capturer. Clean cases commit themselves; every doubt
  // becomes a routed verification task. A triage failure leaves the document
  // 'staged' and re-runnable — never an error on a successful save.
  let triage: TriageRunResult | null = null;
  if (result.ok && result.outcome) {
    try {
      triage = await runTriage(documentId);
      if (
        triage.ok &&
        "outcome" in triage &&
        (triage.outcome === "committed" || triage.outcome === "attached")
      ) {
        revalidatePath("/[school]", "layout");
      }
    } catch (e) {
      // A THROW out of triage can land AFTER its commit rpc already saved the
      // student — a 500 here would tell the capturer their form failed while the
      // record is on the register. The document is safely 'committed' or still
      // 'staged' and the whole chain is re-runnable, so this stays a silent
      // background step: null triage, still a 200. The capture screen reads that
      // as the honest "we'll get to it shortly", and the office queue lists any
      // document whose check never concluded.
      // (`triage` is still null if runTriage itself threw; if the revalidate
      // did, the real outcome is already in hand and worth keeping.)
      console.error("[ingest-resolve] triage threw after resolution:", e);
    }
  }

  // 200 for every known outcome — the capture screen reads the triage outcome
  // for its status line and treats everything else as a silent background step.
  return NextResponse.json({ ...result, triage });
}
