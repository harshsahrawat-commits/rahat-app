/**
 * What went wrong when the database refused a School set-up change, as one of
 * a few kinds each action can put into plain words.
 *
 * The database is the real gate (migration 20260922180000): its policies admit
 * only the admin, its keys refuse a duplicate name or a delete that would
 * strand Sections, and its triggers keep dates and Sections consistent. The
 * screens check what they can first, so these refusals are rare; but two
 * people editing at once, or a stale page, still reach them, and "Couldn't
 * save" would leave the admin guessing.
 *
 * Each trigger raises with a short, stable HINT, which PostgREST passes on as
 * error.hint; that is what this reads, so a trigger's message can be reworded
 * safely. The tests check every hint here is one the migration really raises.
 *
 * Pure: no Supabase client, so it is unit-tested directly.
 */

/** The hints the migration's triggers raise. */
export const TRIGGER_HINTS = [
  "session_moves_school",
  "session_overlap",
  "session_would_strand_term",
  "current_session_archived",
  "term_moves_session",
  "term_outside_session",
  "term_overlap",
  "not_admin",
  "archived_session_current",
  "section_moves",
  "unnamed_beside_named",
  "name_unnamed_first",
  "class_subject_moves",
  "subject_not_offered",
  "subject_still_taught",
  "session_teaches_withdrawn_subject",
  // Step 4a (20260929120000): kinds of account and designations.
  "kind_required",
  "kind_retired",
  "kind_moves_school",
  "kind_no_sign_in",
  "kind_codes_invalid",
  "designation_moves_school",
  "staff_left_before_joined",
  // Step 4b (20260930120000): teaching groups, assignments and responsibilities.
  "group_moves",
  "group_needs_name",
  "group_closed",
  "assignment_moves",
  "responsibility_unknown",
  "class_teacher_needs_section",
  "responsibility_moves",
  "subject_in_use",
  // Step 5a (20261001120000) re-poured the session guard: a session cannot be
  // narrowed past its children's places, attendance or tests.
  "session_would_strand_records",
  // 20261001130000: a teaching group's Sections come from one Class (#188);
  // a school's web address is fixed (#131).
  "group_one_class",
  "school_address_fixed",
  // 20261003120000: the staff presets, an in-charge's Classes, abilities for
  // one person, and a person's own details (#225).
  "designation_key_fixed",
  "responsibility_key_fixed",
  "responsibility_preset_kept",
  "responsibility_retired",
  "responsibility_class_unknown",
  // 20261222180000: a Leave approver's departments (audit F-059).
  "responsibility_department_unknown",
  "ability_not_for_admin",
  "ability_no_sign_in",
  "ability_class_unknown",
  "ability_moves",
  "ability_is_dated",
  // 20261226190000: an ability for a Section of a year the school has moved on from (#1741).
  "ability_session_over",
  "staff_email_not_sign_in",
  // 20261003230000: one Class teacher per Section at a time, and a post title
  // held only by someone on its kind (#64).
  "class_teacher_taken",
  "designation_kind_mismatch",
  // 20261109120000: the children the admin ticks in a group they made
  // (set_group_children, the My calendar plan's pull request 7).
  "group_fills_itself",
  "group_session_over",
  "group_children_too_many",
  "group_child_not_placed",
  "group_child_exempt",
  "group_child_has_marks",
  // 20261115060000: the timetable's bell times and the week of lessons
  // (School set-up › Timetable).
  "period_moves",
  "period_overlap",
  "lesson_moves",
  "lesson_started",
  "lesson_dates",
  "lesson_has_cover",
  "lesson_outside_session",
  "lesson_group_closed",
  "lesson_teacher_admin",
  "lesson_teacher_left",
  "lesson_teacher_busy",
  "lesson_room_busy",
  "lesson_section_busy",
  // 20261120220000: a switched-on department always has somebody in it, so a
  // last day or a removal on the Staff page that would empty one is refused.
  "department_would_be_empty",
  // The same migration's rules, met on School set-up's Departments page (D2).
  "department_needs_member",
  "office_stays_on",
  "department_work_goes_where",
  "department_takes_work",
  "department_member_left",
  "department_member_twice",
  "department_head_taken",
  "department_job_elsewhere",
  // 20261124010000: an account on the Rahat team is never a school's staff
  // or a parent, so the Staff page's "Add" refuses that email address.
  "rahat_team_account",
  // The subject membership guard (last re-poured in 20261124200000): a group
  // that closes ends its children's places in it, and a child's mark in a
  // test of the group dated after that day holds it open. Closing a group in
  // "Who teaches what", or a subject the whole Section stops being taught,
  // can meet it (#1020).
  "membership_would_strand_marks",
  // 20261223080000: a teacher in charge of a house, a club or a team, each
  // through its own responsibility and only while it runs.
  "responsibility_group_wrong",
  "student_group_closed",
  // Giving a Section its houses, when a house or a child has gone meanwhile.
  "student_group_gone",
  "student_group_child_gone",
  // 20261223150000: a school's last admin account is never given a last day
  // on the Staff page; it is handed on to the next person instead (audit F-039).
  "admin_account_stays",
  // The same migration's handed_on_sign_in_guard(): the sign-in a save looked
  // up by the person's address was handed on to someone else a moment before.
  "admin_hand_on_moved",
  // Naming a captain, by someone no longer in charge (app/actions/clubs.ts).
  "student_group_not_yours",
  // 20261224020000: house points, when the page was open while something changed.
  "house_points_amount",
  "house_points_day",
  "house_points_reason",
  "house_points_saved",
  "house_points_gone",
  // 20261223230000: what a club is, and asking the families to choose.
  "club_details_bad",
  "club_about_missing",
  "club_round_running",
  "club_round_clubs",
  "club_round_day",
  "club_round_over",
  // Giving the places, while families may still choose, or with a club that isn't on offer.
  "club_round_early",
  "club_places_bad",
  // The draw: made once, before the places, and no last day moves after it.
  "club_round_undrawn",
  "club_round_drawn",
  // 20261227190000: a joining day moves ahead only once no open paper waits on
  // that person, who still signs it or sent it (#1980).
  "joining_day_signing_open",
] as const;

