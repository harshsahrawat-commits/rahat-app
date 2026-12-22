"use server";

/**
 * School set-up: the school's Classes and each session's Sections
 * (docs/school-architecture.md, part 5). The admin adds the usual list in one
 * click or a Class by hand, renames and reorders them, removes one made by
 * mistake, and gives each Class its Sections for a session: several Classes
 * at once, or one at a time.
 *
 * Every action checks what it was given, re-checks who is asking (gateAdmin:
 * signed in, and the admin of the school in the address), then writes through
 * the admin's own Supabase session, so row-level security and the migration's
 * triggers still decide (20260922180000). The checks here come first only so
 * a refusal can name what it clashes with ("There is already a Section called
 * IV-B in 2026-27"); the database checks the same rules again and has the
 * last word. A form runs the same pure checks (admin/classes/helpers.ts)
 * before it sends anything, in the school's own words; the words below are
 * the school's too wherever the database has been asked anything.
 *
 * NOTHING IS LOST (issue #73). A Class or a session that has Sections cannot
 * be deleted (the database's foreign keys RESTRICT), so removing a Class is
 * offered only when it has none; the subjects set for a Class go with it,
 * because they are set-up, not records.
 */

import { revalidatePath } from "next/cache";
import { gateAdmin } from "@/app/[school]/admin/action-gate";
import { classesCopy, type ClassesCopy } from "@/app/[school]/admin/classes/copy";
import { todayInIndia } from "@/lib/attendance/register";
import { formatDate } from "@/lib/dates";
import {
  checkClassFields,
  checkSectionFields,
  checkSectionNameList,
  isWholeOrder,
  orderWithNew,
  placementFrom,
  renumber,
  type ClassFieldsCheck,
  type SectionFieldsCheck,
  type SectionNames,
} from "@/app/[school]/admin/classes/helpers";
import { ADMIN_COPY } from "@/app/[school]/admin/copy";
import { recordEvent } from "@/lib/events";
import type { AdminActor } from "@/lib/school/admin-action";
import { sectionLabel } from "@/lib/school/labels";
import { setupErrorKind } from "@/lib/school/setup-errors";
import type { SetupResult } from "@/lib/school/setup-result";
import { NUMBER_STYLES, usualClasses, type NumberStyle } from "@/lib/school/usual-classes";
import { cleanOptionalName, sameName } from "@/lib/school/validate";
import { readSchoolSettings } from "@/lib/settings/read";
import { CLASS_WORDS, type ClassWord } from "@/lib/settings/registry";
import { DEFAULT_TERMS, termsFor } from "@/lib/terms";
import { FIELD_LIMITS, tooLong } from "@/lib/text-input";

export type UsualClassesInput = { word: string; style: string; fromIndex: number; toIndex: number };
/** `level` is undefined until the admin chooses a year; null is "None of these". */
export type ClassInput = { name: string; shortName: string; level: number | null | undefined };
/** `after`: "start", "end", or the id of the Class to put it after. */
export type NewClassInput = ClassInput & { after: string };
/** `name` null: the Class's one Section with no name. */
export type SectionInput = { name: string | null; capacity: number | null };
/** `nameForUnnamed`: when the Class's only Section has no name, the name it gets first. */
export type NewSectionInput = SectionInput & { nameForUnnamed?: string | null };

type Refusal = Extract<SetupResult, { ok: false }>;
type DbError = { code?: string; message?: string; hint?: string };
type ClassRow = { id: string; name: string; short_name: string; sort_order: number };

/** For refusals given before the database is asked anything (a form checks the same first, in the school's words). */
const copy = classesCopy(DEFAULT_TERMS);

/** The words in the school's own terms, for refusals that name a Class or a Section. */
async function wordsFor(actor: AdminActor): Promise<ClassesCopy> {
  try {
    return classesCopy(termsFor(await readSchoolSettings(actor.supabase, actor.schoolId)));
  } catch {
    return copy;
  }
}

function failed(where: string, error: unknown): Refusal {
  console.error(`[setup-classes] ${where} failed:`, error);
  return { ok: false, error: ADMIN_COPY.refusals.tryAgain };
}

