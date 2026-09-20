import type { AttendanceStatus } from "@/app/actions/attendance";

export type Row = {
  student: {
    id: string;
    roll_no: string | null;
    full_name: string;
    position: number;
  };
  status: AttendanceStatus | null;
};

/**
 * Local optimistic update for "Mark all present".
 *
 * Mirrors the server action markAllPresent (app/actions/attendance.ts): it
 * only sets "present" for students who have NO status yet, and leaves anyone
 * already marked absent / on approved or medical leave untouched. The UI must
 * do the same — flipping every row to "present" would show a previously-absent
 * student as present while the database still records them absent, a lie that
 * silently reverts on the next reload.
 *
 * The server contract ("only marks unmarked students present") is locked by
 * the "preserves prior absent / leave statuses" test in attendance.test.ts;
 * this keeps the client in step with it.
 */
export function fillUnmarkedPresent(rows: Row[]): Row[] {
  return rows.map((row) =>
    row.status === null ? { ...row, status: "present" as const } : row,
  );
}

/**
 * What the bulk button says, and whether it can be pressed.
 *
 * The button only ever fills the unmarked, so its label must not promise "all"
 * once some students carry a mark: a teacher who marked one child absent and
 * then pressed "Mark all present" saw nothing happen and took the button for
 * broken. With nothing left to fill it is disabled rather than a silent no-op.
 * An empty roster keeps the button live so the server's "Add students" error
 * still reaches the teacher.
 */
export function bulkButton(rows: Row[]): { label: string; disabled: boolean } {
  const unmarked = rows.filter((row) => row.status === null).length;
  if (rows.length > 0 && unmarked === 0) {
    return { label: "Everyone is marked", disabled: true };
  }
  if (unmarked === rows.length) {
    return { label: "Mark all present", disabled: false };
  }
  return { label: "Mark the rest present", disabled: false };
}

/**
 * The line shown after a bulk press: how many were filled, and that the
 * others were left alone. `filled` is the server's count of rows it wrote.
 */
export function bulkResultMessage(filled: number, total: number): string {
  const kept = Math.max(total - filled, 0);
  if (filled === 0) {
    return "Everyone was already marked. Nothing changed.";
  }
  const marked = `Marked ${filled} ${filled === 1 ? "student" : "students"} present.`;
  if (kept === 0) return marked;
  return `${marked} ${kept} ${
    kept === 1 ? "student was already marked and was" : "students were already marked and were"
  } not changed.`;
}
