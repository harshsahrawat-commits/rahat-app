/**
 * POST /api/library/photo?school=… with the photo as `photo`: Photo on the
 * Library page (docs/library.md, part 11). The photo of a book is
 * read once for its title and author, which fill the two boxes of Give a
 * book. Nothing is saved here but a line in the ledger that a photo was read,
 * by which model and at what size, never the words read: the photo is
 * dropped, and the book is kept only by Give (app/actions/library.ts).
 *
 * The person is re-read from their sign-in (staffForAction), and only whoever
 * keeps the library may spend a reading.
 *
 * A route and not a server action: a page's server actions run one at a time
 * (Next.js), so a slow reading the person has closed would hold up the Give
 * they press next.
 */

import { NextResponse } from "next/server";
import { recordEvent } from "@/lib/events";
import { bookPicture, readBookPhoto, type BookPhotoRead, type BookPicture } from "@/lib/library/photo-reader";
import { PHOTO_WORDS } from "@/lib/library/photo-words";
import { keepsLibraryAt } from "@/lib/library/reads";
import { createRateLimiter } from "@/lib/rate-limit";
import { staffForAction } from "@/lib/school/staff-actor";

export const runtime = "nodejs";

const E = PHOTO_WORDS.errors;
/** The browser sends at most 1,920 pixels a side, so a photo is well under this. */
const PHOTO_MAX_BYTES = 2_500_000;
/** A whole Class at the counter in ten minutes, and no more: each reading is a paid model call. */
const readings = createRateLimiter({ windowMs: 10 * 60_000, max: 60 });

export async function POST(req: Request) {
  const slug = new URL(req.url).searchParams.get("school") ?? "";
  if (slug.length === 0 || slug.length > 100) return refused(E.notYours, 400);
  const me = await staffForAction(slug);
  if (!me.ok) {
    if (me.refusal === "sign_in") return refused(E.signIn, 401);
    return me.refusal === "not_staff" ? refused(E.notYours, 403) : refused(E.couldnt, 502);
  }
  const { actor } = me;
  try {
    if (!(await keepsLibraryAt(actor))) return refused(E.notYours, 403);
  } catch {
    return refused(E.couldnt, 502);
  }

  const photo = await photoOf(req);
  if (!photo || photo.size === 0 || photo.size > PHOTO_MAX_BYTES) return refused(E.notAPhoto, 400);
  let picture: BookPicture;
  try {
    picture = await bookPicture(Buffer.from(await photo.arrayBuffer()));
  } catch {
    return refused(E.notAPhoto, 400);
  }

  if (!readings.check(actor.staffId).ok) return refused(E.tooMany, 429);
  const read = await readBookPhoto(picture);
  if (!read.ok) {
    readings.forget(actor.staffId);
    return refused(read.reason === "no_key" ? E.unavailable : E.couldnt, 502);
  }
  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "library",
    entityId: actor.schoolId,
    action: "library.photo_read",
    payload: { found: read.book !== null, model: read.model, input_tokens: read.usage.inputTokens, output_tokens: read.usage.outputTokens },
  });
  return read.book ? json({ ok: true, ...read.book }) : refused(E.noBook, 422);
}

/** The photo that was sent, or null when the request holds none. */
async function photoOf(req: Request): Promise<File | null> {
  try {
    const photo = (await req.formData()).get("photo");
    return photo instanceof File ? photo : null;
  } catch {
    return null;
  }
}

const refused = (error: string, status: number) => json({ ok: false, error }, status);

/** What one person's photo said: never cached. */
function json(body: BookPhotoRead, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}
