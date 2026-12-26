/**
 * Rahat's tool registry (docs/rahat-bar.md, section 4; pull request 4 of the
 * Rahat bar): one file per flow beside this one, each a function that takes
 * the person's context for one question and gives its tools.
 *
 * Every member of staff is offered the same tools, in the same order, by
 * name: the tools come first in what the model reads, so one list lets every
 * question of a school start from the same cached prefix (the model and
 * price recommendation of 4 November 2026). What a person may see is not
 * decided here: each tool runs under the person's own sign-in, and the
 * database answers exactly as it does for their screens.
 *
 * The descriptions say "Class" and "Section"; the school's briefing names the
 * school's own words, and Rahat answers in those (briefing.ts, RAHAT_RULES).
 * So the list is the same for every school too.
 *
 * Shared reads come first (children, the calendar); each job's tools come
 * with its flow (the register and the diary, marks, notices, the office,
 * School set-up, parents: pull requests 9 to 15). The diary's came first,
 * with the cards (pull request 8): a tool for a change proposes a card and
 * writes nothing (./shape.ts). The register's came next (pull request 9):
 * its reads and its card (./register.ts). Then marks (pull request 10):
 * the person's tests, a mark sheet, and marks saved by card (./marks.ts).
 * Then notices (pull request 11): the notices that reached the person, the
 * ones they sent, and a notice Rahat writes for their Send (./notices.ts).
 * Then published results across Sections, for whoever oversees them
 * (the principal's Rahat, proposal 4): a Class's Sections side by side, by
 * subject, test and term (./results.ts). Then the office (pull request 12): applications, one application, a
 * child's parents' sign-ins, and cards to move an application, record a test
 * result, give a parent their sign-in and accept an application (./office.ts);
 * and entry-level admissions: where the scheme stands, the claims and the
 * families' questions, with cards to check and decide claims, build a list,
 * end an offered seat and answer a question (./entry-level.ts). Those are
 * offered to every member of staff too, and say plainly when the work is not
 * the person's, as the office's pages do. Then School set-up, part 1 (pull
 * request 13): the school's structure, and cards for its sessions, terms,
 * Classes and Sections (./setup.ts), and its second half: the usual Classes
 * and several Classes' Sections at once, the school's subjects and how each
 * Class is taught them (./setup-lists.ts), and its staff and post titles
 * (./setup-staff.ts), for the admin. Then School set-up, part 2 (pull
 * request 14): who teaches what, and cards to make, widen and close a
 * teaching group and to give a teacher a group or end their teaching of it
 * (./setup-teaching.ts); and Class teachers and the
 * school's other responsibilities, with cards to give, hand over and end
 * them and to keep the school's list of responsibilities
 * (./setup-responsibilities.ts); and the school's kinds of account and one
 * person's abilities, with cards to add, change, put back to Rahat's default,
 * retire and use again a kind, and to give, take away and end an ability
 * (./setup-kinds.ts); and the school's settings and welcome guide, with
 * cards to change its words for Class and Section, set or remove its pass
 * mark, change its details and write the guide (./setup-settings.ts); and
 * the session's calendar, with cards to set the Saturdays and to add,
 * change or take off a day, telling staff and families when asked
 * (./setup-calendar.ts), for the admin. Then skills
 * (pull request 19): the person's skills and their versions, and cards to
 * keep one, change its steps, go back to an older version, stop it, and the
 * admin's answer on one proposed for the school (./skills.ts). Then
 * scheduled tasks (step 16): the person's scheduled tasks, and cards to
 * schedule one and to stop one (./scheduled.ts). Then reminders (#622): a
 * reminder the person asks for, set at once when it goes off once, by card
 * when it repeats (./reminders.ts). Then My calendar (its plan's pull
 * request 6): the person's own calendar between two dates, a meeting or
 * class proposed as a card, "Add to calendar", and cancelling one of theirs,
 * one day or all of it (./my-calendar.ts). Then documents (the documents
 * plan's four tools): the person's Workspace looked through by name, and a
 * document read block by block, or an uploaded file's words (./documents.ts).
 * Then the admin's layouts: the report card or school document open in
 * School set-up, Documents, read block by block and changed in its draft
 * (./layouts.ts). Then Messages (capability 3, R11): the person's
 * conversations and one read through, and a message to a colleague, the
 * office or a child's parents, or a reply on a conversation, by card
 * (./requests.ts). Then pay (the salary flow's pull request 6): the person's
 * own salary, one month or the most recent months, never anyone else's, also
 * for whoever looks after salaries (./pay.ts). Then cover (the timetable
 * flow's bar tools): "I can't come", the person's own absence by card;
 * "Who is substituting in 3-A's Period 2?", one Section's day with its covers; and
 * "Arrange cover", the covers whoever arranges cover confirms by card
 * (./cover.ts). Then leave (the leave flow's pull request 5): the person's
 * own days left and leave still to come, who is on leave (names and dates
 * only), and an application for leave by card, which a later day in "I
 * can't come" becomes (./leave.ts). Then departments (docs/departments.md,
 * "Departments in the Rahat bar"): the school's departments, who is in each and who holds its named jobs
 * ("who handles payslips?"), for everyone, and the admin's cards to add,
 * rename and switch a department, put people in it, name its head and give
 * its jobs (./setup-departments.ts). Then attendance rules (their flow's pull
 * request 4): where a child, a Section's children or the whole school stand
 * against the attendance rules of their Class, and what a leave being
 * thought of would do to a child's (./attendance-rules.ts). Then houses,
 * clubs and teams: who is in charge of each, who is in it, what one child is
 * in, a house's points for whoever may see them, and for the admin how the
 * families' choice of clubs stands (./clubs.ts), with the admin's cards to
 * add, change, close and reopen one and to give the houses points
 * (./setup-clubs.ts), and the cards to change its children and name its
 * captains, for the admin and whoever is in charge of it
 * (./club-children.ts).
 */

