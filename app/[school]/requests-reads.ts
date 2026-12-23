/**
 * The signed-in member of staff's conversations at the school in the
 * address (capability 3; lib/requests/read.ts), as items for "Waiting for
 * you" and the bell (./waiting.ts) and for "For your information"
 * (./information.ts), which share this one read per request. Row-level
 * security answers which conversations: the person's own as asker or
 * recipient, and those of the departments they are in today (every
 * department's, for the admin). A department's request nobody is handling
 * waits only for the department's own people, and how a department's
 * request ended is told only to them and whoever was handling it (#950), so
 * their places are read too, when there is a department's request.
 *
 * A failed read throws, as every page read does: a list that silently came
 * back empty would tell a teacher nobody wrote to them.
 */

import { cache } from "react";
import { todayInIndia } from "@/lib/attendance/register";
import { isAdminRole } from "@/lib/roles";
import { requestNews, staffRequestHref, type RequestInfoItem, type RequestWaitingItem } from "@/lib/requests/news";
import { isDepartmentRequest, onStaffLists } from "@/lib/requests/messages";
import { readMyDepartments, readRequests, staffMe } from "@/lib/requests/read";
import { staffForPage } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import { lateWorkOnStaffSide, type LateWorkRow } from "@/lib/requests/late";

export type StaffRequestNews = { waiting: RequestWaitingItem[]; information: RequestInfoItem[] };

/**
 * The person's conversations at the school, read once for their lists and their late work: each read on its side,
 * so a question their own family wrote from the parent side is theirs, never one to answer (staffMe, #934).
 */
const staffConversations = cache(async (slug: string) => {
  const actor = await staffForPage(slug);
  if (!actor) return null;
  return { actor, requests: await readRequests(actor.supabase, [actor.schoolId], await staffMe(actor.supabase, actor.staffId)) };
});

/** The person's conversations as items in their two lists, or null when they are not the school's staff. */
export const staffRequestNews = cache(async (slug: string): Promise<StaffRequestNews | null> => {
  const read = await staffConversations(slug);
  if (!read) return null;
  const { actor } = read;
  // A question their own family wrote from the parent side waits for them there, never here as well (#934).
  const requests = read.requests.filter((r) => onStaffLists(r, actor.staffId));
  const today = todayInIndia();
  const departments = requests.some(isDepartmentRequest)
    ? await readMyDepartments(actor.supabase, actor.schoolId, actor.staffId, today)
    : new Map<string, string>();
  return requestNews(requests, { today, staffId: actor.staffId, userId: actor.userId, departments, admin: isAdminRole(actor.role), href: staffRequestHref(slug) });
});

/**
 * The person's late work at the school in the address (late_work_i_see(),
 * migration 20261128100000; lib/requests/late.ts): what they hold that Rahat
 * found late, and what moved up the line to them, without their own family's
 * questions (#934). Never a conversation's words. Null when they are not the
 * school's staff.
 */
export const staffLateWork = cache(async (slug: string): Promise<LateWorkRow[] | null> => {
  const read = await staffConversations(slug);
  if (!read) return null;
  const { actor } = read;
  const rows: LateWorkRow[] = readData(await actor.supabase.rpc("late_work_i_see", { s: actor.schoolId })) ?? [];
  return lateWorkOnStaffSide(rows, read.requests, actor.staffId);
});
