"use server";

/**
 * School set-up: abilities for one person (#64, #225). Beyond what their kind
 * of account gives, the admin can give one person an ability ("sees every
 * child's health information", for a medical-room teacher) or take one away
 * that their kind gives, for the whole school, some Classes or one Section,
 * from a date the admin picks, today by default. An ability ends on a date;
 * nothing is deleted.
 *
 * In force from its start date: the access rule reads staff_abilities through
 * my_abilities() (migration 20261003180000). Every action re-checks the admin
 * (gateAdmin) and writes through the
 * admin's own session, so the table's rules and its guard
 * (migration 20261003120000) decide too: never the admin, never someone who
 * cannot sign in, only this school's Classes and Sections, and once recorded
 * only the end date changes: set once, then only
 * moved earlier while still ahead (#1977).
 */

import { revalidatePath } from "next/cache";
import { gateAdmin } from "@/app/[school]/admin/action-gate";
import { ADMIN_COPY } from "@/app/[school]/admin/copy";
import { staffCopy } from "@/app/[school]/admin/staff/copy";
import { todayInIndia } from "@/lib/attendance/register";
import { recordEvent } from "@/lib/events";
import { isWholeSchoolOnly, permission } from "@/lib/permissions/catalogue";
import { dayInWords } from "@/lib/school/dates";
import { departmentAccess, OFFICE_KEY, placeGives } from "@/lib/school/departments";
import { isUuid } from "@/lib/school/sessions";
import { setupErrorKind } from "@/lib/school/setup-errors";
import { endsAfterFilter } from "@/lib/school/still-running";
import type { SetupResult } from "@/lib/school/setup-result";
import { checkDay } from "@/lib/school/validate";
import { DEFAULT_TERMS } from "@/lib/terms";

const copy = staffCopy(DEFAULT_TERMS);

export type AbilityScope = "school" | "classes" | "section";

export type AbilityInput = {
  staffId: string;
  /** A code from lib/permissions/catalogue.ts, never an admin-only one or one whose feature is not built. */
  code: string;
  /** true: given beyond the kind. false: taken away from what the kind gives. */
  given: boolean;
  scope: AbilityScope;
  classLevelIds?: readonly string[] | null;
  sectionId?: string | null;
  /** The day it starts, "2026-10-03". */
  from: string;
};

type Refusal = { ok: false; error: string; field?: "staff" | "codes" | "classLevel" | "section" | "from" | "endsOn" };

function failed(where: string, error: unknown): Refusal {
  console.error(`[setup-abilities] ${where} failed:`, error);
  return { ok: false, error: ADMIN_COPY.refusals.tryAgain };
}

function abilityRefusal(error: { code?: string; message?: string; hint?: string }, where: string): Refusal {
  switch (setupErrorKind(error)) {
    case "ability_not_for_admin":
      return { ok: false, error: copy.abilities.errors.notForAdmin, field: "staff" };
    case "ability_no_sign_in":
      return { ok: false, error: copy.abilities.errors.noSignIn, field: "staff" };
    case "ability_class_unknown":
      return { ok: false, error: copy.errors.classesUnknown, field: "classLevel" };
    case "ability_session_over":
      // The school has started a later session since the page was opened.
      return { ok: false, error: copy.abilities.errors.sectionYearOver, field: "section" };
    case "ability_moves":
    case "ability_is_dated":
      return { ok: false, error: copy.abilities.errors.alreadyEnded };
    case "in_use":
      return { ok: false, error: copy.errors.gone };
    case "invalid":
      return { ok: false, error: copy.abilities.errors.invalid };
    case "not_admin":
      return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
    default:
      return failed(where, error);
  }
}

/** Codes a person can be given or have taken away: real features, never the admin's own two. */
function isAbilityCode(code: string): boolean {
  const p = permission(code);
  return p !== null && !("adminOnly" in p) && !("notBuilt" in p);
}

