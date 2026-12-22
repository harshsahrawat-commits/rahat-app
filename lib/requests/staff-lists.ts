import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { onStaffLists } from "./messages";
import { readRequests, staffMe, type RequestSummary } from "./read";

/**
 * A member of staff's conversations for their staff lists: Messages and a
 * leaver's questions to the office (Your time). A question their own family
 * wrote from the parent side lives there, not here (#934), unless it is an
 * absence note that reached them by name as the child's Class teacher. One
 * read, so the two pages cannot drift apart.
 */
export async function readStaffLists(db: SupabaseClient<Database>, schoolId: string, staffId: string): Promise<RequestSummary[]> {
  const requests = await readRequests(db, [schoolId], await staffMe(db, staffId));
  return requests.filter((r) => onStaffLists(r, staffId));
}