export type TriggerHint = (typeof TRIGGER_HINTS)[number];

export type SetupErrorKind =
  | TriggerHint
  /** A name that must be unique already exists (23505). */
  | "duplicate"
  /** Something still points at the row, so it cannot be deleted (23503). */
  | "in_use"
  /** A value the table's constraints refuse (23514 from a CHECK). */
  | "invalid"
  | "unknown";

type DbError = { code?: string | null; message?: string | null; hint?: string | null } | null | undefined;

/**
 * Which department a "department_would_be_empty" refusal is about, Rahat's
 * own key for it (null for a department the school made) and the first day
 * it would have nobody: the trigger puts them in the error's detail as JSON
 * (PostgREST passes it on as error.details). Nulls when the detail is missing
 * or is not that JSON, so the words can still be said without them.
 */
export function emptyDepartmentOf(error: { details?: string | null } | null | undefined): {
  department: string | null;
  key: string | null;
  from: string | null;
} {
  try {
    const detail: unknown = JSON.parse(error?.details ?? "");
    if (detail && typeof detail === "object") {
      const { department, key, from } = detail as { department?: unknown; key?: unknown; from?: unknown };
      return {
        department: typeof department === "string" && department.trim() ? department : null,
        key: typeof key === "string" && key ? key : null,
        from: typeof from === "string" && /^\d{4}-\d{2}-\d{2}$/.test(from) ? from : null,
      };
    }
  } catch {
    // Not JSON: fall through.
  }
  return { department: null, key: null, from: null };
}

/**
 * The open paper a "joining_day_signing_open" refusal is about: the person
 * whose joining day was to move, the paper's title, whom it is about (a child
 * or a colleague, null for a paper about nobody), its sender, whether the
 * person sent it, and whether the person has left (their last day passed, so
 * whoever holds their post signs their place). The trigger puts them in the error's detail as JSON
 * (joining_day_waits_for_open_papers(), #1980). Nulls for anything missing or
 * not that JSON, so the words can still be said without them.
 */
export function openPaperOf(error: { details?: string | null } | null | undefined): {
  person: string | null;
  title: string | null;
  about: string | null;
  sender: string | null;
  sent: boolean | null;
  left: boolean | null;
} {
  const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);
  try {
    const detail: unknown = JSON.parse(error?.details ?? "");
    if (detail && typeof detail === "object" && !Array.isArray(detail)) {
      const d = detail as Record<string, unknown>;
      return {
        person: text(d.person),
        title: text(d.title),
        about: text(d.about),
        sender: text(d.sender),
        sent: typeof d.sent === "boolean" ? d.sent : null,
        left: typeof d.left === "boolean" ? d.left : null,
      };
    }
  } catch {
    // Not JSON: fall through.
  }
  return { person: null, title: null, about: null, sender: null, sent: null, left: null };
}

export function setupErrorKind(error: DbError): SetupErrorKind {
  if (!error) return "unknown";
  const hint = error.hint ?? "";
  if ((TRIGGER_HINTS as readonly string[]).includes(hint)) return hint as TriggerHint;
  switch (error.code) {
    case "23505":
      return "duplicate";
    case "23503":
      return "in_use";
    case "42501":
      // A policy's WITH CHECK refusing an insert, or no grant at all.
      return "not_admin";
    case "23514":
      return "invalid";
    default:
      return "unknown";
  }
}
