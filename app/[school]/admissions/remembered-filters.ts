/**
 * The applications list's filters, remembered (habits' remembered choices,
 * lib/habits/choices.ts; docs/habits-plan.md, "Remembered choices"). The
 * filters live in the address (?session=, ?class=, ?status=). Opening the list
 * with none of them, from the side menu or a link, shows the person's last
 * filters; "?all=1" is the address of the whole list, so that clearing the
 * filters, which is also the one-step reset, is never taken for "no choice yet".
 *
 * Pure, so the page and its tests share it.
 */

import { STATUSES, type Filters, type Status } from "@/lib/admissions/applications";
import type { Json } from "@/lib/supabase/database.types";

/** The address of the list with these filters; the whole list is ?all=1. */
export function applicationsHref(school: string, f: Filters): string {
  const q = new URLSearchParams();
  if (f.session) q.set("session", f.session);
  if (f.klass) q.set("class", f.klass);
  if (f.status) q.set("status", f.status);
  const s = q.toString();
  return `/${school}/admissions?${s || "all=1"}`;
}

/** Whether the address says what to show: a filter, or the whole list. */
export function addressChooses(params: Record<string, string | string[] | undefined>): boolean {
  return ["session", "class", "status"].some((k) => typeof params[k] === "string" && params[k] !== "") || params.all === "1";
}

export function hasFilter(f: Filters): boolean {
  return Boolean(f.session || f.klass || f.status);
}

/** What is kept for these filters: only the ones set, or null for none. */
export function filtersValue(f: Filters): Json | null {
  if (!hasFilter(f)) return null;
  return {
    ...(f.session ? { session: f.session } : {}),
    ...(f.klass ? { class: f.klass } : {}),
    ...(f.status ? { status: f.status } : {}),
  };
}

/**
 * The remembered filters still worth applying: each kept only if the list
 * still offers it (a session or Class removed since is dropped), or null when
 * nothing of it is left.
 */
export function rememberedFilters(
  value: Json | null,
  sessionIds: readonly string[],
  classIds: readonly string[],
): Filters | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const v = value as Record<string, Json | undefined>;
  const pick = (x: Json | undefined, ids: readonly string[]) => (typeof x === "string" && ids.includes(x) ? x : null);
  const status =
    typeof v.status === "string" && (STATUSES as readonly string[]).includes(v.status) ? (v.status as Status) : null;
  const f: Filters = { session: pick(v.session, sessionIds), klass: pick(v.class, classIds), status };
  return hasFilter(f) ? f : null;
}
