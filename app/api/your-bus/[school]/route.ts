import { NextResponse } from "next/server";
import { createRateLimiter } from "@/lib/rate-limit";
import { isUuid } from "@/lib/school/sessions";
import { resolveApiSession, type ApiSession } from "@/lib/supabase/api-session";
import { readBusDay } from "@/lib/transport/bus-day-read";
import { ACCOUNT_HEADER, readTaps, type TapAnswer } from "@/lib/transport/bus-taps";

export const runtime = "nodejs";

// A bus with a good signal sends each tap as it is made: 48 children at a
// school gate in a few minutes, and never near four a second.
const limiter = createRateLimiter({ windowMs: 60_000, max: 240 });

/**
 * GET /api/your-bus/<school's id> — today on the signed-in driver's or
 * marshal's own bus (docs/transport.md, "The marshal's page").
 * POST the same address with {taps} — saves the marshal's taps in the order
 * they were made, answers for each whether the phone can forget it, and reads
 * the day again.
 *
 * An address of its own and not a server action, because the taps wait on the
 * phone until there is a signal: a server action's name changes with each
 * version of Rahat, and the taps of a page opened before it would never be
 * taken.
 *
 * Who may tap and read is the database's answer (record_bus_taps() and the
 * reads of lib/transport/bus-day-read.ts): anyone else gets an empty day, and
 * each of their taps is refused.
 */
type At = { params: Promise<{ school: string }> };

export async function GET(req: Request, at: At) {
  return answer(req, at, async ({ supabase }, school) => json({ day: await readBusDay(supabase, school) }));
}

export async function POST(req: Request, at: At) {
  return answer(req, at, async ({ supabase }, school) => {
    const taps = readTaps(await req.json().catch(() => null));
    if (!taps) return json({ error: "That is not a list of taps." }, 400);
    const saved = await supabase.rpc("record_bus_taps", { p_school: school, p_taps: taps });
    if (saved.error) throw saved.error;
    const answers = (saved.data ?? []).filter((a): a is TapAnswer => a.tap !== null);
    // The taps are saved: a day that cannot be read now must not make the phone send them again.
    const day = await readBusDay(supabase, school).catch((error: unknown) => {
      console.error("[your-bus] the taps are saved, reading the day failed:", error);
      return null;
    });
    return json({ answers, day });
  });
}

async function answer(req: Request, { params }: At, run: (session: ApiSession, school: string) => Promise<NextResponse>): Promise<NextResponse> {
  const session = await resolveApiSession(req);
  // Another marshal signed in on the same phone since this page was opened: neither her name for these taps, nor her bus on this page.
  if (!session || req.headers.get(ACCOUNT_HEADER) !== session.user.id) return json({ error: "Sign in again." }, 401);
  const { school } = await params;
  if (!isUuid(school)) return json({ error: "No school has that address." }, 404);
  const limit = limiter.check(session.user.id);
  if (!limit.ok) return json({ error: "Too many at once. Wait a moment." }, 429, { "Retry-After": String(Math.max(1, Math.ceil(limit.retryAfterMs / 1000))) });
  try {
    return await run(session, school);
  } catch (error) {
    limiter.forget(session.user.id);
    console.error("[your-bus] failed:", error);
    return json({ error: "Couldn't reach Rahat just now." }, 502);
  }
}

function json(body: object, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store", ...headers } });
}
