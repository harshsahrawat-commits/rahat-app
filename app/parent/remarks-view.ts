import type { ChildRemarks, RemarkMeeting, RemarkRow } from "@/lib/parent/remarks";
import { dayInIndia } from "./results-view";
import { PARENT_COPY } from "./copy";

export type { ChildRemarks, RemarkMeeting, RemarkRow };

/**
 * What a family sees of their child's remarks (step 1's remarks flow): each
 * parent-teacher meeting's remarks under the day the Class teacher shared
 * them, the newest first, each remark under its subject, or "About Aarav as a
 * whole" for the Class teacher's, with its writer's name and the day it was
 * written beneath; several in one subject come in the order they were
 * written, so the family sees how things went over the term (Harsh, 5
 * December 2026, audit F-267). The words are the teacher's own, kept as they
 * were shared.
 *
 * Pure: no fetching and no drawing, so a test pins every rule.
 */

/** "Shared after the parent-teacher meeting, 21 Nov 2026", the day as it was in India. */
export function meetingHeading(meeting: RemarkMeeting): string {
  return PARENT_COPY.remarks.meeting(dayInIndia(meeting.sharedAt));
}

/** The subject, or "About Aarav as a whole" for the remark about the child as a whole. */
export function remarkTitle(remark: RemarkRow, firstName: string): string {
  return remark.subject ?? PARENT_COPY.remarks.whole(firstName);
}

/** "Written by Priya Sharma on 10 Dec 2026", the day as it was in India. */
export function remarkByline(remark: RemarkRow): string {
  return PARENT_COPY.remarks.by(remark.writtenBy, dayInIndia(remark.writtenAt));
}
