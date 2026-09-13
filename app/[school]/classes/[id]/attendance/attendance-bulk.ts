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
