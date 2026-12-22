/**
 * The notices in a member of staff's "Waiting for you" and bell
 * (lib/notices/staff-items.ts), less those with no deadline that they cleared:
 * their own rows of cleared_items, so a colleague the same notice reached
 * still has it. Opening a notice stores nothing.
 */

import { noticeWaitingItems } from "@/lib/notices/staff-items";
import type { StaffActor } from "@/lib/school/staff-actor";
import type { WaitingItem } from "@/lib/waiting/items";
import { readKeptAmong } from "../recheck-reads";
import { staffNotices } from "./received";

export async function readNoticeItems(actor: Pick<StaffActor, "supabase" | "schoolId">, slug: string): Promise<WaitingItem[]> {
  const items = noticeWaitingItems(slug, (await staffNotices(slug)) ?? []);
  const cleared = await readKeptAmong(actor, items.filter((i) => i.clears).map((i) => i.key));
  return items.filter((i) => !cleared.has(i.key));
}
