"use server";

/**
 * The draw of lots (docs/admissions.md, steps 19 and 20): schedule every draw
 * an entry Class's list needs, with paper slips or on screen, and email the
 * families in each; record the order a draw's slips came out in; or draw one
 * on screen from the number the parents made. Whoever holds "admit children"
 * (pupils.admit) does each, the admin among them since #1025. The database
 * holds the rules (schedule_entry_draws, note_entry_draw_notice,
 * record_entry_draw and draw_entry_on_screen, migrations 20261007140000 and
 * 20261008200000) and says why it refuses; a refusal arrives here in plain
 * words. The notice email is best effort: the draw is scheduled whether or
 * not an email goes, and the page says how many reached families. The school
 * comes from the address (#34).
 */

import { revalidatePath } from "next/cache";
import { drawsCopy } from "@/app/[school]/admissions/entry-level/draws/copy";
import { istMoment, screenNumber, type DrawKind, type DrawMethod } from "@/lib/admissions/entry-draws";
import type { ListGroup } from "@/lib/admissions/entry-lists";
import { sendDrawNotice } from "@/lib/email/draw-notice";
import { can } from "@/lib/permissions/check";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction, type StaffActor } from "@/lib/school/staff-actor";
import { DEFAULT_TERMS } from "@/lib/terms";

const copy = drawsCopy(DEFAULT_TERMS);
const words = copy.errors;

export type DrawResult = { ok: true } | { ok: false; error: string };
export type ScheduleResult = { ok: true; sent: number; failed: number } | { ok: false; error: string };

type Gate = { ok: true; actor: StaffActor } | { ok: false; error: string };

/** Whoever holds "admit children" in the school from the address; not the admin, who only sees. */
async function gate(slug: string): Promise<Gate> {
  const g = await staffForAction(slug);
  if (!g.ok) return { ok: false, error: g.refusal === "try_again" ? words.tryAgain : g.refusal === "sign_in" ? words.signIn : words.notAllowed };
  if (!can(g.actor, "pupils.admit")) return { ok: false, error: words.notAllowed };
  return g;
}

const HINTS: Record<string, string> = {
  entry_draws_not_allowed: words.notAllowed,
  entry_list_class_unknown: words.gone,
  entry_list_unchecked: words.unchecked,
  entry_list_published: words.published,
  entry_draw_none: words.none,
  entry_draw_when: words.when,
  entry_draw_place: words.place,
  entry_draw_unknown: words.gone,
  entry_draw_early: words.early,
  entry_draw_order: words.order,
  entry_draw_video: words.video,
  entry_draw_reason: words.reason,
  entry_draw_method: words.method,
  entry_draw_number: words.number,
};

function refusal(error: { code?: string; hint?: string | null; message?: string }, where: string): { ok: false; error: string } {
  if (error.hint && HINTS[error.hint]) return { ok: false, error: HINTS[error.hint]! };
  if (error.code === "42501") return { ok: false, error: words.notAllowed };
  console.error(`[entry-draws] ${where} failed:`, error);
  return { ok: false, error: words.couldntSave };
}

const tidy = (s: string) => s.trim().replace(/\s+/g, " ");
const childName = (a: { first_name: string; last_name: string | null }) => [a.first_name, a.last_name].filter(Boolean).join(" ");

/**
 * Schedules every draw the Class's list needs now (or moves those not held
 * yet) to one date, time and place in India, with paper slips or on screen,
 * then emails each family in each draw at its sign-in email and records how
 * many emails went.
 */
