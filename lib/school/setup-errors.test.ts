import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { TRIGGER_HINTS, emptyDepartmentOf, openPaperOf, setupErrorKind } from "./setup-errors";

// Every migration whose triggers raise a hint the app puts into words. A new
// structure migration is added here, and its hints to TRIGGER_HINTS.
const STRUCTURE_MIGRATIONS = [
  "20260922180000_school_structure.sql",
  "20260929120000_staff_kinds_and_designations.sql",
  "20260930120000_teaching_groups_and_responsibilities.sql",
  "20261001130000_small_rules_before_the_first_school.sql",
  "20261003120000_staff_presets_and_abilities.sql",
  "20261109120000_group_children.sql",
  "20261226190000_an_ability_for_one_section_ends_with_its_year.sql",
];
// Step 5a's records migration raises many hints for the screens 5b rebuilds;
// of them, only its re-poured session guard's reaches School set-up.
const RECORDS_MIGRATION = readFileSync(
  path.join(__dirname, "../../supabase/migrations", "20261001120000_records_on_sections.sql"),
  "utf8",
);
// The access rule's tidy-up re-pours the record guards too; of its hints,
// only its two new ones reach School set-up.
const TIDY_UP_MIGRATION = readFileSync(
  path.join(__dirname, "../../supabase/migrations", "20261003230000_access_rule_tidy_up.sql"),
  "utf8",
);
const TIDY_UP_HINTS = ["class_teacher_taken", "designation_kind_mismatch"];
// The timetable's migration also raises the hints of absences and cover,
// which their own screens put into words; School set-up reads those of the
// bell times and the week of lessons.
const TIMETABLE_MIGRATION = readFileSync(
  path.join(__dirname, "../../supabase/migrations", "20261115060000_timetable_and_cover.sql"),
  "utf8",
);
const TIMETABLE_HINTS = [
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
];
// The departments migration's hints: the Staff page reads the one a last
// day or a removal can meet, and School set-up's Departments page (D2) the
// rest of those it can meet. "record_moves" is left out: no screen moves a
// membership or a department to another school.
const DEPARTMENTS_MIGRATION = readFileSync(
  path.join(__dirname, "../../supabase/migrations", "20261120220000_departments.sql"),
  "utf8",
);
const DEPARTMENT_HINTS = [
  "department_would_be_empty",
  "department_needs_member",
  "office_stays_on",
  "department_work_goes_where",
  "department_takes_work",
  "department_member_left",
  "department_member_twice",
  "department_head_taken",
  "department_job_elsewhere",
];
// The case file's migration raises its own hints for the Rahat team's
// screens; of them, the Staff page can meet the one that keeps the team's
// account out of every school.
const CASE_FILE_MIGRATION = readFileSync(
  path.join(__dirname, "../../supabase/migrations", "20261124010000_case_file_and_rahat_team.sql"),
  "utf8",
);
const CASE_FILE_HINTS = ["rahat_team_account"];
// The subject membership guard, as the closing of a group by a leaver's day
// last re-poured it: closing a group, or a subject no longer taught to a
// whole Section, meets its refusal for a child's later mark (#1020).
const MEMBERSHIP_GUARD_MIGRATION = readFileSync(
  path.join(__dirname, "../../supabase/migrations", "20261124200000_closed_group_ends_every_leaver.sql"),
  "utf8",
);
const MEMBERSHIP_GUARD_HINTS = ["membership_would_strand_marks"];
// A Leave approver's departments (audit F-059): the Staff page's person page
// gives them, and the re-poured responsibility guard refuses any but this school's.
const LEAVE_APPROVER_MIGRATION = readFileSync(
  path.join(__dirname, "../../supabase/migrations", "20261222180000_a_leave_approver_for_departments.sql"),
  "utf8",
);
const LEAVE_APPROVER_HINTS = ["responsibility_department_unknown"];
// Putting someone in charge of a house, club or team, and giving children
// their houses, meet these hints of the migration that keeps them.
const STUDENT_GROUPS_MIGRATION = readFileSync(
  path.join(__dirname, "../../supabase/migrations", "20261223080000_clubs_houses_and_teams.sql"),
  "utf8",
);
const STUDENT_GROUP_HINTS = ["responsibility_group_wrong", "student_group_closed", "student_group_gone", "student_group_child_gone", "student_group_not_yours"];
// The admin account handed on (audit F-039): of the re-poured staff guard's
// hints, the Staff page can meet the one that keeps a school's last admin
// account without a last day, and the one that refuses a sign-in handed on a
// moment before the save (handed_on_sign_in_guard()).
const ADMIN_HAND_ON_MIGRATION = readFileSync(
  path.join(__dirname, "../../supabase/migrations", "20261223150000_the_admin_account_handed_on.sql"),
  "utf8",
);
const ADMIN_HAND_ON_HINTS = ["admin_account_stays", "admin_hand_on_moved"];

