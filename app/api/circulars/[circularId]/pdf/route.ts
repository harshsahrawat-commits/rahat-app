import { NextResponse } from "next/server";
import { BOARD_BUCKET } from "@/lib/board-circulars/watch";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createRateLimiter } from "@/lib/rate-limit";
import { isUuid } from "@/lib/school/sessions";

export const runtime = "nodejs";

// One person's openings, kept to a steady pace, as the Workspace's downloads are.
const limiter = createRateLimiter({ windowMs: 60_000, max: 30 });

const WORDS = {
  signIn: "Your sign-in has ended. Sign in again, then open the circular.",
  gone: "Rahat has no copy of this circular for you.",
  tooMany: "Too many circulars opened at once. Wait a minute and try again.",
  failed: "Couldn't open the circular. Try again in a moment.",
} as const;

/**
 * GET /api/circulars/<id>/pdf: Rahat's own copy of a board circular, shown
 * inside the browser (docs/board-circulars.md, "Where they are kept"). CBSE's
 * Website Policy lets Rahat reproduce a circular with credit but asks
 * permission before linking to it, so Rahat shows its copy, not CBSE's link.
 *
 * The circular is read through the caller's own client, so the database
 * decides who may have it: whoever receives the board's circulars at a
 * school on that board (boards_i_follow()). Only then is the file fetched
 * from the private bucket with the secret key.
 */
export async function GET(req: Request, { params }: { params: Promise<{ circularId: string }> }) {
  const session = await resolveApiSession(req);
  if (!session) return problem(WORDS.signIn, 401);

  const { circularId } = await params;
  if (!isUuid(circularId)) return problem(WORDS.gone, 400);

  const limit = limiter.check(session.user.id);
  if (!limit.ok) return problem(WORDS.tooMany, 429, { "Retry-After": String(Math.max(1, Math.ceil(limit.retryAfterMs / 1000))) });

  const row = await session.supabase.from("board_circulars").select("file_path").eq("id", circularId.toLowerCase()).maybeSingle();
  if (row.error) {
    limiter.forget(session.user.id);
    console.error("[circulars/pdf] read failed:", row.error.code, row.error.message);
    return problem(WORDS.failed, 502);
  }
  if (!row.data?.file_path) return problem(WORDS.gone, 404);

  const got = await createAdminClient().storage.from(BOARD_BUCKET).download(row.data.file_path);
  if (got.error || !got.data) {
    console.error("[circulars/pdf] fetching the file failed:", got.error?.message ?? "no data");
    return problem(WORDS.failed, 502);
  }
  return new Response(await got.data.arrayBuffer(), {
    status: 200,
    headers: { "Content-Type": "application/pdf", "Content-Disposition": "inline", "Cache-Control": "private, no-store" },
  });
}

/** A refusal shown as it is; about one person's reading, so never cached. */
function problem(error: string, status: number, headers: Record<string, string> = {}) {
  return NextResponse.json({ ok: false, error }, { status, headers: { "Cache-Control": "private, no-store", ...headers } });
}