export async function scheduleDraws(
  slug: string,
  schemeId: string,
  classLevelId: string,
  date: string,
  time: string,
  place: string,
  method: DrawMethod = "physical",
): Promise<ScheduleResult> {
  if (!isUuid(schemeId) || !isUuid(classLevelId)) return { ok: false, error: words.gone };
  if (method !== "physical" && method !== "on_screen") return { ok: false, error: words.method };
  const at = istMoment(date, time);
  if (!at || new Date(at).getTime() <= Date.now()) return { ok: false, error: words.when };
  const where = tidy(place);
  if (where.length < 1 || where.length > 120) return { ok: false, error: words.place };
  const g = await gate(slug);
  if (!g.ok) return g;
  const { supabase } = g.actor;

  const { data: ids, error } = await supabase.rpc("schedule_entry_draws", {
    p_scheme_id: schemeId,
    p_class_level_id: classLevelId,
    p_at: at,
    p_place: where,
    p_method: method,
  });
  if (error) return refusal(error, "schedule");
  revalidatePath("/[school]", "layout");

  let sent = 0;
  let failed = 0;
  try {
    const [schemeRow, classRow, schoolRow, drawRows] = await Promise.all([
      supabase.from("entry_schemes").select("session_id, academic_sessions!inner(name)").eq("id", schemeId).single(),
      supabase.from("class_levels").select("name").eq("id", classLevelId).single(),
      supabase.from("schools").select("name").eq("id", g.actor.schoolId).single(),
      supabase.from("entry_draws").select("id, seat_group, kind, points, held_at, place, method").in("id", ids ?? []),
    ]);
    if (schemeRow.error || classRow.error || schoolRow.error || drawRows.error) throw new Error("couldn't read the draw's school, Class or session");
    const session = (schemeRow.data.academic_sessions as unknown as { name: string }).name;
    for (const draw of drawRows.data ?? []) {
      let drawSent = 0;
      let drawFailed = 0;
      const members = await supabase.rpc("entry_draw_members", { p_draw_id: draw.id });
      const appIds = (members.data ?? []).map((m) => m.application_id);
      const [apps, people] = await Promise.all([
        appIds.length ? supabase.from("admission_applications").select("id, reference, first_name, last_name").in("id", appIds) : Promise.resolve({ data: [], error: null }),
        appIds.length
          ? supabase.from("admission_application_people").select("application_id, full_name, email, for_sign_in").in("application_id", appIds).eq("for_sign_in", true)
          : Promise.resolve({ data: [], error: null }),
      ]);
      // One email per family address, naming every child of that family in the draw (twins on one slip).
      const byEmail = new Map<string, { parent: string; children: { name: string; reference: string }[] }>();
      for (const id of appIds) {
        const app = (apps.data ?? []).find((a) => a.id === id);
        const person = (people.data ?? []).find((p) => p.application_id === id);
        if (!app || !person?.email) {
          drawFailed += 1;
          continue;
        }
        const email = person.email.toLowerCase();
        const entry = byEmail.get(email) ?? { parent: person.full_name, children: [] };
        entry.children.push({ name: childName(app), reference: app.reference });
        byEmail.set(email, entry);
      }
      for (const [to, family] of byEmail) {
        const result = await sendDrawNotice({
          to,
          parentName: family.parent,
          children: family.children,
          school: schoolRow.data.name,
          className: classRow.data.name,
          sessionName: session,
          seats: copy.blockSeats({ seatGroup: draw.seat_group as ListGroup, kind: draw.kind as DrawKind, points: draw.points }),
          kind: draw.kind as DrawKind,
          points: draw.points,
          at: draw.held_at,
          place: draw.place,
          method: draw.method as DrawMethod,
        });
        if (result.ok) drawSent += 1;
        else drawFailed += 1;
      }
      await supabase.rpc("note_entry_draw_notice", { p_draw_id: draw.id, p_sent: drawSent, p_failed: drawFailed });
      sent += drawSent;
      failed += drawFailed;
    }
  } catch (err) {
    console.error("[entry-draws] notice failed (the draws are scheduled):", err);
    failed += 1;
  }
  revalidatePath("/[school]", "layout");
  return { ok: true, sent, failed };
}

/**
 * Records the order a draw's slips came out in: one application per slip
 * (either twin for a set of twins), when it was held in India, where the
 * video is kept, who was present, and for a draw recorded before, why.
 */
export async function recordDraw(
  slug: string,
  drawId: string,
  order: string[],
  date: string,
  time: string,
  video: string,
  present: string,
  reason: string,
): Promise<DrawResult> {
  if (!isUuid(drawId) || order.length === 0 || !order.every(isUuid)) return { ok: false, error: words.order };
  const heldAt = istMoment(date, time);
  if (!heldAt) return { ok: false, error: words.early };
  const where = tidy(video);
  if (where.length < 1 || where.length > 300) return { ok: false, error: words.video };
  const g = await gate(slug);
  if (!g.ok) return g;
  const { error } = await g.actor.supabase.rpc("record_entry_draw", {
    p_draw_id: drawId,
    p_order: order,
    p_held_at: heldAt,
    p_video: where,
    p_present: tidy(present) || undefined,
    p_reason: tidy(reason) || undefined,
  });
  if (error) return refusal(error, "record");
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

export type ScreenDrawResult = { ok: true; resultId: string } | { ok: false; error: string };

/**
 * Draws a draw held on screen now, from the number the parents made in the
 * hall (step 20): Rahat orders its slips from the number, and the result is
 * saved at once with where the video is kept, who was present and, for a
 * draw drawn before, why. The list follows the order.
 */
export async function drawOnScreen(slug: string, drawId: string, number: string, video: string, present: string, reason: string): Promise<ScreenDrawResult> {
  if (!isUuid(drawId)) return { ok: false, error: words.gone };
  const n = screenNumber(number);
  if (!n) return { ok: false, error: words.number };
  const where = tidy(video);
  if (where.length < 1 || where.length > 300) return { ok: false, error: words.video };
  const g = await gate(slug);
  if (!g.ok) return g;
  const { data, error } = await g.actor.supabase.rpc("draw_entry_on_screen", {
    p_draw_id: drawId,
    p_number: n,
    p_video: where,
    p_present: tidy(present) || undefined,
    p_reason: tidy(reason) || undefined,
  });
  if (error) return refusal(error, "draw on screen");
  revalidatePath("/[school]", "layout");
  return { ok: true, resultId: data as string };
}

