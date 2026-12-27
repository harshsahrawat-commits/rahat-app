import type { HomeworkItem } from "@/lib/homework/by-day";
import type { ChildHomework } from "@/lib/parent/homework";

/** A piece on the family's page, with what "Hand in" under it starts from. */
export type FamilyHomeworkItem = HomeworkItem & {
  /** Whether the family can hand it in through Rahat now. */
  canHandIn: boolean;
  /** What they handed in before, by the upload a new hand-in names to keep it. */
  kept: { fileId: string; name: string }[];
};

/** A family's pieces as the shared list draws them: each under its subject, always with the teacher's name. */
export function homeworkItems(h: ChildHomework): FamilyHomeworkItem[] {
  return h.homework.map((p) => ({
    id: p.homeworkId,
    title: p.subject,
    body: p.body,
    dueOn: p.dueOn,
    setBy: p.setBy,
    setAt: p.setAt,
    changedAt: p.changedAt,
    notDoneAt: p.notDoneAt,
    files: p.files.map((f) => ({ id: f.fileId, name: f.name })),
    handedIn: p.handedIn && { at: p.handedIn.at, changedAt: p.handedIn.changedAt, files: p.handedIn.files.map((f) => ({ id: f.fileId, name: f.name })) },
    canHandIn: p.canHandIn,
    kept: (p.handedIn?.files ?? []).map((f) => ({ fileId: f.uploadId, name: f.name })),
  }));
}
