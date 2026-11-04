/**
 * The socket wired to the real records, briefing and vendors, for a question
 * asked inside a member of staff's visit. The Rahat bar's route
 * (app/api/rahat/route.ts) calls staffAsker and then ask(input, deps).
 *
 * Who is asking comes from the person's sign-in, re-read here (AGENTS.md,
 * "Server actions re-fetch the user"), and the school from the address; the
 * briefing is read under that same sign-in, so Rahat is told only what the
 * person may see. The records are written with the service role, which
 * only Rahat's server holds. The router asks JEV, when its key is set, with a
 * short wait (router.ts); without it every question falls back to Sonnet.
 * The tools are the registry's for staff (tools/index.ts), each run under
 * the same sign-in, for today in India. A question read as going to a page is
 * matched against the pages the person's own side menu leads to (pages.ts,
 * app/[school]/menu-reach.ts), read only when such a question comes.
 */

import { readMenuReach } from "@/app/[school]/menu-reach";
import { todayInIndia } from "@/lib/attendance/register";
import { jevAsker } from "@/lib/jev/system-one";
import { staffForAction, type StaffRefusal } from "@/lib/school/staff-actor";
import { adapterFor } from "./adapters";
import { staffBriefing } from "./briefing";
import { supabaseRecords } from "./records";
import { matchPage } from "./pages";
import { jevRouter, ROUTER_TIMEOUT_MS } from "./router";
import type { Asker, SocketDeps } from "./socket";
import { staffToolContext, staffTools, type AnyRahatTool } from "./tools";

export async function staffAsker(
  slug: string,
): Promise<{ ok: true; asker: Asker; deps: SocketDeps; tools: AnyRahatTool[] } | { ok: false; refusal: StaffRefusal }> {
  const found = await staffForAction(slug);
  if (!found.ok) return found;
  const { actor } = found;
  const {
    data: { user },
  } = await actor.supabase.auth.getUser();
  if (!user) return { ok: false, refusal: "sign_in" };
  const asker: Asker = { userId: user.id, schoolId: actor.schoolId, side: "staff", staffId: actor.staffId };
  const ctx = staffToolContext(actor.supabase, actor.schoolId, todayInIndia());
  return {
    ok: true,
    asker,
    deps: {
      records: supabaseRecords(),
      briefing: (who, today) => staffBriefing(actor.supabase, { schoolId: who.schoolId, staffId: who.staffId, today }),
      adapterFor,
      router: jevRouter(jevAsker(process.env, fetch, undefined, ROUTER_TIMEOUT_MS)),
      pages: async (question) => {
        const [sections, reach] = await Promise.all([
          ctx.sections(),
          readMenuReach(actor.supabase, { schoolId: actor.schoolId, userId: user.id, role: actor.role, codes: actor.codes, today: ctx.today }),
        ]);
        return matchPage(question, { school: slug, sections, reach });
      },
    },
    tools: staffTools(ctx),
  };
}
