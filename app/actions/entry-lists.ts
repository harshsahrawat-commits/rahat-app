"use server";

/**
 * The entry-level lists (docs/admissions.md, steps 16, 17 and 21b): build an
 * entry Class's next list (the first, then the second and the later one on
 * their days), publish it, confirm or separate twins, and email each family
 * on it its child's place once the list is up. Whoever holds "admit children"
 * (pupils.admit) does each, the admin among them since #1025 (the owner, 21
 * November 2026), as for applications and claims. The database holds the
 * rules (build_entry_list, publish_entry_list, confirm_entry_twins and
 * separate_entry_twins, migration 20261007120000; start_entry_list_notice and
 * note_entry_list_notice, migration 20261008120000; the later lists,
 * migration 20261008180000) and says why it refuses; a refusal arrives here
 * in plain words. The school comes from the address (#34).
 *
 * The email goes when the list goes up (the owner, 8 October 2026): at
 * publishing, when the list's day has come; otherwise from the Lists
 * page on that day, since Rahat has no scheduled jobs. It is best effort: the
 * list is published whatever happens, and the page says how many families
 * the email reached.
 */

import { revalidatePath } from "next/cache";
import { listsCopy } from "@/app/[school]/admissions/entry-level/lists/copy";
import { ROUND_STEP, ROUNDS, type ListGroup, type Round } from "@/lib/admissions/entry-lists";
import { offerDeadline } from "@/lib/admissions/entry-offers";
import { readCriterionKinds } from "@/lib/admissions/entry-scheme";
import { sendListNotice, type ListNoticeInput } from "@/lib/email/list-notice";
import { can } from "@/lib/permissions/check";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction, type StaffActor } from "@/lib/school/staff-actor";
import { DEFAULT_TERMS } from "@/lib/terms";

const copy = listsCopy(DEFAULT_TERMS);
const words = copy.errors;

export type ListResult = { ok: true } | { ok: false; error: string };
/** Publishing, and the email to the families: sent when the list is up today, or waiting for its day. */
export type NoticeResult = { ok: true; notice: { sent: number; failed: number } | "waiting" | "done" } | { ok: false; error: string };

type Gate = { ok: true; actor: StaffActor } | { ok: false; error: string };

/** Whoever holds "admit children" in the school from the address; not the admin, who only sees. */
async function gate(slug: string): Promise<Gate> {
  const g = await staffForAction(slug);
  if (!g.ok) return { ok: false, error: g.refusal === "try_again" ? words.tryAgain : g.refusal === "sign_in" ? words.signIn : words.notAllowed };
  if (!can(g.actor, "pupils.admit")) return { ok: false, error: words.notAllowed };
  return g;
}

const HINTS: Record<string, string> = {
  entry_lists_not_allowed: words.notAllowed,
  entry_list_class_unknown: words.gone,
  entry_list_unchecked: words.unchecked,
  entry_list_published: words.published,
  entry_list_changed: words.changed,
  entry_list_forms_open: words.formsOpen,
  entry_list_draw_pending: words.drawPending,
  entry_list_stale: words.stale,
  entry_list_twins_apart: words.twinsApart,
  entry_twins_invalid: words.twinsInvalid,
  entry_twins_drawn: words.twinsDrawn,
  entry_list_not_published: words.notPublished,
  entry_list_not_public: words.notPublic,
  entry_list_none_left: words.noneLeft,
  entry_lists_closed: words.closed,
  entry_list_offers_open: words.offersOpen,
};

function refusal(error: { code?: string; hint?: string | null; message?: string }, where: string): { ok: false; error: string } {
  if (error.hint && HINTS[error.hint]) return { ok: false, error: HINTS[error.hint]! };
  if (error.code === "42501") return { ok: false, error: words.notAllowed };
  console.error(`[entry-lists] ${where} failed:`, error);
  return { ok: false, error: words.couldntSave };
}

