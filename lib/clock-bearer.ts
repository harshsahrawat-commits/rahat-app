/**
 * The bearer check of Rahat's clock addresses: POST /api/clock (each hour)
 * and POST /api/clock/tasks ("while I'm gone", every five minutes when a
 * task is due). The database's pg_cron jobs call both with Vault's
 * rahat_clock_secret, the same value as RAHAT_CLOCK_SECRET here
 * (docs/operations.md, "Rahat's clock").
 *
 * The token is the whole of their security: the addresses are public by
 * nature. Without a secret of at least 32 characters an address answers 503
 * and does nothing; a wrong token answers 401. Answers carry counts only and
 * are never cached.
 */

import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

const MIN_SECRET_LENGTH = 32;

/** Compared as hashes, so neither the time taken nor a length gives the secret away. */
function sameSecret(offered: string, secret: string): boolean {
  const a = createHash("sha256").update(offered).digest();
  const b = createHash("sha256").update(secret).digest();
  return timingSafeEqual(a, b);
}

export function clockAnswer(body: Record<string, unknown>, status: number) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
}

/** The answer that refuses the call, or null when it carries the clock's secret. `who` names the address in the log. */
export function clockRefusal(request: Request, who: string): NextResponse | null {
  const secret = process.env.RAHAT_CLOCK_SECRET?.trim() ?? "";
  if (secret.length < MIN_SECRET_LENGTH) {
    console.error(`[${who}] RAHAT_CLOCK_SECRET is not set, or is shorter than 32 characters; nothing ran`);
    return clockAnswer({ ok: false, error: "unconfigured" }, 503);
  }
  const header = request.headers.get("authorization") ?? "";
  const offered = header.startsWith("Bearer ") ? header.slice("Bearer ".length).trim() : "";
  if (!offered || !sameSecret(offered, secret)) return clockAnswer({ ok: false, error: "unauthorized" }, 401);
  return null;
}
