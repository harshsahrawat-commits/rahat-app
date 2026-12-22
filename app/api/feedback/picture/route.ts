import { createHash, randomUUID } from "node:crypto";
import { FEEDBACK_PICTURE_BUCKET, FEEDBACK_PICTURE_DAYS, FEEDBACK_PICTURE_MAX_BYTES, FEEDBACK_PICTURE_TYPE, isJpeg } from "@/lib/feedback/picture";
import { FEEDBACK_PICTURE_WORDS } from "@/lib/feedback/words";
import { isUuid, json } from "@/lib/memory/parent-api";
import { createRateLimiter } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveApiSession } from "@/lib/supabase/api-session";

export const runtime = "nodejs";

/**
 * POST /api/feedback/picture?key=<the Send's key>: the picture of the screen
 * that goes with a piece of feedback (Harsh, 22 December 2026, option A;
 * docs/adapting-plan.md, section 5.8, row F1b), for staff and parents alike.
 * The body is the picture itself, a JPEG of at most 2 MB. Answers `{ ok }`.
 *
 * The words are sent first (app/actions/feedback.ts, or POST
 * /api/parent/feedback) and the picture after them, so a picture that fails
 * never loses the words. The piece is found by the key of the Send it came
 * from, read through the person's own sign-in, which shows them only their
 * own pieces. The bytes go into the private bucket with the secret key, under
 * a random name, because nobody signed in reaches that bucket; then
 * record_feedback_picture() checks for itself that the piece is this person's
 * and was sent within the hour, and writes it down. A copy it did not write
 * down is removed at once, and Rahat's clock removes any that this misses
 * (lib/feedback/picture-clock.ts).
 */

const words = FEEDBACK_PICTURE_WORDS.errors;

// A person sends a picture or two in a sitting; roomy for that and a retry or two.
const limiter = createRateLimiter({ windowMs: 60_000, max: 20 });

export async function POST(req: Request) {
  const session = await resolveApiSession(req);
  if (!session) return json({ ok: false, error: words.signIn }, 401);
  const me = session.user.id;
  const limit = limiter.check(me);
  if (!limit.ok) return json({ ok: false, error: words.tooMany }, 429, { "Retry-After": String(Math.max(1, Math.ceil(limit.retryAfterMs / 1000))) });

  const key = new URL(req.url).searchParams.get("key") ?? "";
  if (!isUuid(key) || req.headers.get("content-type") !== FEEDBACK_PICTURE_TYPE) return json({ ok: false, error: words.notPicture }, 400);
  if (Number(req.headers.get("content-length") ?? 0) > FEEDBACK_PICTURE_MAX_BYTES) return json({ ok: false, error: words.notPicture }, 413);
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.length > FEEDBACK_PICTURE_MAX_BYTES) return json({ ok: false, error: words.notPicture }, 413);
  if (!isJpeg(bytes)) return json({ ok: false, error: words.notPicture }, 400);

  const failed = (what: string, error: unknown) => {
    const e = (error ?? {}) as { code?: string; message?: string };
    console.error(`[feedback/picture] ${what} failed:`, e.code ?? "", e.message ?? "unknown error");
    limiter.forget(me);
    return json({ ok: false, error: FEEDBACK_PICTURE_WORDS.notSent }, 502);
  };

  const found = await session.supabase.from("feedback_to_rahat").select("id, school_id").eq("written_by", me).eq("sent_key", key).maybeSingle();
  if (found.error) return failed("reading the piece", found.error);
  if (!found.data) return json({ ok: false, error: FEEDBACK_PICTURE_WORDS.notSent }, 404);
  const piece = found.data;

  const admin = createAdminClient();
  const bucket = admin.storage.from(FEEDBACK_PICTURE_BUCKET);
  const path = `${piece.school_id}/${piece.id}/${randomUUID()}.jpg`;
  // A copy no row names is nobody's to open; the clock takes any that stays.
  const discard = async () => {
    const gone = await bucket.remove([path]).catch((error: unknown) => ({ error }));
    if (gone.error) console.error("[feedback/picture] removing an unrecorded copy failed");
  };

  const kept = await bucket.upload(path, bytes, { contentType: FEEDBACK_PICTURE_TYPE, upsert: false });
  if (kept.error) return failed("keeping the picture", kept.error);

  const recorded = await admin.rpc("record_feedback_picture", {
    p_feedback: piece.id,
    p_writer: me,
    p_path: path,
    p_sha256: createHash("sha256").update(bytes).digest("hex"),
    p_days: FEEDBACK_PICTURE_DAYS,
  });
  if (recorded.error) {
    // Only the database's own refusal says it kept no record. When its answer
    // was lost on the way, the record may be there and must find its bytes.
    if (recorded.error.hint?.startsWith("feedback_picture_")) await discard();
    if (recorded.error.hint === "feedback_picture_not_theirs") return json({ ok: false, error: FEEDBACK_PICTURE_WORDS.notSent }, 403);
    return failed("recording the picture", recorded.error);
  }
  // The piece already had its picture, from this same Send pressed twice: that one stays.
  if (recorded.data === false) await discard();
  return json({ ok: true });
}
