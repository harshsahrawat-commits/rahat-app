/**
 * What the two parent memory routes share (app/api/parent/memory): the
 * session and its rate limit, reading a JSON body, the checks that come
 * before the database, and the answer in words with the right status.
 */

import { NextResponse } from "next/server";
import { resolveApiSession, type ApiSession } from "@/lib/supabase/api-session";
import { createRateLimiter } from "@/lib/rate-limit";
import { isUuid } from "@/lib/school/sessions";
import { MEMORY_MAX, type MemoryRefusal } from "./operations";
import { MEMORY_WORDS } from "./words";

// A parent writes or changes a handful of notes in a sitting and reads their
// list a few times; roomy for that and a retry or two.
const limiter = createRateLimiter({ windowMs: 60_000, max: 60 });

/** The signed-in parent within the rate limit, or the response that says why not. */
export async function parentSession(req: Request): Promise<{ ok: true; session: ApiSession } | { ok: false; response: NextResponse }> {
  const session = await resolveApiSession(req);
  if (!session) return { ok: false, response: json({ ok: false, error: "Sign in again." }, 401) };
  const limit = limiter.check(session.user.id);
  if (!limit.ok) {
    const retryAfterSec = Math.max(1, Math.ceil(limit.retryAfterMs / 1000));
    return {
      ok: false,
      response: json({ ok: false, error: "Too many at once. Wait a moment." }, 429, { "Retry-After": String(retryAfterSec) }),
    };
  }
  return { ok: true, session };
}

/** A refusal from the database in words; a failure to reach it is a 502 that does not count against the limit. */
export function refusalResponse(session: ApiSession, refusal: MemoryRefusal): NextResponse {
  if (refusal === "try_again") {
    limiter.forget(session.user.id);
    return json({ ok: false, error: MEMORY_WORDS.refusals.try_again }, 502);
  }
  const status = refusal === "not_member" || refusal === "not_yours" || refusal === "out_of_reach" ? 403 : 400;
  return json({ ok: false, error: MEMORY_WORDS.refusals[refusal] }, status);
}

/** A body that isn't JSON is a client that sent nothing usable. */
export async function readBody(req: Request): Promise<Record<string, unknown>> {
  try {
    const body = await req.json();
    return typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export const text = (body: Record<string, unknown>, key: string) => (typeof body[key] === "string" ? (body[key] as string) : "");

/** A uuid field, null when left out or empty, undefined when it is something else. */
export function optionalId(body: Record<string, unknown>, key: string): string | null | undefined {
  const value = body[key];
  if (value === undefined || value === null || value === "") return null;
  return isUuid(value) ? value : undefined;
}

/** A day as YYYY-MM-DD, null when left out or empty, undefined when it is something else. */
export function optionalDay(body: Record<string, unknown>, key: string): string | null | undefined {
  const value = body[key];
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value ? value : undefined;
}

/** The words as typed, trimmed, or the response that says what is wrong. */
export function checkedBody(body: Record<string, unknown>): { ok: true; value: string } | { ok: false; response: NextResponse } {
  const value = text(body, "body").trim();
  if (value === "") return { ok: false, response: json({ ok: false, error: MEMORY_WORDS.empty }, 400) };
  if (value.length > MEMORY_MAX) return { ok: false, response: json({ ok: false, error: MEMORY_WORDS.tooLong }, 400) };
  return { ok: true, value };
}

export { isUuid };

/** Every parent response is private and uncacheable. */
export function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", ...headers },
  });
}