/** Builds (or builds again) a Class's draft next list from the checked points and groups. */
export async function buildList(slug: string, schemeId: string, classLevelId: string): Promise<ListResult> {
  if (!isUuid(schemeId) || !isUuid(classLevelId)) return { ok: false, error: words.gone };
  const g = await gate(slug);
  if (!g.ok) return g;
  const { error } = await g.actor.supabase.rpc("build_entry_list", { p_scheme_id: schemeId, p_class_level_id: classLevelId });
  if (error) return refusal(error, "build");
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

/**
 * Publishes the draft the page showed (`seen` is its built time), and fixes
 * it; when the list's day has come, it is up at once and each family on it
 * is emailed its child's place.
 */
export async function publishList(slug: string, listId: string, seen: string): Promise<NoticeResult> {
  if (!isUuid(listId) || !seen) return { ok: false, error: words.changed };
  const g = await gate(slug);
  if (!g.ok) return g;
  const { error } = await g.actor.supabase.rpc("publish_entry_list", { p_list_id: listId, p_seen: seen });
  if (error) return refusal(error, "publish");
  revalidatePath("/[school]", "layout");
  const notice = await emailFamilies(g.actor, listId);
  revalidatePath("/[school]", "layout");
  return { ok: true, notice };
}

/** Emails each family its child's place, once the published list is up (from its day). */
export async function emailListFamilies(slug: string, listId: string): Promise<NoticeResult> {
  if (!isUuid(listId)) return { ok: false, error: words.gone };
  const g = await gate(slug);
  if (!g.ok) return g;
  const { data: started, error } = await g.actor.supabase.rpc("start_entry_list_notice", { p_list_id: listId });
  if (error) return refusal(error, "start the email");
  if (!started) return { ok: true, notice: "done" };
  const notice = await sendFamilies(g.actor, listId);
  revalidatePath("/[school]", "layout");
  return { ok: true, notice };
}

/** After publishing: the email, if the list is up today; otherwise it waits for the day. */
async function emailFamilies(actor: StaffActor, listId: string): Promise<{ sent: number; failed: number } | "waiting" | "done"> {
  const { data: started, error } = await actor.supabase.rpc("start_entry_list_notice", { p_list_id: listId });
  if (error) {
    if (error.hint !== "entry_list_not_public") console.error("[entry-lists] couldn't start the families' email (the list is published):", error);
    return "waiting";
  }
  return started ? sendFamilies(actor, listId) : "done";
}

const childNameOf = (a: { first_name: string; last_name: string | null }) => [a.first_name, a.last_name].filter(Boolean).join(" ");

/**
 * One email per family address (twins together), each with its children's
 * places and points; then the counts are recorded. A family with no sign-in
 * email counts as not emailed, for the office to tell another way.
 */
async function sendFamilies(actor: StaffActor, listId: string): Promise<{ sent: number; failed: number }> {
  const { supabase } = actor;
  let sent = 0;
  let failed = 0;
  try {
    const list = await supabase.from("entry_lists").select("scheme_id, class_level_id, round").eq("id", listId).single();
    if (list.error) throw list.error;
    const [scheme, steps, klass, school, criteria, kinds, entries] = await Promise.all([
      supabase.from("entry_schemes").select("academic_sessions!inner(name)").eq("id", list.data.scheme_id).single(),
      supabase.from("entry_scheme_steps").select("step, starts_on, ends_on").eq("scheme_id", list.data.scheme_id),
      supabase.from("class_levels").select("name").eq("id", list.data.class_level_id).single(),
      supabase.from("schools").select("name").eq("id", actor.schoolId).single(),
      supabase.from("entry_criteria").select("kind").eq("scheme_id", list.data.scheme_id),
      readCriterionKinds(supabase),
      supabase.from("entry_list_entries").select("application_id, seat_group, points, breakdown, outcome, place").eq("list_id", listId),
    ]);
    if (scheme.error || steps.error || klass.error || school.error || criteria.error || entries.error) throw new Error("couldn't read the list's school, Class, scheme or children");
    const appIds = entries.data.map((e) => e.application_id);
    const [apps, people] = await Promise.all([
      appIds.length ? supabase.from("admission_applications").select("id, reference, first_name, last_name").in("id", appIds) : Promise.resolve({ data: [], error: null }),
      appIds.length
        ? supabase.from("admission_application_people").select("application_id, full_name, email").in("application_id", appIds).eq("for_sign_in", true)
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (apps.error || people.error) throw new Error("couldn't read the children or their families");
    const known = new Set((criteria.data ?? []).map((c) => c.kind));
    const label = (kind: string) => copy.columns[kind] ?? kinds.find((k) => k.code === kind)?.label ?? kind;
    const round = list.data.round as Round;
    // The questions about this list: the first and the second have their windows; the later one none.
    const queryDays = steps.data.find((s) => s.step === (round === "first" ? "first_queries" : round === "second" ? "second_queries" : ""));
    const queries = queryDays ? { from: queryDays.starts_on, until: queryDays.ends_on } : null;
    const listOn = steps.data.find((s) => s.step === ROUND_STEP[round])?.starts_on ?? "";
    // The day before the next list (step 21a): a family offered a seat completes the admission by then.
    const admitBy = listOn ? offerDeadline(steps.data, listOn) : null;
    // The next list's day, or none when this is the last (step 21b).
    const nextListOn =
      ROUNDS.slice(ROUNDS.indexOf(round) + 1)
        .map((r) => steps.data.find((s) => s.step === ROUND_STEP[r])?.starts_on)
        .find((d): d is string => Boolean(d)) ?? null;

    const byEmail = new Map<string, { parent: string; children: ListNoticeInput["children"] }>();
    for (const e of entries.data) {
      const app = (apps.data ?? []).find((a) => a.id === e.application_id);
      const person = (people.data ?? []).find((p) => p.application_id === e.application_id);
      // A published list has no draw left, so every child is offered or waiting.
      if (!app || !person?.email || (e.outcome !== "offered" && e.outcome !== "waiting")) {
        failed += 1;
        continue;
      }
      const email = person.email.toLowerCase();
      const family = byEmail.get(email) ?? { parent: person.full_name, children: [] };
      const claims = Array.isArray(e.breakdown) ? (e.breakdown as { kind: string; points: number }[]) : [];
      family.children.push({
        name: childNameOf(app),
        reference: app.reference,
        place: e.outcome === "offered" ? { kind: "offered" } : { kind: "waiting", place: e.place ?? 0 },
        seats: copy.groupPhrase(e.seat_group as ListGroup),
        points: e.points,
        breakdown: claims.filter((c) => known.has(c.kind)).map((c) => ({ label: label(c.kind), points: c.points })),
      });
      byEmail.set(email, family);
    }
    for (const [to, family] of byEmail) {
      const result = await sendListNotice({
        to,
        round,
        nextListOn,
        parentName: family.parent,
        children: family.children,
        school: school.data.name,
        className: klass.data.name,
        sessionName: (scheme.data.academic_sessions as unknown as { name: string }).name,
        queries,
        admitBy,
      });
      if (result.ok) sent += 1;
      else failed += 1;
    }
  } catch (err) {
    console.error("[entry-lists] the families' email failed (the list is published):", err);
    failed += 1;
  }
  const { error } = await supabase.rpc("note_entry_list_notice", { p_list_id: listId, p_sent: sent, p_failed: failed });
  if (error) console.error("[entry-lists] couldn't record the families' email:", error);
  return { sent, failed };
}

/** Confirms two to four applications as twins (or triplets). */
export async function confirmTwins(slug: string, applicationIds: string[]): Promise<ListResult> {
  if (applicationIds.length < 2 || applicationIds.length > 4 || !applicationIds.every(isUuid)) return { ok: false, error: words.twinsInvalid };
  const g = await gate(slug);
  if (!g.ok) return g;
  const { error } = await g.actor.supabase.rpc("confirm_entry_twins", { p_application_ids: applicationIds });
  if (error) return refusal(error, "confirm twins");
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

/** Undoes a set of twins, while their Class's list is not published. */
export async function separateTwins(slug: string, twinSet: string): Promise<ListResult> {
  if (!isUuid(twinSet)) return { ok: false, error: words.twinsInvalid };
  const g = await gate(slug);
  if (!g.ok) return g;
  const { error } = await g.actor.supabase.rpc("separate_entry_twins", { p_twin_set: twinSet });
  if (error) return refusal(error, "separate twins");
  revalidatePath("/[school]", "layout");
  return { ok: true };
}
