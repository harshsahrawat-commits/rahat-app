// The list of what stays and what goes once a child has left for the school's
// time (docs/leavers-details.md, "Stays or goes") and the check that keeps it
// whole: a new table that holds something about a child or his family cannot
// merge until the list says which. The schema is read from
// supabase/migrations, so a new migration's table is checked the moment it is
// written.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { liveTables, migrationsSql } from "./schema-people";
import { HANGS_WITHOUT_WORDS, NOTHING_NEW_AFTER, hangingTablesNotDated, readStaysOrGoes, staysOrGoesProblems, tablesNotDated, tablesNotSaid } from "./stays-or-goes";

/** A document with the rows given, in the list's own layout. */
function doc(rows: string[]): string {
  return [
    "## Stays or goes",
    "",
    "| Table | After the school's time | What stays or goes | Decided |",
    "| --- | --- | --- | --- |",
    ...rows,
    "",
    "## After the list",
  ].join("\n");
}

const PEOPLE =
  "create table public.staff (id uuid primary key);\n" +
  "create table public.students (id uuid primary key);\n" +
  "create table public.guardians (id uuid primary key);\n";
const PEOPLE_ROWS = [
  "| students | part | His name stays; his Aadhaar number goes. | the owner, 22 December 2026 |",
  "| guardians | waits | His parents' phones. | #1715 |",
];

describe("a new table that holds something about a child cannot merge until the list says whether it stays or goes", () => {
  const tables = liveTables(
    PEOPLE +
      "create table public.library_loans (id uuid, student_id uuid references public.students (id), given_by uuid references public.staff (id));\n" +
      "create table public.staff_lockers (id uuid, staff_id uuid references public.staff (id));",
  );

  it("fails while the list has no line for the new table, and asks nothing about a table that names only staff", () => {
    expect(tablesNotSaid(tables, readStaysOrGoes(doc(PEOPLE_ROWS)))).toEqual(["library_loans"]);
  });

  it("passes once the list says that library loans go", () => {
    const list = readStaysOrGoes(doc([...PEOPLE_ROWS, "| library_loans | goes | The books he borrowed. | our reading |"]));
    expect(tablesNotSaid(tables, list)).toEqual([]);
    expect(staysOrGoesProblems(list, tables)).toEqual([]);
  });

  it("asks for a line for the child's own record and his parents' records too", () => {
    expect(tablesNotSaid(tables, readStaysOrGoes(doc([])))).toEqual(["guardians", "library_loans", "students"]);
  });

  it("asks about a table that names only a parent, and one whose row says beside it what it names", () => {
    const more = liveTables(
      PEOPLE +
        "create table public.parent_cards (id uuid, guardian_id uuid references public.guardians (id));\n" +
        "create table public.history (id uuid, entity_type text, entity_id uuid);",
    );
    expect(tablesNotSaid(more, readStaysOrGoes(doc(PEOPLE_ROWS)))).toEqual(["history", "parent_cards"]);
  });
});

describe("a line of the list is refused", () => {
  const tables = liveTables(PEOPLE + "create table public.marks (id uuid, student_id uuid references public.students (id));");

  it("when it says neither stays, goes, part nor waits, when it does not say what or who decided, and when a table is listed twice", () => {
    const list = readStaysOrGoes(
      doc([...PEOPLE_ROWS, "| marks | maybe | His marks. | the owner |", "| marks | stays | His marks. | the owner |", "| old_marks | stays | | |"]),
    );
    expect(staysOrGoesProblems(list, tables)).toEqual([
      "marks: 'maybe' is not one of stays, goes, part, waits",
      "marks: listed twice",
      "old_marks: say what stays or goes",
      "old_marks: say who decided",
      "old_marks: no such table in supabase/migrations",
    ]);
  });

  it("when it waits without naming the issue that settles it, or names a table that holds nothing about a child", () => {
    const list = readStaysOrGoes(doc([...PEOPLE_ROWS, "| marks | waits | His marks. | not yet |", "| staff | stays | Her record. | the owner |"]));
    expect(staysOrGoesProblems(list, tables)).toEqual([
      "marks: a line that waits names the issue that settles it, such as #1715",
      "staff: this table names no child or family",
    ]);
  });
});

