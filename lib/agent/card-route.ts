/**
 * What the two card routes share (app/api/rahat/card and
 * app/api/rahat/undo): reading the tap from the request, re-reading who is
 * tapping (AGENTS.md, "Server actions re-fetch the user") in the school of
 * the address, and the person's deps for ./card-decide.ts.
 */

import { isUuid } from "@/lib/school/sessions";
import { staffForAction } from "@/lib/school/staff-actor";
import { barJson } from "./bar-route";
import { BAR_WORDS } from "./bar-words";
import type { CardDeps } from "./card-decide";
import { supabaseCardStore } from "./card-records";
import { changeRuntime } from "./changes/carry-out";
import { createRateLimiter } from "@/lib/rate-limit";
import type { NextResponse } from "next/server";

// A person taps a card every few seconds at most; roomy for that, and a stop
// on a script tapping in a loop.
const limiter = createRateLimiter({ windowMs: 60_000, max: 30 });

/** The request's body as an object, or an empty one. */
export async function tapBody(req: Request): Promise<Record<string, unknown>> {
  try {
    const parsed: unknown = await req.json();
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** The person's deps at the school the body names, or the answer that says why not. */
export async function tapper(body: Record<string, unknown>, idKey: string): Promise<{ ok: true; deps: CardDeps; id: string } | { ok: false; response: NextResponse }> {
  const school = typeof body.school === "string" ? body.school : "";
  const id = body[idKey];
  if (school.length === 0 || school.length > 100 || !isUuid(id)) return { ok: false, response: barJson({ ok: false, error: BAR_WORDS.unreachable }, 400) };
  const found = await staffForAction(school);
  if (!found.ok) {
    if (found.refusal === "sign_in") return { ok: false, response: barJson({ ok: false, error: BAR_WORDS.signIn }, 401) };
    if (found.refusal === "not_staff") return { ok: false, response: barJson({ ok: false, error: BAR_WORDS.notYours }, 403) };
    return { ok: false, response: barJson({ ok: false, error: BAR_WORDS.unreachable }, 502) };
  }
  const { actor } = found;
  const {
    data: { user },
  } = await actor.supabase.auth.getUser();
  if (!user) return { ok: false, response: barJson({ ok: false, error: BAR_WORDS.signIn }, 401) };
  const limit = limiter.check(user.id);
  if (!limit.ok) {
    return {
      ok: false,
      response: barJson({ ok: false, error: BAR_WORDS.tooMany }, 429, { "Retry-After": String(Math.max(1, Math.ceil(limit.retryAfterMs / 1000))) }),
    };
  }
  return { ok: true, id, deps: { db: actor.supabase, schoolId: actor.schoolId, slug: actor.slug, store: supabaseCardStore(), runtime: changeRuntime } };
}