/** Redraws the school's pages, so every screen shows the change. */
function redraw() {
  revalidatePath("/[school]", "layout");
}

// ─── checks in words ─────────────────────────────────────────────────────────

function classFieldsRefusal(words: ClassesCopy, check: Extract<ClassFieldsCheck, { ok: false }>): Refusal {
  return { ok: false, error: words.refusal.classFields(check.reason), field: check.field };
}

function sectionFieldsRefusal(words: ClassesCopy, check: Extract<SectionFieldsCheck, { ok: false }>): Refusal {
  return { ok: false, error: words.refusal.sectionFields(check.reason), field: check.field };
}

function namesRefusal(words: ClassesCopy, check: Extract<SectionNames, { ok: false }>): Refusal {
  return { ok: false, error: words.refusal.names(check), field: "name" };
}

// ─── reading ─────────────────────────────────────────────────────────────────

/** The school's Classes in its order. */
async function readClasses(actor: AdminActor): Promise<ClassRow[] | null> {
  const { data, error } = await actor.supabase
    .from("class_levels")
    .select("id, name, short_name, sort_order")
    .eq("school_id", actor.schoolId)
    .order("sort_order")
    .order("name");
  if (error) {
    console.error("[setup-classes] class read failed:", error);
    return null;
  }
  return (data ?? []) as ClassRow[];
}

/** Another Class with the same name or short name, in words, or null. */
function classTwin(words: ClassesCopy, rows: readonly ClassRow[], name: string, shortName: string, exceptId: string | null): Refusal | null {
  const others = rows.filter((r) => r.id !== exceptId);
  const twin = others.find((r) => sameName(r.name, name));
  if (twin) return { ok: false, error: words.errors.nameTaken(twin.name), field: "name" };
  const shortTwin = others.find((r) => sameName(r.short_name, shortName));
  if (shortTwin) return { ok: false, error: words.errors.shortTaken(shortTwin.short_name, shortTwin.name), field: "shortName" };
  return null;
}

/** The database's refusal of a Class change, in words. */
function classRefusal(error: DbError, words: ClassesCopy, name: string, shortName: string): Refusal {
  const message = error.message ?? "";
  switch (setupErrorKind(error)) {
    case "duplicate":
      // Two unique indexes; the message names the one that refused.
      return message.includes("class_levels_short_name_uq")
        ? { ok: false, error: words.errors.shortTakenUnknown(shortName), field: "shortName" }
        : { ok: false, error: words.errors.nameTaken(name), field: "name" };
    case "invalid":
      if (message.includes("class_levels_short_name_check")) return { ok: false, error: words.errors.shortTooLong, field: "shortName" };
      if (message.includes("class_levels_name_check")) return { ok: false, error: words.errors.nameTooLong, field: "name" };
      if (message.includes("class_levels_standard_level_check")) return { ok: false, error: words.errors.levelMissing, field: "level" };
      return failed("class write", error);
    case "not_admin":
      return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
    default:
      return failed("class write", error);
  }
}

/**
 * Numbers the school's Classes 1, 2, 3 … in `order`, writing only the rows
 * whose number changes. Returns how many writes failed.
 */
async function writeOrder(actor: AdminActor, rows: readonly { id: string; sort_order: number }[], order: readonly string[]) {
  const changes = renumber(rows, order);
  const results = await Promise.all(
    changes.map((c) =>
      actor.supabase
        .from("class_levels")
        .update({ sort_order: c.sort_order })
        .eq("id", c.id)
        .eq("school_id", actor.schoolId)
        .select("id"),
    ),
  );
  const errors = results.map((r) => r.error).filter(Boolean);
  if (errors.length) console.error("[setup-classes] renumber failed:", errors);
  return { failures: errors.length, writes: changes.length };
}

// ─── the usual list ──────────────────────────────────────────────────────────

/** How many Classes the usual list has (Nursery to XII). */
const USUAL_COUNT = usualClasses("Class", "roman").length;

/**
 * Adds the usual list, Nursery to Class XII (or the part of it from
 * `fromIndex` to `toIndex`), written with the chosen word and numbers. A
 * school that has already added a Class of its own keeps the shortcut: the
 * ones it already has, by name or by short name, are left alone and the rest
 * are added after them. When the chosen word is not the school's word for
 * Class, it becomes the school's word (the page says so), before the Classes
 * are added, so a refusal leaves nothing half-done that the admin did not ask
 * for.
 */