import { calendarTools } from "./calendar";
import { childrenTools } from "./children";
import { clubChildrenTools } from "./club-children";
import { clubTools } from "./clubs";
import { diaryTools } from "./diary";
import { entryLevelTools } from "./entry-level";
import { marksTools } from "./marks";
import { noticeTools } from "./notices";
import { officeTools } from "./office";
import { registerTools } from "./register";
import { resultsTools } from "./results";
import { setupTools } from "./setup";
import { setupCalendarTools } from "./setup-calendar";
import { housePointTools, setupClubTools } from "./setup-clubs";
import { setupDepartmentTools } from "./setup-departments";
import { setupListTools } from "./setup-lists";
import { setupKindTools } from "./setup-kinds";
import { setupDutyTools } from "./setup-responsibilities";
import { setupSettingsTools } from "./setup-settings";
import { setupStaffTools } from "./setup-staff";
import { setupTeachingTools } from "./setup-teaching";
import { skillsTools } from "./skills";
import { scheduledTools } from "./scheduled";
import { reminderTools } from "./reminders";
import { myCalendarTools } from "./my-calendar";
import { documentTools } from "./documents";
import { sheetTools } from "./sheets";
import { slidesTools } from "./slides";
import { layoutTools } from "./layouts";
import { requestTools } from "./requests";
import { payTools } from "./pay";
import { coverTools } from "./cover";
import { leaveTools } from "./leave";
import { attendanceRuleTools } from "./attendance-rules";
import { schoolRulesTools } from "./school-rules";
import type { StaffToolContext } from "./context";
import { TOOL_NAME, type AnyRahatTool } from "./shape";

export { staffToolContext, type StaffToolContext } from "./context";
export * from "./shape";

/** Every tool a member of staff's question is offered, by name. */
/**
 * School set-up's tools, the admin's (Classes and Sections, subjects, staff,
 * teaching, duties, kinds of account and abilities, settings, the calendar,
 * departments, houses, clubs and teams): their changes are the cards Fit my
 * school's reading may propose (lib/fit/reading.ts).
 */
export function schoolSetUpTools(ctx: StaffToolContext): AnyRahatTool[] {
  return [...setupTools(ctx), ...setupListTools(ctx), ...setupStaffTools(ctx), ...setupTeachingTools(ctx), ...setupDutyTools(ctx), ...setupKindTools(ctx), ...setupSettingsTools(ctx), ...setupCalendarTools(ctx), ...setupDepartmentTools(ctx), ...setupClubTools(ctx)];
}

export function staffTools(ctx: StaffToolContext): AnyRahatTool[] {
  const tools = [...childrenTools(ctx), ...calendarTools(ctx), ...diaryTools(ctx), ...registerTools(ctx), ...marksTools(ctx), ...resultsTools(ctx), ...noticeTools(ctx), ...officeTools(ctx), ...entryLevelTools(ctx), ...schoolSetUpTools(ctx), ...skillsTools(ctx), ...scheduledTools(ctx), ...reminderTools(ctx), ...myCalendarTools(ctx), ...documentTools(ctx), ...sheetTools(ctx), ...slidesTools(ctx), ...layoutTools(ctx), ...requestTools(ctx), ...payTools(ctx), ...coverTools(ctx), ...leaveTools(ctx), ...attendanceRuleTools(ctx), ...schoolRulesTools(ctx), ...clubTools(ctx), ...housePointTools(ctx), ...clubChildrenTools(ctx)].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const [i, t] of tools.entries()) {
    if (!TOOL_NAME.test(t.name)) throw new Error(`not a tool name: ${t.name}`);
    if (i > 0 && tools[i - 1].name === t.name) throw new Error(`two tools named ${t.name}`);
  }
  return tools;
}
