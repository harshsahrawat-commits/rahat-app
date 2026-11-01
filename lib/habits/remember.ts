/**
 * The browser's half of remembered choices (./choices.ts): send the person's
 * choice on a control to POST /api/habits/choice, or null to reset it. Best
 * effort and never waited on, like the recorder: a choice that fails to save
 * only means the control opens as it did before.
 */

import type { Json } from "@/lib/supabase/database.types";

export function sendChoice(schoolId: string, control: string, value: Json | null): void {
  void fetch("/api/habits/choice", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    keepalive: true,
    body: JSON.stringify({ schoolId, control, value }),
  }).catch(() => {});
}

/**
 * A value's text with object keys in one order, so the same choice compares
 * equal however it was built: the database's jsonb keeps keys in its own
 * order, not the page's.
 */
export function sameChoiceText(value: Json | null | undefined): string {
  return JSON.stringify(value ?? null, (_key, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v,
  );
}
