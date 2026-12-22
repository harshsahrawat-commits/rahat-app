import { NextResponse } from "next/server";
import { heardNamesEnabled } from "@/lib/feature-flags";
import { createRateLimiter } from "@/lib/rate-limit";
import { staffActorAt } from "@/lib/school/staff-actor";
import type { MeantChild } from "@/lib/speech/ask-meant";
import { readAsked, whoWasMeant } from "@/lib/speech/meant-page";
import { resolveApiSession } from "@/lib/supabase/api-session";

export const runtime = "nodejs";

// The model is given eight seconds (MEANT_WAIT_MS); this leaves room for the page's reads.
export const maxDuration = 20;

/** Questions in a minute, per person: more than one for every other mark at a brisk pace, and an end to a screen stuck in a loop. */
const limiter = createRateLimiter({ windowMs: 60_000, max: 30 });

/** Her words and up to four names: a longer body is not a question. */
const MAX_BODY_BYTES = 8 * 1024;

function reply(body: { ok: true; children: MeantChild[][] } | { ok: false }, status: number, headers: Record<string, string> = {}) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store", ...headers } });
}

/**
 * POST /api/speech/meant: who a teacher meant by a name that no child on her
 * page matches (docs/voice.md, "A name Rahat could not place"). The browser
 * (lib/speech/ask-meant.ts) sends `school`, `page` (a test's marks, the note
 * beside a mark, or a remark about a child), `said` (her words around the
 * name) and `doubtful` (the words in doubt). The answer is `{ ok: true,
 * children }`: for each of those words, the one or two children to offer her,
 * or none. Nothing is saved or changed here, and a failure carries no words,
 * because the page then keeps what it already shows.
 *
 * An address and not a server action, because Next.js runs a page's actions
 * one after another: a model that takes three seconds would hold up the marks
 * she says next.
 *
 * Refused before the model is asked: a body that is too long (413), a
 * signed-out person (401), too many questions in a minute (429), a body that
 * is not a question (400), someone who is not staff of the school or may not
 * write on that page (403) and the switch being off (404). A read or the
 * model failing is a 502.
 */
export async function POST(req: Request) {
  if (!heardNamesEnabled()) return reply({ ok: false }, 404);
  const length = Number(req.headers.get("content-length") ?? NaN);
  if (!(length <= MAX_BODY_BYTES)) return reply({ ok: false }, 413);

  const session = await resolveApiSession(req);
  if (!session) return reply({ ok: false }, 401);
  const allowed = limiter.check(session.user.id);
  if (!allowed.ok) return reply({ ok: false }, 429, { "Retry-After": String(Math.ceil(allowed.retryAfterMs / 1000)) });

  const asked = readAsked(await req.json().catch(() => null));
  if (!asked) return reply({ ok: false }, 400);

  const staff = await staffActorAt(session.supabase, session.user.id, { id: asked.school });
  if (!staff.ok) return reply({ ok: false }, staff.refusal === "try_again" ? 502 : 403);
  try {
    const children = await whoWasMeant(staff.actor, asked);
    return children ? reply({ ok: true, children }, 200) : reply({ ok: false }, 403);
  } catch (e) {
    // By the kind of failure alone: the words and the names stay out of the log.
    console.error(`A misheard name could not be worked out: ${e instanceof Error ? e.name : "error"}`);
    return reply({ ok: false }, 502);
  }
}
