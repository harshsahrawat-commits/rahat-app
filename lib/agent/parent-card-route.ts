/**
 * What the parent side's two card routes share (app/api/parent/rahat/card
 * and app/api/parent/rahat/undo), as ./card-route.ts does for staff: who is
 * tapping, from the parent's own session (a cookie on the web, a token in
 * the apps; lib/supabase/api-session.ts, which asks the auth server who
 * they are), at a school where they have a confirmed child
 * (memory_side_open, the rule their chats and cards are read by), and the
 * deps for ./card-decide.ts on the parent side.
 *
 * Only the parent's own cards and changes on the parent side are found
 * there, and the runtime handed on knows a parent's own cards alone, their
 * diary and a message to the school or a reply on a conversation
 * (./changes/parent-diary-run.ts), so a tap here can never carry out a
 * staff change.
 */

import type { NextResponse } from "next/server";
import { createRateLimiter } from "@/lib/rate-limit";
import { isUuid } from "@/lib/school/sessions";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { barJson } from "./bar-route";
import { BAR_WORDS } from "./bar-words";
import type { CardDeps } from "./card-decide";
import { supabaseCardStore } from "./card-records";
import { parentChangeRuntime } from "./changes/parent-diary-run";

// As the staff side's: roomy for a person's taps, a stop on a script.
const limiter = createRateLimiter({ windowMs: 60_000, max: 30 });

/** The parent's deps at the school the body names, or the answer that says why not. */
export async function parentTapper(
  req: Request,
  body: Record<string, unknown>,
  idKey: string,
): Promise<{ ok: true; deps: CardDeps; id: string } | { ok: false; response: NextResponse }> {
  const schoolId = body.schoolId;
  const id = body[idKey];
  if (!isUuid(schoolId) || !isUuid(id)) return { ok: false, response: barJson({ ok: false, error: BAR_WORDS.unreachable }, 400) };
  const session = await resolveApiSession(req);
  if (!session) return { ok: false, response: barJson({ ok: false, error: BAR_WORDS.signIn }, 401) };
  const open = await session.supabase.rpc("memory_side_open", { s: schoolId, p_side: "parent" });
  if (open.error) return { ok: false, response: barJson({ ok: false, error: BAR_WORDS.unreachable }, 502) };
  if (open.data !== true) return { ok: false, response: barJson({ ok: false, error: BAR_WORDS.notYourSchool }, 403) };
  const limit = limiter.check(session.user.id);
  if (!limit.ok) {
    return {
      ok: false,
      response: barJson({ ok: false, error: BAR_WORDS.tooMany }, 429, { "Retry-After": String(Math.max(1, Math.ceil(limit.retryAfterMs / 1000))) }),
    };
  }
  return {
    ok: true,
    id,
    deps: {
      db: session.supabase,
      schoolId,
      // A parent's pages have no school in their address; the parent's change reads none.
      slug: "",
      side: "parent",
      store: supabaseCardStore(),
      runtime: parentChangeRuntime(schoolId),
    },
  };
}
