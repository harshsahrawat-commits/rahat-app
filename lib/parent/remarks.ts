/**
 * A child's remarks as the parent endpoints hand them on (step 1's remarks
 * flow): the contract of GET /api/parent/children/[studentId]/remarks, which
 * the web app's child page and, later, the phone apps read.
 *
 * Parents read remarks only once the Class teacher has shared them after the
 * parent-teacher meeting, and then for good (the owner, 30 October 2026). The
 * Class teacher shares every remark of her Section in one go, so the remarks
 * shared together are that meeting's, and they come grouped that way: the
 * newest meeting first, the remark about the child as a whole before the
 * subjects, each with its writer's name.
 *
 * Built field by field from `parent_child_remarks()`, so a function that grows
 * a column never widens what a family is sent.
 */

import type { Database } from "@/lib/supabase/database.types";

type RemarksRpcRow = Database["public"]["Functions"]["parent_child_remarks"]["Returns"][number];

/** One shared remark, as a family sees it. */
export type RemarkRow = {
  remarkId: string;
  /** The teacher's name as it was when the remark was shared. */
  writtenBy: string;
  /** Empty for the remark about the child as a whole. */
  subject: string | null;
  body: string;
};

/** The remarks the Class teacher shared together after one meeting. */
export type RemarkMeeting = {
  sharedAt: string;
  remarks: RemarkRow[];
};

export type ChildRemarks = {
  /** Newest first. */
  meetings: RemarkMeeting[];
};

export function toChildRemarks(rows: readonly RemarksRpcRow[]): ChildRemarks {
  // The function already orders the rows (newest meeting first, the child as
  // a whole before the subjects), so grouping keeps that order.
  const meetings: RemarkMeeting[] = [];
  for (const r of rows) {
    const remark: RemarkRow = {
      remarkId: r.remark_id,
      writtenBy: r.written_by,
      subject: r.subject,
      body: r.body,
    };
    const last = meetings[meetings.length - 1];
    if (last && last.sharedAt === r.shared_at) last.remarks.push(remark);
    else meetings.push({ sharedAt: r.shared_at, remarks: [remark] });
  }
  return { meetings };
}
