/**
 * Which notices the signed-in person cleared from their own list, among the
 * ones asked about. A notice with no deadline has nothing to press on it: it
 * leaves "Waiting for you" when that person clears it (Harsh, 22 December
 * 2026), and then it no longer counts as waiting on their Notices page or in
 * what Rahat tells them either. cleared_items shows each person only their own
 * rows (migration 20261027120000), so one parent's clear never reaches the
 * other parent.
 *
 * It says what the person put away, never when they looked: opening a notice
 * stores nothing (audit F-076).
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { readData } from "@/lib/supabase/read-guard";
import { leavesByClear, noticeKey, type ParentNoticeRow } from "./parent-items";

/** Keys per read, so a long list never makes an address too long to send. */
const KEYS_PER_READ = 50;

/** Which of these notices' keys (`notice:<id>`) the person cleared. */
export async function readClearedKeys(db: SupabaseClient<Database>, keys: readonly string[]): Promise<Set<string>> {
  const cleared = new Set<string>();
  for (let i = 0; i < keys.length; i += KEYS_PER_READ) {
    const found = readData(await db.from("cleared_items").select("item_key").in("item_key", keys.slice(i, i + KEYS_PER_READ))) ?? [];
    for (const r of found) cleared.add(r.item_key);
  }
  return cleared;
}

/** The keys of a parent's rows of notices that they cleared; only those Clear is on are asked about. */
export async function readClearedNotices(db: SupabaseClient<Database>, rows: readonly ParentNoticeRow[]): Promise<Set<string>> {
  const clearable = rows.filter((r) => r.level !== "information" && leavesByClear({ dueOn: r.due_on, asksReply: r.asks_reply }));
  return readClearedKeys(db, [...new Set(clearable.map((r) => noticeKey(r.notice_id)))]);
}
