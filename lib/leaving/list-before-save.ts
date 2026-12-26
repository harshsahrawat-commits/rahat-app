// What the list before Save covers (L7b of docs/leaving-plan.md, Part 4,
// check 5): for every link in docs/leaving.md's registry that changes or
// waits after a last day, the line of the staff list or the child list that
// shows it, or why no line does. lib/leaving/list-before-save.test.ts fails
// when a row of the registry that is not simply kept has no entry here, so a
// new kind of link cannot slip past the list unseen.
//
// Pure: no Supabase, no React.

import type { ChildStandItem, StandItem } from "@/lib/school/leaving-stands";

/** Why a link has no line on the list: it never waits on anyone else. */
export type NoLine = { noLine: string };

/** Each registry row about a member of staff (or a sign-in) that is not simply kept: the staff list's kinds, or why none. */
export const STAFF_LIST_COVERS: Readonly<Record<string, readonly StandItem["kind"][] | NoLine>> = {
  "bus_crew.staff_id": ["bus"],
  "department_members.staff_id": ["job", "head"],
  "document_shares.user_id": { noLine: "A document shared with her closes to her; it stays with its owner." },
  "document_signers.user_id": ["signature"],
  "family_consent_contacts.staff_id": { noLine: "Families who ask about their data are given the admin's name instead, until the admin chooses again." },
  "habit_arrangement.user_id": { noLine: "Her habit records are her own, erased on the seventh day after her last day, and never pass (#1215)." },
  "habit_summaries.user_id": { noLine: "Her habit records are her own, erased on the seventh day after her last day, and never pass (#1215)." },
  "habit_visits.user_id": { noLine: "Her habit records are her own, erased on the seventh day after her last day, and never pass (#1215)." },
  "lessons.staff_id": ["lesson"],
  "meeting_invites.targets": { noLine: "An invitation to her stops reaching her; the meeting goes on for everyone else." },
  "meetings.organiser_staff_id": ["meeting"],
  "notice_copies.staff_id": ["files"],
  "notice_recipients.staff_id": { noLine: "A notice waiting for her own answer waits on nobody else." },
  "notices.sender_staff_id": ["notice"],
  "personal_memory.owner_user_id": { noLine: "Her diary never passes to anyone (L10)." },
  "rahat_away_switches.user_id": { noLine: "Her own scheduled tasks stop; nobody takes them on." },
  "rahat_cards.user_id": { noLine: "Her waiting cards are her own and never pass (L10)." },
  "rahat_chats.user_id": { noLine: "Her chats with Rahat never pass to anyone (L10)." },
  "rahat_scheduled_tasks.user_id": { noLine: "Her own scheduled tasks stop and never pass (L10)." },
  "rahat_skills.owner_user_id": { noLine: "Her own skills never pass (L10)." },
  "request_recipients.staff_id": ["request"],
  "request_recipients.claimed_by": ["handling"],
  "request_standing_answers.author_staff_id": { noLine: "Whether a typed answer of hers is still given is not settled yet (L14)." },
  "requests.asker_staff_id": { noLine: "A request she sent stays open and waits on whoever she asked (L14)." },
  "responsibility_assignments.staff_id": ["classTeacher", "studentGroup"],
  "staff.bus_user_id": { noLine: "A driver's or marshal's sign-in opens no bus from the next day." },
  "staff.user_id": { noLine: "Her sign-in closes; the page says so." },
  "staff_pattern_checks.staff_id": { noLine: "The nightly checks stop looking at her by themselves; nothing waits on anyone." },
  "substitutions.staff_id": ["substitution"],
  "teaching_assignments.staff_id": ["lesson"],
  "workspace_documents.owner_id": ["files"],
  "workspace_documents.locked_by": { noLine: "A lock of hers on a document lapses by itself." },
};

/** Each registry row about a child (or his family) that is not simply kept: the child list's kinds, or why none. */
export const CHILD_LIST_COVERS: Readonly<Record<string, readonly ChildStandItem["kind"][] | NoLine>> = {
  "bus_places.student_id": { noLine: "His place on the bus ends with the save itself." },
  "child_pattern_checks.student_id": { noLine: "The nightly checks stop looking at him by themselves; nothing waits on anyone." },
  "enrollments.student_id": { noLine: "His place in his Section ends with the save itself." },
  "guardians.user_id": { noLine: "His family's sign-in stays open (L10)." },
  "meeting_invites.targets": ["meeting"],
  "next_year_list_children.student_id": { noLine: "His line on next year's list of his Class drops off it as his leaving is recorded (20261224230000); nothing waits on anyone." },
  "notice_recipients.student_id": ["notice"],
  "notices.student_id": ["notice"],
  "rahat_reminders.student_id": { noLine: "A teacher's own reminder about him is hers alone (L14)." },
  "request_recipients.student_id": ["request"],
  "requests.asker_student_id": ["request"],
  "requests.about_student_id": ["request"],
  "section_move_plans.student_id": { noLine: "A move to another Section planned for him is called off at once, as his leaving is recorded (20261222215000); nothing waits on anyone." },
  "student_admissions.student_id": { noLine: "His admission ends with the save itself." },
  "student_guardians.student_id": { noLine: "His family stays linked to him (L10)." },
  "student_guardians.guardian_id": { noLine: "His family stays linked to him (L10)." },
  "student_group_members.student_id": ["studentGroup"],
  "student_leaves.student_id": { noLine: "His leave stays as his family reported it (L14)." },
  "subject_enrollments.student_id": ["group", "test"],
};

/** Whom a registry row concerns, for each list. */
export const STAFF_WHO: readonly string[] = ["staff", "account", "several"];
export const CHILD_WHO: readonly string[] = ["child", "family", "several"];