// Giving the houses points, and taking a mistake back, meets these.
const HOUSE_POINTS_MIGRATION = readFileSync(path.join(__dirname, "../../supabase/migrations", "20261224020000_house_points.sql"), "utf8");
const HOUSE_POINTS_HINTS = ["house_points_amount", "house_points_day", "house_points_reason", "house_points_saved", "house_points_gone"];
// Writing what a club is, and asking the families to choose, meets these.
const CLUB_CHOICES_MIGRATION = readFileSync(path.join(__dirname, "../../supabase/migrations", "20261223230000_club_choices.sql"), "utf8");
const CLUB_CHOICES_HINTS = ["club_details_bad", "club_about_missing", "club_round_running", "club_round_clubs", "club_round_day", "club_round_over", "club_round_early", "club_places_bad", "club_round_undrawn", "club_round_drawn"];
// A joining day moved ahead while an open paper waits on the person (#1980):
// the Staff page meets the one hint of that migration's trigger.
const JOINING_DAY_MIGRATION = readFileSync(
  path.join(__dirname, "../../supabase/migrations", "20261227190000_a_joining_day_waits_for_open_papers.sql"),
  "utf8",
);
const JOINING_DAY_HINTS = ["joining_day_signing_open"];
const MIGRATION = STRUCTURE_MIGRATIONS.map((file) =>
  readFileSync(path.join(__dirname, "../../supabase/migrations", file), "utf8"),
).join("\n");

