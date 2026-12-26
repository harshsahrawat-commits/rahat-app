import { nameStillCounts } from "@/lib/attendance/naming";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";

/**
 * Whether accepting a request to take a Section's attendance on `day` would
 * open its register to this person: a teacher who works at the school that
 * day, joining and last days included (#1616), as registers_open_on()
 * decides. Their joining day may have moved since the request reached them.
 */
export async function registerWouldOpen(actor: Pick<StaffActor, "supabase" | "staffId" | "role">, day: string): Promise<boolean> {
  const me = readData(await actor.supabase.from("staff").select("joined_on, left_on").eq("id", actor.staffId).maybeSingle());
  return me !== null && nameStillCounts({ role: actor.role, joinedOn: me.joined_on, leftOn: me.left_on }, day);
}