export type UsualClassesResult =
  | { ok: true; added: number; /** Those the school already had, by name. */ skipped: string[] }
  | Extract<SetupResult, { ok: false }>;

export async function addUsualClasses(slug: string, input: UsualClassesInput): Promise<UsualClassesResult> {
  const { word, style, fromIndex, toIndex } = input ?? ({} as UsualClassesInput);
  const inRange = (n: unknown) => Number.isInteger(n) && (n as number) >= 0 && (n as number) < USUAL_COUNT;
  if (
    !(CLASS_WORDS as readonly string[]).includes(word) ||
    !(NUMBER_STYLES as readonly string[]).includes(style) ||
    !inRange(fromIndex) ||
    !inRange(toIndex) ||
    fromIndex > toIndex
  ) {
    return { ok: false, error: copy.errors.usualOptions };
  }
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const existing = await actor.supabase
    .from("class_levels")
    .select("name, short_name, sort_order")
    .eq("school_id", actor.schoolId);
  if (existing.error) return failed("class read", existing.error);
  const already = existing.data ?? [];

  let saveWord = false;
  try {
    saveWord = (await readSchoolSettings(actor.supabase, actor.schoolId)).termForClass !== word;
  } catch (error) {
    return failed("settings read", error);
  }
  if (saveWord) {
    const { error } = await actor.supabase
      .from("school_settings")
      .upsert({ school_id: actor.schoolId, key: "term_for_class", value: word }, { onConflict: "school_id,key" });
    if (error) {
      if (setupErrorKind(error) === "not_admin") return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
      return failed("setting write", error);
    }
    await recordEvent(actor.supabase, {
      schoolId: actor.schoolId,
      actorId: actor.staffId,
      entityType: "school_setting",
      action: "school_setting.updated",
      payload: { key: "term_for_class", value: word },
    });
  }

  const chosen = usualClasses(word as ClassWord, style as NumberStyle).slice(fromIndex, toIndex + 1);
  // Leave alone what the school already has, by either of its unique names.
  const taken = (value: string) =>
    already.some((e) => sameName(e.name, value) || sameName(e.short_name, value));
  const toAdd = chosen.filter((c) => !taken(c.name) && !taken(c.shortName));
  const skipped = chosen.filter((c) => !toAdd.includes(c)).map((c) => c.name);
  if (toAdd.length === 0) {
    if (saveWord) redraw();
    return { ok: false, error: (await wordsFor(actor)).errors.alreadyHasClasses };
  }
  const nextOrder = already.reduce((max, e) => Math.max(max, e.sort_order), 0) + 1;
  const rows = toAdd.map((c, i) => ({
    school_id: actor.schoolId,
    name: c.name,
    short_name: c.shortName,
    standard_level: c.standardLevel,
    sort_order: nextOrder + i,
  }));
  const { data, error } = await actor.supabase.from("class_levels").insert(rows).select("id");
  if (error || !data) {
    // The word, if it changed, is saved: redraw so the page says it.
    if (saveWord) redraw();
    if (!error) return failed("class insert", "no rows");
    const kind = setupErrorKind(error);
    if (kind === "duplicate") return { ok: false, error: (await wordsFor(actor)).errors.alreadyHasClasses };
    if (kind === "not_admin") return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
    return failed("class insert", error);
  }

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "class_level",
    action: "class_level.created",
    payload: { usual_list: true, style, names: toAdd.map((c) => c.name), skipped },
  });
  redraw();
  return { ok: true, added: toAdd.length, skipped };
}

// ─── one Class ───────────────────────────────────────────────────────────────

