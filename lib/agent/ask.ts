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
 * app/[school]/menu-reach.ts), read only when such a question comes. The
 * person's skills are read under the same sign-in (skills-read.ts), so a
 * skill they name is handed to the run (socket.ts).
 *
 * parentAsker is the same for a parent at one of their children's schools
 * (app/api/parent/rahat/route.ts): the session the parent endpoints share,
 * the school checked as one where they have a confirmed child
 * (memory_side_open, the rule their records are read by), the parent's
 * briefing, and the parent's reads (tools/parents.ts, the Rahat bar plan,
 * 15): what their own pages show about their own children at that school,
 * each read under the same session. No page is matched without a model on
 * the parent side yet.
 */

import { readMenuReach } from "@/app/[school]/menu-reach";
import { todayInIndia } from "@/lib/attendance/register";
import { jevAsker } from "@/lib/jev/system-one";
import { isAdminRole } from "@/lib/roles";
import { staffForAction, type StaffRefusal } from "@/lib/school/staff-actor";
import type { ApiSession } from "@/lib/supabase/api-session";
import { adapterFor } from "./adapters";
import { parentBriefing, staffBriefing } from "./briefing";
import { supabaseRecords } from "./records";
import { matchPage } from "./pages";
import { jevRouter, ROUTER_TIMEOUT_MS } from "./router";
import { readOpenOffers } from "./skill-offers-read";
import { readShelf, readSkillVersion } from "./skills-read";
import type { Asker, SocketDeps } from "./socket";
import { staffToolContext, staffTools, type AnyRahatTool } from "./tools";
import type { ServerSupabase } from "./tools/context";
import { parentToolContext, parentTools } from "./tools/parents";

export async function staffAsker(
  slug: string,
): Promise<{ ok: true; asker: Asker; deps: SocketDeps; tools: AnyRahatTool[]; db: ServerSupabase } | { ok: false; refusal: StaffRefusal }> {
  const found = await staffForAction(slug);
  if (!found.ok) return found;
  const { actor } = found;
  const {
    data: { user },
  } = await actor.supabase.auth.getUser();
  if (!user) return { ok: false, refusal: "sign_in" };
  const asker: Asker = { userId: user.id, schoolId: actor.schoolId, side: "staff", staffId: actor.staffId };
  const ctx = staffToolContext(actor.supabase, actor.schoolId, todayInIndia(), { admin: isAdminRole(actor.role), codes: actor.codes });
  return {
    ok: true,
    asker,
    deps: {
      records: supabaseRecords(),
      briefing: (_who, today) => staffBriefing(actor.supabase, { schoolId: actor.schoolId, staffId: actor.staffId, today }),
      adapterFor,
      router: jevRouter(jevAsker(process.env, fetch, undefined, ROUTER_TIMEOUT_MS)),
      pages: async (question) => {
        const [sections, reach] = await Promise.all([
          ctx.sections(),
          readMenuReach(actor.supabase, { schoolId: actor.schoolId, userId: user.id, role: actor.role, codes: actor.codes, today: ctx.today }),
        ]);
        return matchPage(question, { school: slug, sections, reach });
      },
      skills: {
        shelf: () => readShelf(actor.supabase, actor.schoolId, user.id),
        version: (versionId) => readSkillVersion(actor.supabase, actor.schoolId, versionId),
        offers: () => readOpenOffers(actor.supabase, actor.schoolId, todayInIndia()),
      },
    },
    tools: staffTools(ctx),
    // The person's own sign-in, for what a caller reads beside the question (a scheduled task's run, due.ts).
    db: actor.supabase,
  };
}

export type ParentRefusal = "not_parent" | "try_again";

export async function parentAsker(
  session: ApiSession,
  schoolId: string,
): Promise<{ ok: true; asker: Asker; deps: SocketDeps; tools: AnyRahatTool[] } | { ok: false; refusal: ParentRefusal }> {
  const open = await session.supabase.rpc("memory_side_open", { s: schoolId, p_side: "parent" });
  if (open.error) return { ok: false, refusal: "try_again" };
  if (open.data !== true) return { ok: false, refusal: "not_parent" };
  const asker: Asker = { userId: session.user.id, schoolId, side: "parent", staffId: null };
  return {
    ok: true,
    asker,
    deps: {
      records: supabaseRecords(),
      briefing: (_who, today) => parentBriefing(session.supabase, { schoolId, userId: session.user.id, today }),
      adapterFor,
      router: jevRouter(jevAsker(process.env, fetch, undefined, ROUTER_TIMEOUT_MS)),
    },
    tools: parentTools(parentToolContext(session.supabase, schoolId, todayInIndia())),
  };
}
