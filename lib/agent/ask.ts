/**
 * The socket wired to the real records, briefing and vendors, for a question
 * asked inside a member of staff's visit. The Rahat bar's route
 * (app/api/rahat/route.ts) calls staffAsker and then ask(input, deps).
 *
 * Who is asking comes from the person's sign-in, re-read here (CLAUDE.md,
 * "Server actions re-fetch the user"), and the school from the address; the
 * briefing is read under that same sign-in, so Rahat is told only what the
 * person may see. The records are written with the service role, which
 * only Rahat's server holds. No router reads the question first: every
 * question goes to Sonnet 5.5 at medium (the owner, 6 November 2026;
 * router.ts, `fixedPick`). The tools are the registry's for staff
 * (tools/index.ts), each run under the same sign-in, for today in India. A
 * question short enough to name a page is matched against the pages the
 * person's own side menu leads to (pages.ts, app/[school]/menu-reach.ts),
 * read only when such a question comes. A card the person's own words
 * already decided (a reminder that goes off once) is approved for them at
 * once, under the same sign-in, through card-decide.ts. The
 * person's skills are read under the same sign-in (skills-read.ts), so a
 * skill they name is handed to the run (socket.ts). Claude answers alone,
 * with no backup (the owner, 10 November 2026).
 *
 * awayAsker is the same for a member of staff who is away, for Rahat's clock
 * ("Let Rahat work while I'm gone", away-deps.ts): the reads go through a
 * client that speaks as them by one-minute passes, and who they are comes
 * from the clock, not from Supabase Auth. The tools take the person from
 * their context, never from a sign-in (tools/context.ts).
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
import { opensPages } from "@/app/[school]/quick-links";
import { todayInIndia } from "@/lib/attendance/register";
import { can } from "@/lib/permissions/check";
import { isAdminRole } from "@/lib/roles";
import { ownCodes, staffActorAt, staffForAction, type StaffActor, type StaffRefusal } from "@/lib/school/staff-actor";
import type { ApiSession } from "@/lib/supabase/api-session";
import { adapterFor } from "./adapters";
import { decideCard } from "./card-decide";
import { supabaseCardStore } from "./card-records";
import { changeRuntime } from "./changes/carry-out";
import { parentBriefing, staffBriefing } from "./briefing";
import { supabaseRecords } from "./records";
import { matchPage, mayNamePage, mayReply } from "./pages";
import { readOpenOffers } from "./skill-offers-read";
import { readShelf, readSkillInUse, readSkillVersion } from "./skills-read";
import type { Asker, SocketDeps } from "./socket";
import { schoolSetUpTools, staffToolContext, staffTools, type AnyRahatTool } from "./tools";
import { screenNote } from "./tools/documents";
import type { ServerSupabase } from "./tools/context";
import { parentToolContext, parentTools } from "./tools/parents";

/** What a member of staff's question is asked with: who asks, the socket's reads and vendors, their tools and their client. */
type StaffAsking = {
  ok: true;
  asker: Asker;
  deps: SocketDeps;
  tools: AnyRahatTool[];
  db: ServerSupabase;
  /**
   * Whether the person admits children (pupils.admit) by their own place in the school, for the answers Rahat drafts for the
   * office (prepare-answers.ts): the admin may admit children but is not asked to, so gets no drafts (#1025),
   * unless nobody else in the Office can act (#1826).
   */
  admits: boolean;
  /** The names of School set-up's tools, whose changes Fit my school's reading may propose (lib/fit/reading.ts). */
  setUp: ReadonlySet<string>;
};

export async function staffAsker(slug: string, place: string | null = null): Promise<StaffAsking | { ok: false; refusal: StaffRefusal }> {
  const found = await staffForAction(slug);
  if (!found.ok) return found;
  const { actor } = found;
  const {
    data: { user },
  } = await actor.supabase.auth.getUser();
  if (!user) return { ok: false, refusal: "sign_in" };
  return staffAsking(actor, user.id, { present: true, place });
}

/**
 * The same for a member of staff who is away, for Rahat's clock
 * (./away-deps.ts): the client speaks as them through one-minute passes
 * and cannot ask Supabase Auth who it is, so who they are is the clock's
 * (rahat_away_due) and the school is named by its id. Nothing here asks
 * for a page: a scheduled task's run is never a move to one (socket.ts).
 */