/** Adds one Class by hand, at the place the admin chose, and renumbers the rest around it. */
export async function addClass(slug: string, input: NewClassInput): Promise<SetupResult> {
  const checked = checkClassFields(input);
  if (!checked.ok) return classFieldsRefusal(copy, checked);
  if (typeof input.after !== "string" || input.after === "") return { ok: false, error: copy.errors.placeGone };
  const placement = placementFrom(input.after);
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const rows = await readClasses(actor);
  if (!rows) return { ok: false, error: ADMIN_COPY.refusals.tryAgain };
  const words = await wordsFor(actor);
  const twin = classTwin(words, rows, checked.name, checked.shortName, null);
  if (twin) return twin;

  // Where it goes, worked out with a stand-in id before the row exists.
  const ids = rows.map((r) => r.id);
  const planned = orderWithNew(ids, "", placement);
  if (!planned) return { ok: false, error: words.errors.placeGone };
  const sortOrder = planned.indexOf("") + 1;

  const { data, error } = await actor.supabase
    .from("class_levels")
    .insert({
      school_id: actor.schoolId,
      name: checked.name,
      short_name: checked.shortName,
      standard_level: checked.level,
      sort_order: sortOrder,
    })
    .select("id")
    .single();
  if (error || !data) return error ? classRefusal(error, words, checked.name, checked.shortName) : failed("class insert", "no row");

  const order = planned.map((id) => (id === "" ? data.id : id));
  const { failures } = await writeOrder(actor, [...rows, { id: data.id, sort_order: sortOrder }], order);

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "class_level",
    entityId: data.id,
    action: "class_level.created",
    payload: { name: checked.name, short_name: checked.shortName, standard_level: checked.level, sort_order: sortOrder },
  });
  redraw();
  // The Class is there either way; say so if its place could not be kept.
  if (failures > 0) return { ok: false, error: words.errors.notPlaced(checked.name) };
  return { ok: true, id: data.id };
}

/** Changes a Class's name, short name or year. Its place and its Sections stay. */
export async function updateClass(slug: string, classId: string, input: ClassInput): Promise<SetupResult> {
  const checked = checkClassFields(input);
  if (!checked.ok) return classFieldsRefusal(copy, checked);
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const rows = await readClasses(actor);
  if (!rows) return { ok: false, error: ADMIN_COPY.refusals.tryAgain };
  const words = await wordsFor(actor);
  if (!rows.some((r) => r.id === classId)) return { ok: false, error: words.errors.gone };
  const twin = classTwin(words, rows, checked.name, checked.shortName, classId);
  if (twin) return twin;

  const { data, error } = await actor.supabase
    .from("class_levels")
    .update({ name: checked.name, short_name: checked.shortName, standard_level: checked.level })
    .eq("id", classId)
    .eq("school_id", actor.schoolId)
    .select("id");
  if (error) return classRefusal(error, words, checked.name, checked.shortName);
  if (!data || data.length === 0) return { ok: false, error: words.errors.gone };

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "class_level",
    entityId: classId,
    action: "class_level.updated",
    payload: { name: checked.name, short_name: checked.shortName, standard_level: checked.level },
  });
  redraw();
  return { ok: true, id: classId };
}

/**
 * Saves a whole new order of the school's Classes, as the admin arranged it
 * and saw it on the page (by dragging, the arrows, or the usual order), in
 * one press (issue #129). `order` must hold every Class of the school once: a
 * Class added or removed in another tab since the page was drawn means the
 * admin was not looking at the list as it is, so nothing is written and the
 * page redraws.
 *
 * The Classes are still numbered one row at a time, so a dropped connection
 * can leave the order part-way; the admin is told, and saving again finishes
 * it. Making it all-or-nothing needs a database function (issue #122).
 */
export async function saveClassOrder(slug: string, order: readonly string[]): Promise<SetupResult> {
  if (!Array.isArray(order) || order.length === 0) return { ok: false, error: copy.errors.usualOptions };
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const rows = await readClasses(actor);
  if (!rows) return { ok: false, error: ADMIN_COPY.refusals.tryAgain };
  if (!isWholeOrder(rows.map((r) => r.id), order)) {
    redraw();
    return { ok: false, error: (await wordsFor(actor)).errors.listChanged };
  }

  const { failures, writes } = await writeOrder(actor, rows, order);
  // Already in this order (saved from another tab, say): redraw so the page shows it.
  if (writes === 0) {
    redraw();
    return { ok: true };
  }
  if (failures > 0) {
    // Nothing written: an ordinary failure. Some written: the order is part-way.
    if (failures === writes) return { ok: false, error: ADMIN_COPY.refusals.tryAgain };
    redraw();
    return { ok: false, error: (await wordsFor(actor)).errors.orderNotSaved };
  }

  const names = new Map(rows.map((r) => [r.id, r.name]));
  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "class_level",
    action: "class_level.reordered",
    payload: { order: order.map((id) => names.get(id) ?? id), renumbered: writes },
  });
  redraw();
  return { ok: true };
}

