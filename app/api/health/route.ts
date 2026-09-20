import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * One address an outside uptime monitor can watch: 200 when Rahat is up AND can
 * reach Supabase, 503 otherwise. Watching /sign-in alone would miss a Supabase
 * outage, because that page renders without touching Supabase.
 *
 * Two checks, because sign-in needs both halves:
 *  - database: a HEAD read of `waitlist` through PostgREST, so the request
 *    travels gateway → PostgREST → Postgres. It uses the service-role client
 *    because `anon` holds no privilege on any table (grants are explicit), and
 *    probing with `anon` would "work" only by logging a 42501 every few minutes:
 *    the very line we read the production logs for. `waitlist` is the one table
 *    service_role is already granted. The query is a constant; nothing from the
 *    request reaches it.
 *  - auth: GoTrue's own health address, through the same gateway.
 *
 * The body says which half failed and nothing else; the reason is logged, never
 * returned. A healthy answer may be cached at the edge for 30 seconds so that a
 * burst of requests cannot turn this into a way to load the database. A failing
 * answer is never cached.
 */

const TIMEOUT_MS = 4000;

type Check = "ok" | "down" | "unconfigured";

async function checkDatabase(): Promise<Check> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SECRET_KEY) {
    return "unconfigured";
  }
  try {
    const { error } = await createAdminClient()
      .from("waitlist")
      .select("id", { head: true })
      .limit(1)
      .abortSignal(AbortSignal.timeout(TIMEOUT_MS));
    if (error) {
      console.error("[health] database check failed:", error.code, error.message);
      return "down";
    }
    return "ok";
  } catch (e) {
    console.error("[health] database check threw:", e);
    return "down";
  }
}

async function checkAuth(): Promise<Check> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return "unconfigured";
  try {
    const res = await fetch(`${url}/auth/v1/health`, {
      headers: { apikey: key },
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      console.error("[health] auth check failed: HTTP", res.status);
      return "down";
    }
    return "ok";
  } catch (e) {
    console.error("[health] auth check threw:", e);
    return "down";
  }
}

export async function GET() {
  const [database, auth] = await Promise.all([checkDatabase(), checkAuth()]);
  const ok = database === "ok" && auth === "ok";

  return NextResponse.json(
    { ok, checks: { database, auth } },
    {
      status: ok ? 200 : 503,
      headers: {
        "Cache-Control": ok ? "public, s-maxage=30" : "no-store",
        "X-Robots-Tag": "noindex",
      },
    },
  );
}
