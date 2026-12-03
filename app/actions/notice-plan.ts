"use server";

/**
 * Apply on the plan for the notice period (docs/leaving.md, "The plan for
 * the notice period"; the owner's answers 2 and A (a) of 29 November 2026):
 * the admin hands each of a leaving teacher's classes to the colleague
 * Rahat's plan names, with the swaps the admin approved, and each Class
 * teacher post she held on her last day to its next holder, from the day
 * after it.
 *
 * The plan is made again here, from the timetable as it stands, never taken
 * from the page: the press carries what the admin saw and which swaps they
 * approved, and if the plan has changed since, nothing is applied and the
 * page says so. The database's apply_notice_plan() (migration
 * 20261201120000) checks every rule again inside the save, all or nothing,
 * with every check the timetable's guards make; its refusals are worded in
 * lib/leaving/notice-plan-refusals.ts. Its own rows (notice_plan_changes) say
 * who applied what and when, so nothing is written to the events ledger.
 *
 * "Give her the rest" (L12; check 11): when a new teacher joins, the admin
 * gives them what is left for a new teacher, as the Hire line counts it
 * (theRest(), with the swaps the admin has ticked), in one press, through the same apply_notice_plan() with no swap, from the day
 * after her last day or the new teacher's first day, whichever is later.
 * What is left is read again here and must be what the admin saw.
 */

import { revalidatePath } from "next/cache";
import { readNoticePlan } from "@/app/[school]/admin/staff/[staffId]/notice-plan-read";
import { schoolCalendars } from "@/app/[school]/calendar-reads";
import { todayInIndia } from "@/lib/attendance/register";
import { noticeItems, sameNoticeItems, type NoticeItems } from "@/lib/leaving/notice-plan";
import { NOTICE_VIEW_WORDS, sameRest, theRest } from "@/lib/leaving/notice-plan-view";
import { NOTICE_PLAN_WORDS as W, noticePlanRefusal } from "@/lib/leaving/notice-plan-refusals";
import { staffForAction } from "@/lib/school/staff-actor";
import { isUuid } from "@/lib/school/sessions";

export type ApplyNoticePlanInput = {
  /** The leaving teacher's staff row, as the page's address names it. */
  staffId: string;
  /** The classes whose swap the admin approved. */
  swaps: string[];
  /** What the admin saw on the page and confirmed. */
  items: NoticeItems;
};

export type ApplyNoticePlanResult = { ok: true; applied: number } | { ok: false; error: string };

const MAX = { groups: 60, posts: 20, moves: 2 };

function wellFormed(input: ApplyNoticePlanInput | undefined): input is ApplyNoticePlanInput {
  const items = input?.items;
  return (
    isUuid(input?.staffId ?? "") &&
    Array.isArray(input?.swaps) &&
    input.swaps.length <= MAX.groups &&
    input.swaps.every((g) => isUuid(g ?? "")) &&
    Array.isArray(items?.groups) &&
    Array.isArray(items?.posts) &&
    items.groups.length <= MAX.groups &&
    items.posts.length <= MAX.posts &&
    items.groups.every(
      (g) =>
        isUuid(g?.group ?? "") &&
        isUuid(g?.staff ?? "") &&
        Array.isArray(g?.moves) &&
        g.moves.length <= MAX.moves &&
        g.moves.every((m) => isUuid(m?.lesson ?? "") && isUuid(m?.period ?? "") && Number.isInteger(m?.weekday) && m.weekday >= 1 && m.weekday <= 6),
    ) &&
    items.posts.every((p) => isUuid(p?.section ?? "") && isUuid(p?.staff ?? ""))
  );
}

