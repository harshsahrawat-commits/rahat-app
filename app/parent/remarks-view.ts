import type { ChildRemarks, RemarkMeeting, RemarkRow } from "@/lib/parent/remarks";
import { dayInIndia } from "./results-view";
import { PARENT_COPY } from "./copy";

export type { ChildRemarks, RemarkMeeting, RemarkRow };

/**
 * What a family sees of their child's remarks (step 1's remarks flow): each
 * parent-teacher meeting's remarks under the day the Class teacher shared
 * them, the newest first, each remark under its subject, or "About Aarav as a
 * whole" for the Class teacher's, with its writer's name beneath. The words
 * are the teacher's own, kept as they were shared.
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
