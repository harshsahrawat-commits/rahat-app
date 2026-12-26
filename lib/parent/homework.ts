/**
 * A child's homework as the parent endpoints hand it on (the owner, 22
 * December 2026): the contract of GET /api/parent/children/[studentId]/homework,
 * which the web app's child page and, later, the phone apps read.
 *
 * What the child's own teachers set for the classes he is in, in their words,
 * with the day it is due, from 30 days back onwards; `today` is the day in
 * India the answer was given, so a phone with a wrong clock still says
 * "Tomorrow" on the right piece.
 *
 * Built field by field from `parent_child_homework()`, so a function that
 * grows a column never widens what a family is sent.
 */

import type { Database, Json } from "@/lib/supabase/database.types";

type HomeworkRpcRow = Database["public"]["Functions"]["parent_child_homework"]["Returns"][number];

/** A worksheet or photo on a piece. */
export type HomeworkFile = { fileId: string; name: string; type: string };

export type HomeworkRow = {
  homeworkId: string;
  subject: string;
  body: string;
  dueOn: string;
  setBy: string;
  setAt: string;
  /** When the teacher last changed it; null while it stands as it was set. */
  changedAt: string | null;
  /** When his teacher marked it Not done, from its due day on; null for homework he did or nobody checked. */
  notDoneAt: string | null;
  files: HomeworkFile[];
};

export type ChildHomework = {
  today: string;
  /** By due day, the earliest first. */
  homework: HomeworkRow[];
};

/** The worksheets the database's two child reads hand back as one value (parent_child_homework(), child_homework()). */
export function homeworkFilesOf(files: Json): HomeworkFile[] {
  if (!Array.isArray(files)) return [];
  return files.flatMap((f) => {
    if (typeof f !== "object" || f === null || Array.isArray(f)) return [];
    const { id, name, type } = f;
    return typeof id === "string" && typeof name === "string" && typeof type === "string" ? [{ fileId: id, name, type }] : [];
  });
}

export function toChildHomework(rows: readonly HomeworkRpcRow[], today: string): ChildHomework {
  return {
    today,
    homework: rows.map((r) => ({
      homeworkId: r.homework_id,
      subject: r.subject,
      body: r.body,
      dueOn: r.due_on,
      setBy: r.set_by_name,
      setAt: r.set_at,
      changedAt: r.changed_at,
      notDoneAt: r.not_done_at,
      files: homeworkFilesOf(r.files),
    })),
  };
}
