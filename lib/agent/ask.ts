/**
 * The socket wired to the real records, briefing and vendors, for a question
 * asked inside a member of staff's visit. The Rahat bar's route (pull
 * request 5) calls staffAsker and then ask(input, deps).
 *
 * Who is asking comes from the person's sign-in, re-read here (AGENTS.md,
 * "Server actions re-fetch the user"), and the school from the address; the
 * briefing is read under that same sign-in, so Rahat is told only what the
 * person may see. The records are written with the service role, which
 * only Rahat's server holds.
 */

import { staffForAction, type StaffRefusal } from "@/lib/school/staff-actor";
import { adapterFor } from "./adapters";
import { staffBriefing } from "./briefing";
import { supabaseRecords } from "./records";
import type { Asker, SocketDeps } from "./socket";

export async function staffAsker(
  slug: string,
): Promise<{ ok: true; asker: Asker; deps: SocketDeps } | { ok: false; refusal: StaffRefusal }> {
  const found = await staffForAction(slug);
  if (!found.ok) return found;
  const { actor } = found;
  const {
    data: { user },
  } = await actor.supabase.auth.getUser();
  if (!user) return { ok: false, refusal: "sign_in" };
  const asker: Asker = { userId: user.id, schoolId: actor.schoolId, side: "staff", staffId: actor.staffId };
  return {
    ok: true,
    asker,
    deps: {
      records: supabaseRecords(),
      briefing: (who, today) => staffBriefing(actor.supabase, { schoolId: who.schoolId, staffId: who.staffId, today }),
      adapterFor,
    },
  };
}