export async function awayAsker(
  db: ServerSupabase,
  who: { userId: string; schoolId: string },
): Promise<StaffAsking | { ok: false; refusal: StaffRefusal }> {
  const found = await staffActorAt(db, who.userId, { id: who.schoolId });
  if (!found.ok) return found;
  return staffAsking(found.actor, who.userId, { present: false });
}

/**
 * The same for a member of staff asking themselves, named by their id and
 * the school's: the spoken bank's run (race.live.test.ts, RACE_SET=spoken),
 * which asks as the bar does, so a short request opens its page with no
 * model, from a script that signs the seeded person in by a code. The
 * client must be that person's own sign-in, asked again here, since a
 * question asked as present may open pages and carry out cards at once.
 */
export async function presentAsker(
  db: ServerSupabase,
  who: { userId: string; schoolId: string },
): Promise<StaffAsking | { ok: false; refusal: StaffRefusal }> {
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user || user.id !== who.userId) return { ok: false, refusal: "sign_in" };
  const found = await staffActorAt(db, who.userId, { id: who.schoolId });
  if (!found.ok) return found;
  return staffAsking(found.actor, who.userId, { present: true });
}

/**
 * `present`: the person is asking themselves, so a question may name a page,
 * and a change their own words already decided (a reminder that goes off
 * once) is carried out at once (socket.ts). Neither while they are away.
 * `place`: the page they asked on, so "this document" is the one open there,
 * and each question asked on a document's page says which document that is
 * (tools/documents.ts, screenNote); none for a run Rahat's clock starts.
 */
async function staffAsking(actor: StaffActor, userId: string, o: { present: boolean; place?: string | null }): Promise<StaffAsking> {
  const asker: Asker = { userId, schoolId: actor.schoolId, side: "staff", staffId: actor.staffId };
  const ctx = staffToolContext(actor.supabase, { id: actor.schoolId, slug: actor.slug }, todayInIndia(), { admin: isAdminRole(actor.role), codes: actor.codes }, userId, o.place ?? null);
  const pages: SocketDeps["pages"] = async (question, after) => {
    // Every question is tried, so one too long to name a page, or to answer Rahat's "Which Section?", reads nothing.
    if (!mayNamePage(question) && !(after && mayReply(question))) return null;
    const [sections, reach] = await Promise.all([
      ctx.sections(),
      readMenuReach(actor.supabase, { schoolId: actor.schoolId, userId, role: actor.role, codes: actor.codes, today: ctx.today }),
    ]);
    return matchPage(question, { school: actor.slug, sections, reach, after, opens: (screen, sectionIds) => opensPages(actor, screen, sectionIds) });
  };
  const setAtOnce: SocketDeps["setAtOnce"] = async (cardId) => {
    const answer = await decideCard(
      { db: actor.supabase, schoolId: actor.schoolId, slug: actor.slug, store: supabaseCardStore(), runtime: changeRuntime },
      { cardId, decision: "approve", final: null },
    );
    return answer.ok ? { card: answer.card, words: answer.words, told: answer.told, link: answer.link } : null;
  };
  return {
    ok: true,
    asker,
    deps: {
      records: supabaseRecords(),
      briefing: (_who, today) => staffBriefing(actor.supabase, { schoolId: actor.schoolId, staffId: actor.staffId, today }),
      adapterFor,
      ...(o.present ? { pages, setAtOnce, screen: () => screenNote(ctx) } : {}),
      skills: {
        shelf: () => readShelf(actor.supabase, actor.schoolId, userId),
        version: (versionId) => readSkillVersion(actor.supabase, actor.schoolId, versionId),
        inUse: (skillId) => readSkillInUse(actor.supabase, actor.schoolId, skillId),
        offers: () => readOpenOffers(actor.supabase, actor.schoolId, todayInIndia()),
      },
    },
    tools: staffTools(ctx),
    // The person's own client, for what a caller reads beside the question (a scheduled task's run, due.ts).
    db: actor.supabase,
    // A failed read drafts nothing on this visit; the next visit asks again.
    admits: can({ codes: await ownCodes(actor).catch(() => []) }, "pupils.admit"),
    setUp: new Set(schoolSetUpTools(ctx).map((t) => t.name)),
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
    },
    tools: parentTools(parentToolContext(session.supabase, schoolId, todayInIndia())),
  };
}
