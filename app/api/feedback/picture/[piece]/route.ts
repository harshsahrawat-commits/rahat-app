import { FEEDBACK_PICTURE_BUCKET, FEEDBACK_PICTURE_TYPE } from "@/lib/feedback/picture";
import { FEEDBACK_PICTURE_WORDS } from "@/lib/feedback/words";
import { isUuid } from "@/lib/memory/parent-api";
import { createRateLimiter } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveApiSession } from "@/lib/supabase/api-session";

export const runtime = "nodejs";

/**
 * GET /api/feedback/picture/<piece>: the picture of the screen that went with
 * a piece of feedback (docs/adapting-plan.md, section 5.8, row F1b), for the
 * person who sent it and for the Rahat team, until its last day. The links to
 * it are under "What you have sent" and on the Rahat team's pages, and open
 * in a new tab.
 *
 * feedback_pictures_to_open() is asked through the reader's own sign-in, so
 * the database decides who may have it, each time it is opened (migration
 * 20261225050000). Only then are the bytes read, with the secret key, and
 * they are sent from here: a picture can show children's names, so no link to
 * the storage is ever made that somebody else could be handed. Everyone else,
 * the school's admin and principal included, is told there is no picture,
 * whether or not there is one.
 */

const words = FEEDBACK_PICTURE_WORDS.errors;

// The team opens a fortnight's pictures one after another.
const limiter = createRateLimiter({ windowMs: 60_000, max: 60 });

export async function GET(req: Request, { params }: { params: Promise<{ piece: string }> }) {
  const session = await resolveApiSession(req);
  if (!session) return problem(words.signIn, 401);
  const { piece } = await params;
  if (!isUuid(piece)) return problem(words.notThere, 404);
  const limit = limiter.check(session.user.id);
  if (!limit.ok) return problem(words.tooMany, 429, { "Retry-After": String(Math.max(1, Math.ceil(limit.retryAfterMs / 1000))) });

  const failed = (what: string, error: unknown) => {
    const e = (error ?? {}) as { code?: string; message?: string };
    console.error(`[feedback/picture] ${what} failed:`, e.code ?? "", e.message ?? "unknown error");
    limiter.forget(session.user.id);
    return problem(words.failed, 502);
  };

  const mine = await session.supabase.rpc("feedback_pictures_to_open", { p_pieces: [piece.toLowerCase()] });
  if (mine.error) return failed("asking who may open it", mine.error);
  const picture = mine.data?.[0];
  if (!picture) return problem(words.notThere, 404);

  const read = await createAdminClient().storage.from(FEEDBACK_PICTURE_BUCKET).download(picture.storage_path);
  if (read.error || !read.data) {
    // Erased between the two questions, just past midnight on its last day.
    const e = (read.error ?? {}) as { status?: unknown; statusCode?: unknown };
    if (e.status === 404 || String(e.statusCode ?? "") === "404") return problem(words.notThere, 404);
    return failed("reading the picture", read.error);
  }
  return new Response(await read.data.arrayBuffer(), {
    headers: {
      "Content-Type": FEEDBACK_PICTURE_TYPE,
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}

/** A refusal in plain words: the link opens in a new tab, so this is what the person reads there. */
function problem(error: string, status: number, headers: Record<string, string> = {}) {
  return new Response(error, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store", ...headers } });
}
