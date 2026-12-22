/**
 * Every change Rahat can propose, by the name its card keeps, on the staff
 * side and the parent side (a parent's diary card): the card draws from
 * this list on both. Which changes a tap can carry out is the side's own
 * runtime (./carry-out.ts for staff, ./parent-diary-run.ts for parents). A
 * card whose change is not listed here (one taken out of Rahat since) can
 * still be read and declined, never approved.
 */

import { CLUB_CHILDREN_CHANGES } from "./club-children";
import { diaryChange } from "./diary";
import { answerChange, buildListChange, checkClaimsChange, decideClaimChange, endOfferChange } from "./entry-level";
import { marksChange } from "./marks";
import { noticeChange } from "./notices";
import { acceptChange, moveChange, signInChange, testResultChange } from "./office";
import { parentDiaryChange } from "./parent-diary";
import { parentMessageChange, parentReplyChange } from "./parent-messages";
import { registerChange } from "./register";
import { SETUP_CHANGES } from "./setup";
import { SETUP_CLUB_CHANGES } from "./setup-clubs";
import { SETUP_LIST_CHANGES } from "./setup-lists";
import { SETUP_KIND_CHANGES } from "./setup-kinds";
import { SETUP_DUTY_CHANGES } from "./setup-responsibilities";
import { SETUP_CALENDAR_CHANGES } from "./setup-calendar";
import { SETUP_DEPARTMENT_CHANGES } from "./setup-departments";
import { SETUP_SETTINGS_CHANGES } from "./setup-settings";
import { SETUP_STAFF_CHANGES } from "./setup-staff";
import { SETUP_TEACHING_CHANGES } from "./setup-teaching";
import { answerSkillChange, changeSkillChange, keepSkillChange, stopSkillChange, useVersionChange } from "./skills";
import { SCHEDULED_CHANGES } from "./scheduled";
import { reminderChange } from "./reminders";
import { MEETING_CHANGES } from "./meetings";
import { createFileChange, editTextChange } from "./documents";
import { changeLayoutChange } from "./layouts";
import { addChartChange, editCellsChange } from "./sheets";
import { editSlidesChange } from "./slides";
import { messageChange, replyChange } from "./requests";
import { tellParentChange } from "./tell-parent";
import { tellParentsPatternChange } from "./tell-parents-pattern";
import { reportAbsenceChange } from "./cover";
import { arrangeCoverChange } from "./arrange-cover";
import { applyLeaveChange } from "./leave";
import type { AnyChangeSpec } from "./spec";

export * from "./spec";

export const CHANGES: readonly AnyChangeSpec[] = [
  diaryChange,
  parentDiaryChange,
  registerChange,
  marksChange,
  noticeChange,
  moveChange,
  testResultChange,
  signInChange,
  acceptChange,
  checkClaimsChange,
  decideClaimChange,
  buildListChange,
  endOfferChange,
  answerChange,
  ...SETUP_CHANGES,
  ...SETUP_LIST_CHANGES,
  ...SETUP_STAFF_CHANGES,
  ...SETUP_TEACHING_CHANGES,
  ...SETUP_DUTY_CHANGES,
  ...SETUP_KIND_CHANGES,
  ...SETUP_SETTINGS_CHANGES,
  ...SETUP_CALENDAR_CHANGES,
  ...SETUP_DEPARTMENT_CHANGES,
  ...SETUP_CLUB_CHANGES,
  ...CLUB_CHILDREN_CHANGES,
  keepSkillChange,
  changeSkillChange,
  useVersionChange,
  stopSkillChange,
  answerSkillChange,
  ...SCHEDULED_CHANGES,
  reminderChange,
  ...MEETING_CHANGES,
  createFileChange,
  editTextChange,
  editCellsChange,
  addChartChange,
  editSlidesChange,
  changeLayoutChange,
  messageChange,
  replyChange,
  tellParentChange,
  tellParentsPatternChange,
  reportAbsenceChange,
  arrangeCoverChange,
  applyLeaveChange,
  parentMessageChange,
  parentReplyChange,
];

const BY_TOOL = new Map(CHANGES.map((c) => [c.tool, c]));

export function changeSpec(tool: string): AnyChangeSpec | null {
  return BY_TOOL.get(tool) ?? null;
}