describe("setupErrorKind", () => {
  it("reads the database's own error codes", () => {
    expect(setupErrorKind({ code: "23505", message: "duplicate key value violates unique constraint" })).toBe("duplicate");
    expect(setupErrorKind({ code: "23503", message: "violates foreign key constraint" })).toBe("in_use");
    expect(setupErrorKind({ code: "42501", message: "new row violates row-level security policy" })).toBe("not_admin");
    expect(setupErrorKind({ code: "23514", message: "violates check constraint" })).toBe("invalid");
  });

  it("prefers a trigger's hint to its error code", () => {
    expect(setupErrorKind({ code: "23514", message: "anything", hint: "session_overlap" })).toBe("session_overlap");
    expect(setupErrorKind({ code: "42501", hint: "not_admin" })).toBe("not_admin");
  });

  it("knows exactly the hints the structure migrations raise", () => {
    const raised = [...MIGRATION.matchAll(/hint = '([a-z_]+)'/g)].map((m) => m[1]);
    expect(RECORDS_MIGRATION).toMatch(/hint = 'session_would_strand_records'/);
    for (const hint of TIDY_UP_HINTS) expect(TIDY_UP_MIGRATION).toContain(`hint = '${hint}'`);
    for (const hint of TIMETABLE_HINTS) expect(TIMETABLE_MIGRATION).toContain(`hint = '${hint}'`);
    for (const hint of DEPARTMENT_HINTS) expect(DEPARTMENTS_MIGRATION).toContain(`hint = '${hint}'`);
    for (const hint of CASE_FILE_HINTS) expect(CASE_FILE_MIGRATION).toContain(`hint = '${hint}'`);
    for (const hint of MEMBERSHIP_GUARD_HINTS) expect(MEMBERSHIP_GUARD_MIGRATION).toContain(`hint = '${hint}'`);
    for (const hint of LEAVE_APPROVER_HINTS) expect(LEAVE_APPROVER_MIGRATION).toContain(`hint = '${hint}'`);
    for (const hint of STUDENT_GROUP_HINTS) expect(STUDENT_GROUPS_MIGRATION).toContain(`hint = '${hint}'`);
    for (const hint of ADMIN_HAND_ON_HINTS) expect(ADMIN_HAND_ON_MIGRATION).toContain(`hint = '${hint}'`);
    for (const hint of HOUSE_POINTS_HINTS) expect(HOUSE_POINTS_MIGRATION).toContain(`hint = '${hint}'`);
    for (const hint of CLUB_CHOICES_HINTS) expect(CLUB_CHOICES_MIGRATION).toContain(`hint = '${hint}'`);
    for (const hint of JOINING_DAY_HINTS) expect(JOINING_DAY_MIGRATION).toContain(`hint = '${hint}'`);
    expect(
      new Set([
        ...raised,
        "session_would_strand_records",
        ...TIDY_UP_HINTS,
        ...TIMETABLE_HINTS,
        ...DEPARTMENT_HINTS,
        ...CASE_FILE_HINTS,
        ...MEMBERSHIP_GUARD_HINTS,
        ...LEAVE_APPROVER_HINTS,
        ...STUDENT_GROUP_HINTS,
        ...ADMIN_HAND_ON_HINTS,
        ...HOUSE_POINTS_HINTS,
        ...CLUB_CHOICES_HINTS,
        ...JOINING_DAY_HINTS,
      ]),
    ).toEqual(new Set(TRIGGER_HINTS));
  });

  it("reads the department and the day out of a never-empty refusal, and says nothing it was not told", () => {
    // The detail exactly as department_must_stay_staffed() builds it.
    expect(DEPARTMENTS_MIGRATION).toContain("'department_id', v_dept.id, 'department', v_dept.name, 'key', v_dept.built_in_key, 'from', v_day)::text");
    expect(
      emptyDepartmentOf({ details: '{"key": "finance", "from": "2026-12-12", "department": "Finance", "department_id": "d1"}' }),
    ).toEqual({ department: "Finance", key: "finance", from: "2026-12-12" });
    // A department the school made has no key of Rahat's.
    expect(emptyDepartmentOf({ details: '{"key": null, "from": "2026-12-12", "department": "Hostel"}' })).toEqual({
      department: "Hostel",
      key: null,
      from: "2026-12-12",
    });
    const nothing = { department: null, key: null, from: null };
    expect(emptyDepartmentOf({ details: '{"department": " ", "from": "12 December"}' })).toEqual(nothing);
    for (const details of [undefined, null, "", "Failing row contains (…)", "[1]", "null"]) {
      expect(emptyDepartmentOf({ details }), String(details)).toEqual(nothing);
    }
    expect(emptyDepartmentOf(null)).toEqual(nothing);
  });

  it("reads the person, the paper, whom it is about, its sender, who sent it and whether the person has left out of a joining-day refusal, and says nothing it was not told (#1980)", () => {
    // The detail exactly as joining_day_waits_for_open_papers() builds it.
    expect(JOINING_DAY_MIGRATION).toContain(
      "detail = jsonb_build_object('person', new.full_name, 'title', v_paper.title, 'about', v_paper.about,\n                                        'sender', v_paper.sender, 'sent', v_paper.sent,\n                                        'left', old.left_on is not null and old.left_on < v_today)::text;",
    );
    expect(
      openPaperOf({ details: '{"person": "Mr Mehta", "title": "Transfer certificate", "about": "Aarav Kumar", "sender": "Mrs Kapoor", "sent": false, "left": false}' }),
    ).toEqual({ person: "Mr Mehta", title: "Transfer certificate", about: "Aarav Kumar", sender: "Mrs Kapoor", sent: false, left: false });
    // Mr Rao has left and is being taken back.
    expect(openPaperOf({ details: '{"person": "Mr Rao", "title": "Transfer certificate", "about": "Aarav Kumar", "sender": "Mrs Kapoor", "sent": false, "left": true}' })).toMatchObject({
      person: "Mr Rao",
      left: true,
    });
    // A paper about nobody.
    expect(openPaperOf({ details: '{"person": "Mr Rao", "title": "Annual day circular", "about": null, "sender": "Mr Rao", "sent": true, "left": false}' })).toEqual({
      person: "Mr Rao",
      title: "Annual day circular",
      about: null,
      sender: "Mr Rao",
      sent: true,
      left: false,
    });
    const nothing = { person: null, title: null, about: null, sender: null, sent: null, left: null };
    expect(openPaperOf({ details: '{"person": " ", "title": 4, "sent": "yes", "left": "no"}' })).toEqual(nothing);
    for (const details of [undefined, null, "", "Failing row contains (…)", "[1]", "null"]) {
      expect(openPaperOf({ details }), String(details)).toEqual(nothing);
    }
    expect(openPaperOf(null)).toEqual(nothing);
  });

  it("calls anything else unknown", () => {
    expect(setupErrorKind(null)).toBe("unknown");
    expect(setupErrorKind({ code: "08006", message: "connection failure" })).toBe("unknown");
    expect(setupErrorKind({ code: "P0001", hint: "something_new" })).toBe("unknown");
  });
});