/**
 * Removes a Class that has no Sections in any session, with the subjects set
 * for it. One that has Sections is refused here and by the database.
 */
export async function removeClass(slug: string, classId: string): Promise<SetupResult> {
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const klass = await actor.supabase
    .from("class_levels")
    .select("id, name")
    .eq("id", classId)
    .eq("school_id", actor.schoolId)
    .maybeSingle();
  if (klass.error) return failed("class read", klass.error);
  if (!klass.data) return { ok: false, error: (await wordsFor(actor)).errors.gone };
  const name = klass.data.name;

  const held = await actor.supabase
    .from("sections")
    .select("id")
    .eq("class_level_id", classId)
    .eq("school_id", actor.schoolId)
    .limit(1);
  if (held.error) return failed("section read", held.error);
  if ((held.data ?? []).length > 0) return { ok: false, error: (await wordsFor(actor)).errors.hasSections(name) };

  // A job or ability that names the Class keeps naming it after the Class has
  // gone, and the database then refuses to give it a last day (#1589). A job is
  // ended first, also one with a last day ahead, which can still be moved
  // earlier (#647). An ability's last day is fixed, so a dated one is waited out.
  const today = todayInIndia();
  for (const table of ["responsibility_assignments", "staff_abilities"] as const) {
    const named = await actor.supabase
      .from(table)
      .select("staff_id, valid_to")
      .eq("school_id", actor.schoolId)
      .contains("class_level_ids", [classId])
      .or(`valid_to.is.null,valid_to.gt.${today}`)
      .order("valid_to", { ascending: false, nullsFirst: true })
      .limit(1);
    if (named.error) return failed(`${table} read`, named.error);
    const holder = named.data?.[0];
    if (!holder) continue;
    const person = await actor.supabase.from("staff").select("full_name, email").eq("id", holder.staff_id).eq("school_id", actor.schoolId).maybeSingle();
    if (person.error) return failed("staff read", person.error);
    const who = person.data?.full_name ?? person.data?.email ?? "Someone";
    const { errors } = await wordsFor(actor);
    if (table === "responsibility_assignments") return { ok: false, error: errors.hasJob(who, name) };
    return { ok: false, error: holder.valid_to ? errors.abilityUntil(who, name, formatDate(holder.valid_to)) : errors.hasAbility(who, name) };
  }

  const { data, error } = await actor.supabase
    .from("class_levels")
    .delete()
    .eq("id", classId)
    .eq("school_id", actor.schoolId)
    .select("id, name");
  if (error) {
    const kind = setupErrorKind(error);
    // A Section added a moment ago holds it (the foreign key RESTRICTs), or
    // parents' applications do (docs/admissions.md, step 3).
    if (kind === "in_use") {
      const words = await wordsFor(actor);
      return {
        ok: false,
        error: error.message?.includes("admission_applications")
          ? words.errors.hasApplications(name)
          : error.message?.includes("responsibility_assignments")
            ? words.errors.hadJob(name)
            : words.errors.hasSections(name),
      };
    }
    if (kind === "not_admin") return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
    return failed("class delete", error);
  }
  if (!data || data.length === 0) return { ok: false, error: (await wordsFor(actor)).errors.gone };

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "class_level",
    entityId: classId,
    action: "class_level.removed",
    payload: { name: data[0]!.name },
  });
  redraw();
  return { ok: true };
}

// ─── Sections ────────────────────────────────────────────────────────────────

type SectionContext = {
  session: { id: string; name: string };
  klass: { id: string; name: string; short_name: string };
  /** The Class's Sections in the session. */
  siblings: { id: string; name: string | null }[];
};