describe("nothing is deleted within a year of being written", () => {
  const list = readStaysOrGoes(doc(["| notes | goes | His notes. | x |", "| visits | goes | Opening his page. | x |", "| remarks | part | Some of them. | x |", "| marks | stays | His marks. | x |"]));
  const reads = (tables: string[]) =>
    `create or replace function public.child_details_last_written(s uuid) returns timestamptz as $$\n${tables.map((t) => `select 1 from public.${t} x`).join(" union all ")};\n$$;\n`;

  it("names a table that goes, in full or in part, when the due day does not wait for what is written in it", () => {
    expect(tablesNotDated(list, reads(["notes"]), { visits: "nothing is written" })).toEqual(["remarks"]);
    expect(tablesNotDated(list, reads(["notes", "remarks"]), {})).toEqual(["visits"]);
  });

  it("goes by the newest version of the function, and fails when there is none", () => {
    expect(tablesNotDated(list, reads(["notes", "remarks", "visits"]) + reads(["remarks", "visits"]), {})).toEqual(["notes"]);
    expect(() => tablesNotDated(list, "create table public.notes (id uuid);", {})).toThrow(/child_details_last_written/);
  });

  it("names a table that hangs from one that goes, such as the comments on a working document, however far down it hangs, and leaves alone one that hangs from what stays", () => {
    const tables = liveTables(
      PEOPLE +
        "create table public.notes (id uuid, student_id uuid references public.students (id));\n" +
        "create table public.marks (id uuid, student_id uuid references public.students (id));\n" +
        "create table public.note_comments (id uuid, note_id uuid references public.notes (id), body text);\n" +
        "create table public.note_comment_answers (id uuid, comment_id uuid references public.note_comments (id), body text);\n" +
        "create table public.mark_checks (id uuid, mark_id uuid references public.marks (id));\n",
    );
    expect(hangingTablesNotDated(tables, list, reads(["notes"]), {})).toEqual(["note_comment_answers", "note_comments"]);
    expect(hangingTablesNotDated(tables, list, reads(["notes", "note_comments"]), { note_comment_answers: "Rahat's own" })).toEqual([]);
  });
});

describe("Rahat's own database and its list of what stays and what goes", () => {
  const migrations = migrationsSql(join(process.cwd(), "supabase", "migrations"));
  const tables = liveTables(migrations);
  const list = readStaysOrGoes(readFileSync(join(process.cwd(), "docs", "leavers-details.md"), "utf8"));
  const rule = (table: string) => list.find((r) => r.table === table)?.rule;

  it("says for every table that holds something about a child or his family whether it stays or goes", () => {
    expect(tablesNotSaid(tables, list)).toEqual([]);
  });

  it("has no line that is wrong, doubled or about a table that is gone", () => {
    expect(staysOrGoesProblems(list, tables)).toEqual([]);
  });

  it("waits a year after the last thing written about a child in every table that goes, or says why nothing new can be written there", () => {
    expect(tablesNotDated(list, migrations)).toEqual([]);
    for (const table of Object.keys(NOTHING_NEW_AFTER)) expect(["goes", "part"], table).toContain(rule(table));
  });

  it("waits a year after what is written in a table that hangs from one that goes too, such as a comment on a working document, or says why no words of anyone's are there", () => {
    expect(hangingTablesNotDated(tables, list, migrations)).toEqual([]);
    // Each reason is about a table that still hangs from one that goes.
    expect(hangingTablesNotDated(tables, list, migrations, {})).toEqual(Object.keys(HANGS_WITHOUT_WORDS).sort());
  });

  it("keeps report cards and marks, the transfer certificate and other issued documents, and fee receipts, as the owner chose", () => {
    for (const table of ["marks", "report_card_entries", "issued_documents", "signed_copies", "fee_payments"]) {
      expect(rule(table), table).toBe("stays");
    }
  });

  it("lets health details, staff notes, messages with the family and daily attendance go, as the owner chose", () => {
    for (const table of ["student_health", "student_health_notes", "student_emergency_contacts", "record_notes", "requests", "request_recipients", "attendance"]) {
      expect(rule(table), table).toBe("goes");
    }
  });
});
