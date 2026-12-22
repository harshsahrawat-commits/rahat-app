import type { HomeworkItem } from "@/lib/homework/by-day";
import type { ChildHomework } from "@/lib/parent/homework";

/** A family's pieces as the shared list draws them: each under its subject, always with the teacher's name. */
export function homeworkItems(h: ChildHomework): HomeworkItem[] {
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
  }));
}