/** A session, a Class, and the Class's Sections in that session; or why not. */
async function sectionContext(
  actor: AdminActor,
  words: ClassesCopy,
  sessionId: string,
  classId: string,
): Promise<SectionContext | Refusal> {
  const [session, klass, siblings] = await Promise.all([
    actor.supabase.from("academic_sessions").select("id, name").eq("id", sessionId).eq("school_id", actor.schoolId).maybeSingle(),
    actor.supabase
      .from("class_levels")
      .select("id, name, short_name")
      .eq("id", classId)
      .eq("school_id", actor.schoolId)
      .maybeSingle(),
    actor.supabase
      .from("sections")
      .select("id, name")
      .eq("school_id", actor.schoolId)
      .eq("session_id", sessionId)
      .eq("class_level_id", classId),
  ]);
  if (session.error) return failed("session read", session.error);
  if (klass.error) return failed("class read", klass.error);
  if (siblings.error) return failed("section read", siblings.error);
  if (!session.data) return { ok: false, error: words.errors.sessionGone };
  if (!klass.data) return { ok: false, error: words.errors.gone };
  return {
    session: session.data,
    klass: klass.data,
    siblings: (siblings.data ?? []) as SectionContext["siblings"],
  };
}

function labelOf(klass: { name: string; short_name: string }, name: string | null): string {
  return sectionLabel({ name: klass.name, shortName: klass.short_name }, name);
}

/** The database's refusal of a Section change, in words. */
function sectionRefusal(
  error: DbError,
  words: ClassesCopy,
  at: { className: string; sessionName: string; label?: string },
): Refusal {
  const message = error.message ?? "";
  switch (setupErrorKind(error)) {
    case "duplicate":
      return {
        ok: false,
        error: at.label ? words.errors.sectionTaken(at.label, at.sessionName) : words.errors.sectionsTaken(at.sessionName),
        field: "name",
      };
    case "unnamed_beside_named":
      return { ok: false, error: words.errors.unnamedBesideNamed(at.className), field: "name" };
    case "name_unnamed_first":
      return { ok: false, error: words.errors.nameUnnamedFirst(at.className) };
    case "section_moves":
      return { ok: false, error: words.errors.sectionMoves };
    case "in_use":
      // On an insert, the session or the Class has just gone.
      return { ok: false, error: words.errors.classesGone };
    case "invalid":
      if (message.includes("sections_capacity_check")) return { ok: false, error: words.errors.capacityInvalid, field: "capacity" };
      if (message.includes("sections_name_check")) return { ok: false, error: words.errors.sectionNameTooLongOne, field: "name" };
      return failed("section write", error);
    case "not_admin":
      return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
    default:
      return failed("section write", error);
  }
}

/**
 * Gives several Classes the same Sections in one session: "A, B, C" for each,
 * or one Section with no name each. Only for Classes with no Sections in that
 * session yet (the page lists only those); all are added in one statement,
 * so either every one is added or none is.
 */
export async function addSectionsToClasses(
  slug: string,
  sessionId: string,
  classIds: string[],
  names: string[],
): Promise<SetupResult> {
  const list = checkSectionNameList(Array.isArray(names) ? names : []);
  if (!list.ok) return namesRefusal(copy, list);
  const ids = [...new Set((Array.isArray(classIds) ? classIds : []).filter((id) => typeof id === "string" && id))];
  if (ids.length === 0) return { ok: false, error: copy.errors.noneTicked };
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;
  const words = await wordsFor(actor);

  const [session, klasses, existing] = await Promise.all([
    actor.supabase.from("academic_sessions").select("id, name").eq("id", sessionId).eq("school_id", actor.schoolId).maybeSingle(),
    actor.supabase.from("class_levels").select("id, name").eq("school_id", actor.schoolId).in("id", ids),
    actor.supabase
      .from("sections")
      .select("class_level_id")
      .eq("school_id", actor.schoolId)
      .eq("session_id", sessionId)
      .in("class_level_id", ids),
  ]);
  if (session.error) return failed("session read", session.error);
  if (klasses.error) return failed("class read", klasses.error);
  if (existing.error) return failed("section read", existing.error);
  if (!session.data) return { ok: false, error: words.errors.sessionGone };
  const found = (klasses.data ?? []) as { id: string; name: string }[];
  if (found.length !== ids.length) return { ok: false, error: words.errors.classesGone };
  const taken = ((existing.data ?? []) as { class_level_id: string }[])[0];
  if (taken) {
    const name = found.find((k) => k.id === taken.class_level_id)?.name ?? "";
    return { ok: false, error: words.errors.alreadyHasSections(name, session.data.name) };
  }

  const each: (string | null)[] = list.names.length > 0 ? list.names : [null];
  const rows = ids.flatMap((classId) =>
    each.map((name) => ({ school_id: actor.schoolId, session_id: sessionId, class_level_id: classId, name })),
  );
  const { data, error } = await actor.supabase.from("sections").insert(rows).select("id");
  if (error) return sectionRefusal(error, words, { className: found[0]!.name, sessionName: session.data.name });
  if (!data) return failed("section insert", "no rows");

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "section",
    action: "section.created",
    payload: { session_id: sessionId, class_level_ids: ids, names: list.names, count: rows.length },
  });
  redraw();
  return { ok: true };
}

