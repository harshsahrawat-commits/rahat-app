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
 * subjects, each with its writer's name and the day it was written. A teacher
 * may write several about one subject through the term (Harsh, 5 December
 * 2026, audit F-267); they come in the order they were written.
 *
 * Built field by field from `parent_child_remarks()`, so a function that grows
 * a column never widens what a family is sent.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { readData } from "@/lib/supabase/read-guard";

type RemarksRpcRow = Database["public"]["Functions"]["parent_child_remarks"]["Returns"][number];

/** The most rows one request answers (supabase/config.toml, max_rows). */
const PAGE = 1000;

/**
 * Every shared remark about the child, page after page in the function's own
 * order, until a page comes back empty. A teacher may write several remarks
 * in a subject through the term (Harsh, 5 December 2026, audit F-267), so a
 * child's remarks over the years can pass the 1,000 rows one request answers,
 * and one request would drop the oldest meetings without a word. A failed
 * page throws (readData()).
 */
export async function readChildRemarkRows(db: SupabaseClient<Database>, studentId: string): Promise<RemarksRpcRow[]> {
  const rows: RemarksRpcRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const page =
      readData(
        await db
          .rpc("parent_child_remarks", { stu: studentId })
          .order("shared_at", { ascending: false })
          .order("subject", { ascending: true, nullsFirst: true })
          .order("written_at", { ascending: true })
          .order("written_by", { ascending: true })
          .order("remark_id", { ascending: true })
          .range(from, from + PAGE - 1),
      ) ?? [];
    if (page.length === 0) return rows;
    rows.push(...page);
  }
}

/** One shared remark, as a family sees it. */
export type RemarkRow = {
  remarkId: string;
  /** The teacher's name as it was when the remark was shared. */
  writtenBy: string;
  /** Empty for the remark about the child as a whole. */
  subject: string | null;
  body: string;
  /** When the teacher wrote it (an ISO time); the screens show its day in India. */
  writtenAt: string;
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
      writtenAt: r.written_at,
    };
    const last = meetings[meetings.length - 1];
    if (last && last.sharedAt === r.shared_at) last.remarks.push(remark);
    else meetings.push({ sharedAt: r.shared_at, remarks: [remark] });
  }
  return { meetings };
}