export async function recordAbility(slug: string, input: AbilityInput): Promise<SetupResult> {
  if (!isUuid(input?.staffId ?? "")) return { ok: false, error: copy.errors.staffRequired, field: "staff" };
  const code = String(input?.code ?? "").trim();
  if (!isAbilityCode(code)) return { ok: false, error: copy.abilities.errors.chooseAbility, field: "codes" };
  const scope = input?.scope;
  if (scope !== "school" && scope !== "classes" && scope !== "section") {
    return { ok: false, error: copy.abilities.errors.chooseWhere, field: "classLevel" };
  }
  // "Look after salaries" reaches every payslip, so it is the whole school's
  // or no one's (Permission.wholeSchool); the database refuses the rest too.
  if (scope !== "school" && isWholeSchoolOnly(code)) {
    return { ok: false, error: copy.abilities.errors.wholeSchoolOnly, field: "classLevel" };
  }
  const classLevelIds = [...new Set(input?.classLevelIds ?? [])];
  if (scope === "classes" && (classLevelIds.length === 0 || classLevelIds.some((id) => !isUuid(id)))) {
    return { ok: false, error: copy.abilities.errors.chooseClasses, field: "classLevel" };
  }
  const sectionId = input?.sectionId ?? null;
  if (scope === "section" && (!sectionId || !isUuid(sectionId))) {
    return { ok: false, error: copy.abilities.errors.chooseSection, field: "section" };
  }
  const from = checkDay(input?.from);
  if (!from.ok) return { ok: false, error: copy.errors.fromRequired, field: "from" };

  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  // Everyone in the Office admits children, whatever is taken away here (Harsh, 26 December 2026; my_abilities(),
  // migration 20261226120000), so a take-away that would do nothing is refused with what does stop them.
  // One dated before today is asked about today: the place may have begun after that day.
  if (input.given !== true && departmentAccess(OFFICE_KEY) === code) {
    const today = todayInIndia();
    const places = await actor.supabase
      .from("department_members")
      .select("valid_from, valid_to, carries_access, departments!inner(name, built_in_key, is_on), staff!inner(joined_on, left_on)")
      .eq("school_id", actor.schoolId)
      .eq("staff_id", input.staffId)
      .eq("departments.built_in_key", OFFICE_KEY);
    if (places.error) return failed("office place read", places.error);
    const office = (places.data ?? []).find((m) =>
      placeGives(
        {
          key: m.departments.built_in_key,
          isOn: m.departments.is_on,
          carriesAccess: m.carries_access,
          from: m.valid_from,
          to: m.valid_to,
          joinedOn: m.staff.joined_on,
          leftOn: m.staff.left_on,
        },
        code,
        from.day > today ? from.day : today,
      ),
    );
    if (office) return { ok: false, error: copy.abilities.errors.inOffice(office.departments.name), field: "codes" };
  }

  const { data, error } = await actor.supabase
    .from("staff_abilities")
    .insert({
      school_id: actor.schoolId,
      staff_id: input.staffId,
      code,
      given: input.given === true,
      scope,
      class_level_ids: scope === "classes" ? classLevelIds : null,
      section_id: scope === "section" ? sectionId : null,
      valid_from: from.day,
    })
    .select("id")
    .single();
  if (error) return abilityRefusal(error, "ability insert");

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "staff_ability",
    entityId: data.id,
    action: input.given ? "staff_ability.given" : "staff_ability.taken_away",
    payload: { staff_id: input.staffId, code, scope, valid_from: from.day },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: data.id };
}

export async function endAbility(slug: string, abilityId: string, on: string, only?: { onlyIfNoLastDay: true }): Promise<SetupResult> {
  if (!isUuid(abilityId)) return { ok: false, error: copy.errors.gone };
  const day = checkDay(on);
  if (!day.ok) return { ok: false, error: copy.errors.badDate, field: "endsOn" };

  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  // As for a job (#647): the end moves a last day earlier, never later. The
  // database refuses one already past, and a day before today on a dated one.
  const change = actor.supabase.from("staff_abilities").update({ valid_to: day.day }).eq("id", abilityId).eq("school_id", actor.schoolId);
  // A Rahat card was made for a permission with no last day: it never moves one set since.
  const { data, error } = await (only?.onlyIfNoLastDay ? change.is("valid_to", null) : change.or(endsAfterFilter(day.day))).select("id");

  /** Why the row as it now stands did not take the day. */
  const refused = async (): Promise<Refusal> => {
    const now = await actor.supabase.from("staff_abilities").select("valid_from, valid_to").eq("id", abilityId).eq("school_id", actor.schoolId).maybeSingle();
    if (now.error) return failed("ability read", now.error);
    const to = now.data?.valid_to ?? null;
    if (!to) return { ok: false, error: copy.errors.gone };
    const today = todayInIndia();
    if (to < today) return { ok: false, error: copy.abilities.errors.alreadyEnded };
    // Said before the card's line: the page the card points to takes no day for one ending today.
    if (to === today) return { ok: false, error: copy.abilities.errors.endsToday, field: "endsOn" };
    if (only?.onlyIfNoLastDay) return { ok: false, error: copy.abilities.errors.hasLastDay };
    // Before "today or later", which one yet to begin would refuse next.
    if (day.day < now.data!.valid_from) return { ok: false, error: copy.errors.endsBeforeStarts, field: "endsOn" };
    if (day.day < today) return { ok: false, error: copy.abilities.errors.todayOrLater, field: "endsOn" };
    return { ok: false, error: copy.errors.alreadyEnds(dayInWords(to) ?? to), field: "endsOn" };
  };
  if (error) {
    if (setupErrorKind(error) === "ability_is_dated") return refused();
    return setupErrorKind(error) === "invalid"
      ? { ok: false, error: copy.errors.endsBeforeStarts, field: "endsOn" }
      : abilityRefusal(error, "ability end");
  }
  if (!data || data.length === 0) return refused();

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "staff_ability",
    entityId: abilityId,
    action: "staff_ability.ended",
    payload: { valid_to: day.day },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: abilityId };
}