/**
 * Adds one Section to a Class in a session. When the Class's only Section has
 * no name ("Class IV") and this one has a name, the first is named before
 * this is added (the database allows an unnamed Section only when it is the
 * only one), so the admin never has to remove and re-add it.
 */
export async function addSection(
  slug: string,
  sessionId: string,
  classId: string,
  input: NewSectionInput,
): Promise<SetupResult> {
  const checked = checkSectionFields(input);
  if (!checked.ok) return sectionFieldsRefusal(copy, checked);
  const forUnnamed = cleanOptionalName(input.nameForUnnamed);
  if (forUnnamed !== null && tooLong(forUnnamed, FIELD_LIMITS.sectionName)) {
    return { ok: false, error: copy.errors.sectionNameTooLongOne };
  }
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;
  const words = await wordsFor(actor);

  const ctx = await sectionContext(actor, words, sessionId, classId);
  if ("ok" in ctx) return ctx;
  const { session, klass, siblings } = ctx;
  const name = checked.name;
  const unnamed = siblings.find((s) => s.name === null);
  const named = siblings.filter((s) => s.name !== null);

  let renamed: string | null = null;
  if (name === null) {
    if (unnamed) return { ok: false, error: words.errors.unnamedTwice(klass.name, session.name), field: "name" };
    if (named.length > 0) return { ok: false, error: words.errors.unnamedBesideNamed(klass.name), field: "name" };
  } else {
    const twin = named.find((s) => sameName(s.name, name));
    if (twin) return { ok: false, error: words.errors.sectionTaken(labelOf(klass, twin.name), session.name), field: "name" };
    if (unnamed) {
      if (forUnnamed === null) return { ok: false, error: words.errors.nameUnnamedFirst(klass.name) };
      if (sameName(forUnnamed, name)) return { ok: false, error: words.errors.sameTwoNames };
      const rename = await actor.supabase
        .from("sections")
        .update({ name: forUnnamed })
        .eq("id", unnamed.id)
        .eq("school_id", actor.schoolId)
        .select("id");
      if (rename.error) {
        return sectionRefusal(rename.error, words, {
          className: klass.name,
          sessionName: session.name,
          label: labelOf(klass, forUnnamed),
        });
      }
      if (!rename.data || rename.data.length === 0) return { ok: false, error: words.errors.sectionGone };
      renamed = forUnnamed;
      await recordEvent(actor.supabase, {
        schoolId: actor.schoolId,
        actorId: actor.staffId,
        entityType: "section",
        entityId: unnamed.id,
        action: "section.updated",
        payload: { name: forUnnamed },
      });
    }
  }

  const { data, error } = await actor.supabase
    .from("sections")
    .insert({
      school_id: actor.schoolId,
      session_id: sessionId,
      class_level_id: classId,
      name,
      capacity: input.capacity,
    })
    .select("id")
    .single();
  if (error || !data) {
    // A first Section that was just named stays named: redraw so the page shows it.
    if (renamed !== null) redraw();
    if (!error) return failed("section insert", "no row");
    return sectionRefusal(error, words, {
      className: klass.name,
      sessionName: session.name,
      label: name === null ? undefined : labelOf(klass, name),
    });
  }

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "section",
    entityId: data.id,
    action: "section.created",
    payload: { session_id: sessionId, class_level_id: classId, name, capacity: input.capacity },
  });
  redraw();
  return { ok: true, id: data.id };
}