/** "Hand these over" on the admin's page of a leaving teacher. */
export async function applyNoticePlan(slug: string, input: ApplyNoticePlanInput): Promise<ApplyNoticePlanResult> {
  if (!wellFormed(input)) return { ok: false, error: W.changed };
  if (input.items.groups.length + input.items.posts.length === 0) return { ok: false, error: W.nothing };

  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gate.refusal === "sign_in" ? W.signIn : gate.refusal === "not_staff" ? W.notAdmin : W.tryAgain };
  const { supabase, schoolId, role } = gate.actor;
  if (role !== "admin") return { ok: false, error: W.notAdmin };
  const staffId = input.staffId.toLowerCase();

  try {
    const page = await readNoticePlan(supabase, schoolId, staffId, todayInIndia(), await schoolCalendars(schoolId));
    if (page.kind !== "plan") return { ok: false, error: W.changed };
    const items = noticeItems(page.plan, new Set(input.swaps.map((g) => g.toLowerCase())));
    if (items.groups.length + items.posts.length === 0) return { ok: false, error: W.nothing };
    if (!sameNoticeItems(items, input.items)) return { ok: false, error: W.changed };

    const { data, error } = await supabase.rpc("apply_notice_plan", {
      p_staff: staffId,
      p_groups: items.groups,
      p_class_teachers: items.posts,
    });
    if (error) {
      const words = noticePlanRefusal(error);
      if (words === W.tryAgain) console.error("[notice-plan] apply_notice_plan failed:", error);
      return { ok: false, error: words };
    }
    // Her page, the timetable, the Substitution page, each colleague's calendar and Your Class.
    revalidatePath("/[school]", "layout");
    return { ok: true, applied: typeof data === "number" ? data : items.groups.length + items.posts.length };
  } catch (err) {
    console.error("[notice-plan] reading the plan failed:", err);
    return { ok: false, error: W.tryAgain };
  }
}

export type GiveTheRestInput = {
  /** The leaving teacher's staff row, as the page's address names it. */
  staffId: string;
  /** The new teacher the admin chose. */
  to: string;
  /** The classes whose swap the admin has ticked, which are not left for a new teacher. */
  swaps: string[];
  /** What the admin saw was left: her classes and the Sections of her Class teacher posts. */
  rest: { groups: string[]; sections: string[] };
};

/** "Give her the rest" on the admin's page of a leaving teacher. */
export async function giveTheRest(slug: string, input: GiveTheRestInput): Promise<ApplyNoticePlanResult> {
  const rest = input?.rest;
  if (
    !isUuid(input?.staffId ?? "") ||
    !isUuid(input?.to ?? "") ||
    !Array.isArray(input?.swaps) ||
    input.swaps.length > MAX.groups ||
    !input.swaps.every((g) => isUuid(g ?? "")) ||
    !Array.isArray(rest?.groups) ||
    !Array.isArray(rest?.sections) ||
    rest.groups.length > MAX.groups ||
    rest.sections.length > MAX.posts ||
    !rest.groups.every((g) => isUuid(g ?? "")) ||
    !rest.sections.every((g) => isUuid(g ?? ""))
  ) {
    return { ok: false, error: W.changed };
  }
  if (rest.groups.length + rest.sections.length === 0) return { ok: false, error: W.nothing };

  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gate.refusal === "sign_in" ? W.signIn : gate.refusal === "not_staff" ? W.notAdmin : W.tryAgain };
  const { supabase, schoolId, role } = gate.actor;
  if (role !== "admin") return { ok: false, error: W.notAdmin };
  const staffId = input.staffId.toLowerCase();
  const to = input.to.toLowerCase();
  if (to === staffId) return { ok: false, error: W.colleague };

  try {
    const page = await readNoticePlan(supabase, schoolId, staffId, todayInIndia(), await schoolCalendars(schoolId));
    if (page.kind !== "plan") return { ok: false, error: W.changed };
    const now = theRest(page.plan, new Set(input.swaps.map((g) => g.toLowerCase())));
    if (now.groups.length + now.sections.length === 0) return { ok: false, error: W.nothing };
    const seen = { groups: rest.groups.map((g) => g.toLowerCase()), sections: rest.sections.map((x) => x.toLowerCase()) };
    if (!sameRest(now, seen)) return { ok: false, error: W.changed };
    // A new teacher who joins after this session's timetable ends would be handed lessons that no longer run.
    const who = await supabase.from("staff").select("full_name, joined_on").eq("school_id", schoolId).eq("id", to).maybeSingle();
    if (who.error) throw who.error;
    if (who.data?.joined_on && who.data.joined_on > page.session.endsOn) return { ok: false, error: NOTICE_VIEW_WORDS.restTooLate(who.data.full_name ?? "") };

    const { data, error } = await supabase.rpc("apply_notice_plan", {
      p_staff: staffId,
      p_groups: now.groups.map((group) => ({ group, staff: to, moves: [] })),
      p_class_teachers: now.sections.map((section) => ({ section, staff: to })),
    });
    if (error) {
      const words = noticePlanRefusal(error, "rest");
      if (words === W.tryAgain) console.error("[notice-plan] giving the rest failed:", error);
      return { ok: false, error: words };
    }
    revalidatePath("/[school]", "layout");
    return { ok: true, applied: typeof data === "number" ? data : now.groups.length + now.sections.length };
  } catch (err) {
    console.error("[notice-plan] reading the plan failed:", err);
    return { ok: false, error: W.tryAgain };
  }
}
