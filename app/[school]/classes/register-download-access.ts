/**
 * What a person keeps and reads of the school's attendance registers, as the
 * database answers it, for the month register download (audit F-169; Harsh,
 * 5 December 2026). The download route and the two attendance pages ask the
 * same question here and then the same pure rule
 * (mayDownloadRegister, lib/attendance/register-download.ts), so a page never
 * offers a download the route would refuse. A failed read throws, so neither
 * shows nor refuses on a guess.
 */

import type { StaffActor } from "@/lib/school/staff-actor";
import { registersIKeep } from "@/lib/attendance/takers";
import type { RegisterAccess } from "@/lib/attendance/register-download";
import { registersRead } from "./attendance-rules-read";
import { readsSectionAttendance } from "./read";

export async function readRegisterAccess(actor: Pick<StaffActor, "supabase" | "schoolId" | "role">): Promise<RegisterAccess> {
  const readsPage = readsSectionAttendance(actor.role);
  // Only someone whose kind of account opens the read-only page has a reach to read; the rest download what they keep.
  const [keeps, reads] = await Promise.all([registersIKeep(actor.supabase), readsPage ? registersRead(actor) : Promise.resolve(null)]);
  return { readsPage, reads, keeps };
}