/** Renames a Section, or changes its capacity. It stays in its Class and session. */
export async function updateSection(slug: string, sectionId: string, input: SectionInput): Promise<SetupResult> {
  const checked = checkSectionFields(input);
  if (!checked.ok) return sectionFieldsRefusal(copy, checked);
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;
  const words = await wordsFor(actor);

  const section = await actor.supabase
    .from("sections")
    .select("id, session_id, class_level_id")
    .eq("id", sectionId)
    .eq("school_id", actor.schoolId)
    .maybeSingle();
  if (section.error) return failed("section read", section.error);
  if (!section.data) return { ok: false, error: words.errors.sectionGone };

  const ctx = await sectionContext(actor, words, section.data.session_id, section.data.class_level_id);
  if ("ok" in ctx) return ctx;
  const { session, klass, siblings } = ctx;
  const name = checked.name;
  const others = siblings.filter((s) => s.id !== sectionId);
  if (name === null && others.length > 0) {
    return { ok: false, error: words.errors.unnamedBesideNamed(klass.name), field: "name" };
  }
  if (name !== null) {
    const twin = others.find((s) => s.name !== null && sameName(s.name, name));
    if (twin) return { ok: false, error: words.errors.sectionTaken(labelOf(klass, twin.name), session.name), field: "name" };
  }

  const { data, error } = await actor.supabase
    .from("sections")
    .update({ name, capacity: input.capacity })
    .eq("id", sectionId)
    .eq("school_id", actor.schoolId)
    .select("id");
  if (error) {
    return sectionRefusal(error, words, {
      className: klass.name,
      sessionName: session.name,
      label: name === null ? undefined : labelOf(klass, name),
    });
  }
  if (!data || data.length === 0) return { ok: false, error: words.errors.sectionGone };

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "section",
    entityId: sectionId,
    action: "section.updated",
    payload: { name, capacity: input.capacity },
  });
  redraw();
  return { ok: true, id: sectionId };
}

/**
 * Removes a Section. In step 3 nothing can be recorded in a Section yet; from
 * step 5, one that holds children's places or records is refused by the
 * database (RESTRICT), and the refusal is put into words here.
 */
export async function removeSection(slug: string, sectionId: string): Promise<SetupResult> {
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const { data, error } = await actor.supabase
    .from("sections")
    .delete()
    .eq("id", sectionId)
    .eq("school_id", actor.schoolId)
    .select("id, name, session_id, class_level_id");
  if (error) {
    const kind = setupErrorKind(error);
    if (kind === "not_admin") return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
    if (kind === "in_use") {
      const words = await wordsFor(actor);
      return { ok: false, error: words.errors.sectionInUse(await sectionLabelFor(actor, sectionId, words)) };
    }
    return failed("section delete", error);
  }
  if (!data || data.length === 0) return { ok: false, error: (await wordsFor(actor)).errors.sectionGone };

  const removed = data[0]!;
  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "section",
    entityId: sectionId,
    action: "section.removed",
    payload: { name: removed.name, session_id: removed.session_id, class_level_id: removed.class_level_id },
  });
  redraw();
  return { ok: true };
}

/** A Section's label for a refusal, read fresh; "This Section" if it cannot be read. */
async function sectionLabelFor(actor: AdminActor, sectionId: string, words: ClassesCopy): Promise<string> {
  const fallback = words.errors.thisSection;
  const section = await actor.supabase
    .from("sections")
    .select("name, class_level_id")
    .eq("id", sectionId)
    .eq("school_id", actor.schoolId)
    .maybeSingle();
  if (section.error || !section.data) return fallback;
  const klass = await actor.supabase
    .from("class_levels")
    .select("name, short_name")
    .eq("id", section.data.class_level_id)
    .eq("school_id", actor.schoolId)
    .maybeSingle();
  if (klass.error || !klass.data) return fallback;
  return labelOf(klass.data, section.data.name);
}
