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
 * Beside each piece stands what the family handed in through Rahat, and
 * whether they can now (parent_child_handed_in(), migration 20261224180000):
 * only where the school takes homework online too. A piece with nothing handed
 * in may have been handed in on paper, so nothing here says it is missing.
 *
 * Built field by field from the two functions, so one that grows a column
 * never widens what a family is sent.
 */

import type { Database, Json } from "@/lib/supabase/database.types";

type HomeworkRpcRow = Database["public"]["Functions"]["parent_child_homework"]["Returns"][number];
type HandedInRpcRow = Database["public"]["Functions"]["parent_child_handed_in"]["Returns"][number];

/** A worksheet or photo on a piece. */
export type HomeworkFile = { fileId: string; name: string; type: string };

/** A photo or PDF a family handed in: `fileId` is what it is opened by, `uploadId` what a new hand-in names to keep it. */
export type HandedInFile = HomeworkFile & { uploadId: string };

/** What a family handed in for one piece, and when they last put other files in its place. */
export type HandedIn = { at: string; changedAt: string | null; files: HandedInFile[] };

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
  /** Whether the family can hand it in through Rahat now: the school takes homework online too, and the child is still at it. */
  canHandIn: boolean;
  /** What the family handed in through Rahat; null for nothing. */
  handedIn: HandedIn | null;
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

/** One child's handed-in work as the database's three reads of it hand it back (homework_handed_in_of()); null where nothing was handed in. */
export function handedInOf(row: { handed_in_at: string | null; changed_at: string | null; files: Json } | undefined): HandedIn | null {
  if (!row?.handed_in_at) return null;
  const uploads = new Map(
    (Array.isArray(row.files) ? row.files : []).flatMap((f) =>
      typeof f === "object" && f !== null && !Array.isArray(f) && typeof f.id === "string" && typeof f.file === "string" ? [[f.id, f.file] as const] : [],
    ),
  );
  return {
    at: row.handed_in_at,
    changedAt: row.changed_at,
    files: homeworkFilesOf(row.files).flatMap((f) => {
      const uploadId = uploads.get(f.fileId);
      return uploadId ? [{ ...f, uploadId }] : [];
    }),
  };
}

export function toChildHomework(rows: readonly HomeworkRpcRow[], handedIn: readonly HandedInRpcRow[], today: string): ChildHomework {
  const beside = new Map(handedIn.map((h) => [h.homework_id, h] as const));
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
      canHandIn: beside.get(r.homework_id)?.can_hand_in === true,
      handedIn: handedInOf(beside.get(r.homework_id)),
    })),
  };
}
