import { NextResponse, type NextRequest } from "next/server";
import { getClientIp } from "@/lib/client-ip";
import { classifyContact, EMAIL_REGEX, canonicalizePhone } from "@/lib/contact";
import { isJsonRequest } from "@/lib/json-request";
import { createRateLimiter } from "@/lib/rate-limit";
import { passesRobotCheck } from "@/lib/robot-check";
import { isWaitlistRole } from "@/lib/waitlist";
import { sendWaitlistConfirmation } from "@/lib/waitlist-email";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// One submission per client per 30s. Reuses the shared, tested sliding-window
// limiter instead of a bespoke Map. Process-local per Vercel instance — a soft
// guard on a public form is all this needs (see lib/rate-limit.ts).
const waitlistLimiter = createRateLimiter({ windowMs: 30_000, max: 1 });

// Public, unauthenticated endpoint — reject an oversized JSON body before
// parsing it. The content-length header check is the only thing that can avoid
// buffering; absent/chunked requests still get buffered by req.text() up to
// Vercel's platform body cap, then bounded here. A waitlist row is a few
// hundred bytes; 4 KB is roomy.
const MAX_BODY_BYTES = 4096;

// Per-field cap on each free-text value stored. The 4 KB body cap bounds the
// whole request, but a per-field cap stops one field from eating that whole
// budget and keeps the row tidy. 200 is well above any real name / school /
// city.
const MAX_FIELD_LEN = 200;

function capField(value: unknown): string {
  return typeof value === "string" ? value.trim().slice(0, MAX_FIELD_LEN) : "";
}

export async function POST(req: NextRequest) {
  if (!isJsonRequest(req.headers)) {
    return NextResponse.json(
      { ok: false, error: "invalid_request" },
      { status: 415 },
    );
  }

  const declaredLength = Number(req.headers.get("content-length") ?? 0);
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return NextResponse.json({ ok: false, error: "too_large" }, { status: 413 });
  }

  const raw = await req.text();
  // Measure bytes, not UTF-16 code units — a multibyte body (emoji / Devanagari)
  // is larger in bytes than in .length.
  if (Buffer.byteLength(raw, "utf8") > MAX_BODY_BYTES) {
    return NextResponse.json({ ok: false, error: "too_large" }, { status: 413 });
  }

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json(
      { ok: false, error: "invalid_request" },
      { status: 400 },
    );
  }
  // Valid JSON that is not an object (null, a number, a list) has no fields to
  // read; refuse it here rather than fail reading them (#353).
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json(
      { ok: false, error: "invalid_request" },
      { status: 400 },
    );
  }

  const { contact, name, role, school, city, source } = body as {
    contact?: unknown;
    name?: unknown;
    role?: unknown;
    school?: unknown;
    city?: unknown;
    source?: unknown;
  };

  // Same validator the client forms use — one email + Indian-phone regex source,
  // no duplicated patterns drifting out of sync.
  if (typeof contact !== "string" || classifyContact(contact) !== null) {
    return NextResponse.json(
      { ok: false, error: "invalid_contact" },
      { status: 400 },
    );
  }

  // The "I'm not a robot" check (#349, lib/robot-check.ts): a script must not
  // send Rahat's email to address after address. Before the limiter, so a
  // request without a pass never spends a slot.
  const ip = getClientIp(req);
  if (!(await passesRobotCheck(req, ip))) {
    return NextResponse.json(
      { ok: false, error: "robot_check" },
      { status: 403 },
    );
  }

  // Record the slot at admission so concurrent bursts from one IP are blocked
  // immediately (not after an async round-trip). If the save later fails, we
  // forget() this slot below so a genuine retry isn't locked out for 30s.
  if (!waitlistLimiter.check(ip).ok) {
    return NextResponse.json(
      { ok: false, error: "rate_limited" },
      { status: 429 },
    );
  }

  const trimmedContact = contact.trim();
  // Already validated above, so a non-email contact is necessarily a phone.
  const isEmail = EMAIL_REGEX.test(trimmedContact);
  const row = {
    // Canonicalize a phone to bare digits so the same number in different shapes
    // dedupes on the unique index; emails dedupe case-insensitively via the
    // index's lower(contact).
    contact: isEmail ? trimmedContact : canonicalizePhone(trimmedContact),
    contact_kind: isEmail ? "email" : "phone",
    name: capField(name),
    // Allowlist the role so only known dropdown values are stored.
    role: isWaitlistRole(role) ? role : "",
    school: capField(school),
    city: capField(city),
    source: capField(source) || "unknown",
  };

  let isNewSignup = false;
  try {
    const supabase = createAdminClient();
    // Service-role insert (bypasses RLS — the table has no public policies).
    const { error } = await supabase.from("waitlist").insert(row);

    // 23505 = unique_violation on the contact: this person is already on the
    // list. Treat as success (idempotent re-signup); any other error is a
    // genuine save failure.
    if (error && error.code !== "23505") {
      console.error("[waitlist] Failed to save signup:", error);
      // The submission wasn't saved through no fault of the user — release the
      // slot so they can retry without waiting out the window.
      waitlistLimiter.forget(ip);
      return NextResponse.json(
        { ok: false, error: "save_failed" },
        { status: 502 },
      );
    }
    isNewSignup = !error;
  } catch (err) {
    console.error("[waitlist] Unexpected error saving signup:", err);
    waitlistLimiter.forget(ip);
    return NextResponse.json(
      { ok: false, error: "save_failed" },
      { status: 502 },
    );
  }

  // Best-effort confirmation email on a genuinely-new signup, AFTER the save is
  // confirmed and in its own try/catch — so an email problem can never be
  // mistaken for a save failure or roll back the rate-limit slot. The lib is
  // contracted no-throw (this is belt-and-suspenders) and skips phone contacts.
  if (isNewSignup) {
    try {
      // The typed school name stays out of the email (#349): it would let a
      // stranger put their own sentence and link into an email from Rahat.
      await sendWaitlistConfirmation({
        to: row.contact,
        name: row.name,
      });
    } catch (err) {
      console.error("[waitlist] Confirmation email failed (signup still saved):", err);
    }
  }

  return NextResponse.json({ ok: true });
}
