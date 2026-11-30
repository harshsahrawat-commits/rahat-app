// The registry of every link a person can have (docs/leaving.md, "Every link
// a person can have") and the check that keeps it whole: check 9 of the
// leaving plan (docs/leaving-plan.md, section 8), "A new table that names a
// member of staff, a child or a family cannot merge until it says what
// happens on a last day". The schema is read from supabase/migrations, so a
// new migration's table is checked the moment it is written.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { linksMissingFromRegistry, readRegistry, registryProblems } from "./every-link";
import { liveTables, migrationsSql, personColumns } from "./schema-people";

const REGISTRY_DOC = join(process.cwd(), "docs", "leaving.md");

/** A registry document with the rows given, in the table's own layout. */
function doc(rows: string[]): string {
  return [
    "## Every link a person can have",
    "",
    "| Table | Column | Who | On a last day | What happens | Where |",
    "| --- | --- | --- | --- | --- | --- |",
    ...rows,
    "",
    "## After the table",
  ].join("\n");
}

describe("check 9: a new table that names a member of staff, a child or a family cannot merge until it says what happens on a last day", () => {
  const schema =
    "create table public.staff (id uuid primary key);\n" +
    "create table public.bus_routes (id uuid primary key, driver_staff_id uuid references public.staff (id));";

  it("fails while the list of every link has no line for the new table", () => {
    expect(linksMissingFromRegistry(liveTables(schema), readRegistry(doc([])))).toEqual([
      { table: "bus_routes", column: "driver_staff_id", who: "staff" },
    ]);
  });

  it("passes once the list says what happens to it on a last day", () => {
    const registry = readRegistry(
      doc(["| bus_routes | driver_staff_id | staff | moves | The route goes to the next driver. | L7 |"]),
    );
    expect(linksMissingFromRegistry(liveTables(schema), registry)).toEqual([]);
  });

  it("finds a child, a family and a sign-in, as well as a member of staff", () => {
    const sql =
      "create table public.students (id uuid primary key, school_id uuid);\n" +
      "create table public.guardians (id uuid primary key, school_id uuid);\n" +
      "create table public.fee_dues (id uuid primary key, school_id uuid not null, student_id uuid not null,\n" +
      "  payer_id uuid references public.guardians (id), noted_by uuid references auth.users (id),\n" +
      "  foreign key (student_id, school_id) references public.students (id, school_id));";
    expect(linksMissingFromRegistry(liveTables(sql), readRegistry(doc([])))).toEqual([
      { table: "fee_dues", column: "student_id", who: "child" },
      { table: "fee_dues", column: "payer_id", who: "family" },
      { table: "fee_dues", column: "noted_by", who: "account" },
    ]);
  });
});

describe("reading the database's tables from the migrations", () => {
  it("follows a column that a later migration adds, removes or renames", () => {
    const sql =
      "create table public.staff (id uuid primary key);\n" +
      "create table public.trips (id uuid primary key, leader uuid references public.staff (id));\n" +
      "alter table public.trips add column if not exists checked_by uuid references public.staff (id);\n" +
      "alter table public.trips rename column leader to leader_staff_id;\n" +
      "alter table public.trips drop column checked_by;";
    expect(personColumns(liveTables(sql))).toEqual([{ table: "trips", column: "leader_staff_id", who: "staff" }]);
  });

  it("forgets a removed table, and reads a table made again from scratch", () => {
    const sql =
      "create table public.staff (id uuid primary key);\n" +
      "create table public.old_rota (id uuid, staff_id uuid references public.staff);\n" +
      "drop table public.old_rota cascade;\n" +
      "create table public.marks (id uuid, staff_id uuid references public.staff (id));\n" +
      "drop table if exists public.marks;\n" +
      "create table public.marks (id uuid, school_id uuid);";
    expect([...liveTables(sql).keys()].sort()).toEqual(["public.marks", "public.staff"]);
    expect(personColumns(liveTables(sql))).toEqual([]);
  });

  it("does not take the school's own column for a person when one link names both", () => {
    const sql =
      "create table public.students (id uuid primary key, school_id uuid, unique (id, school_id));\n" +
      "create table public.places (id uuid, school_id uuid not null, student_id uuid not null);\n" +
      "alter table public.places add constraint places_child foreign key (student_id, school_id)\n" +
      "  references public.students (id, school_id) on delete restrict;";
    expect(personColumns(liveTables(sql))).toEqual([{ table: "places", column: "student_id", who: "child" }]);
  });

  it("finds a person from the column's name, such as approved_by, when nothing else says who it is", () => {
    const sql = "create table public.kinds (id uuid, approved_by uuid, school_id uuid, class_level_ids uuid[]);";
    expect(personColumns(liveTables(sql))).toEqual([{ table: "kinds", column: "approved_by", who: "account" }]);
  });

  it("follows the shorter ways of renaming or removing a column, a renamed table and names in quotes", () => {
    const sql =
      'create table "public"."staff" (id uuid primary key);\n' +
      'create table "public"."bus" (id uuid, leader uuid references "public"."staff" (id), helper uuid references public.staff (id));\n' +
      "alter table public.bus rename leader to leader_staff_id;\n" +
      "alter table public.bus drop helper;\n" +
      "alter table public.bus drop constraint bus_pkey;\n" +
      "alter table public.bus rename constraint bus_x to bus_y;\n" +
      "alter table public.bus rename to bus_routes;";
    expect([...liveTables(sql).keys()].sort()).toEqual(["public.bus_routes", "public.staff"]);
    expect(personColumns(liveTables(sql))).toEqual([{ table: "bus_routes", column: "leader_staff_id", who: "staff" }]);
  });

  it("finds a link that says beside it what it names, a child, a member of staff or something else", () => {
    const sql =
      "create table public.visits (id uuid, subject_kind text, subject_id uuid, item_type text, item_id uuid, file_id uuid, content_type text);\n" +
      "create table public.meeting_invites (id uuid, audience text not null, targets uuid[] not null default '{}');";
    expect(personColumns(liveTables(sql))).toEqual([
      { table: "meeting_invites", column: "targets", who: "several" },
      { table: "visits", column: "subject_id", who: "several" },
      { table: "visits", column: "item_id", who: "several" },
    ]);
  });

  it("ignores tables written only inside notes, quoted text or functions", () => {
    const sql =
      "create table public.staff (id uuid primary key);\n" +
      "-- create table public.ghost (staff_id uuid references public.staff);\n" +
      "/* create table public.ghost2 (staff_id uuid references public.staff); /* nested */ still a comment */\n" +
      "create table public.files (id uuid, kind text default 'image/*', note text default 'it''s; done');\n" +
      "create function public.f() returns void language plpgsql as $$ begin\n" +
      "  create table public.ghost3 (staff_id uuid references public.staff);\n" +
      "end $$;\n" +
      "create table public.notes (id uuid, writer_staff_id uuid references public.staff (id));";
    expect([...liveTables(sql).keys()].sort()).toEqual(["public.files", "public.notes", "public.staff"]);
    expect(personColumns(liveTables(sql))).toEqual([{ table: "notes", column: "writer_staff_id", who: "staff" }]);
  });
});

describe("reading the list of every link", () => {
  it("refuses a line whose rule is not one of the seven, or that is open without naming the step that settles it", () => {
    const registry = readRegistry(
      doc([
        "| lessons | staff_id | staff | forgotten | Nothing. | |",
        "| notices | sender_staff_id | staff | open | Nobody follows up. | |",
        "| lessons | staff_id | staff | kept | Twice. | |",
      ]),
    );
    expect(registryProblems(registry, new Map())).toEqual([
      "lessons.staff_id: 'forgotten' is not a rule (kept, ends, moves, stops, erased, closes, open)",
      "lessons.staff_id: no such table in supabase/migrations",
      "notices.sender_staff_id: an open link names the plan step or issue that settles it under Where",
      "notices.sender_staff_id: no such table in supabase/migrations",
      "lessons.staff_id: listed twice",
    ]);
  });

  it("refuses a line that names the wrong kind of person, or a column that names nobody", () => {
    const tables = liveTables(
      "create table public.students (id uuid primary key);\n" +
        "create table public.fee_dues (id uuid, student_id uuid references public.students (id), noted_by uuid references auth.users (id), amount numeric);",
    );
    const registry = readRegistry(
      doc([
        "| fee_dues | student_id | staff | ends | The due ends. | |",
        "| fee_dues | noted_by | team | kept | A record of who did it. | |",
        "| fee_dues | amount | child | kept | Kept. | |",
      ]),
    );
    expect(registryProblems(registry, tables)).toEqual([
      "fee_dues.student_id: the schema says this names a child, not staff",
      "fee_dues.amount: the schema does not see a person here; a column that holds a person's id with no key to say so is named in lib/leaving/schema-people.ts first",
    ]);
  });

  it("refuses a line for a column the database does not have", () => {
    const tables = liveTables("create table public.lessons (id uuid, staff_id uuid);");
    const registry = readRegistry(doc(["| lessons | teacher_id | staff | kept | The lesson keeps her name. | |"]));
    expect(registryProblems(registry, tables)).toEqual(["lessons.teacher_id: no such column in supabase/migrations"]);
  });
});

describe("Rahat's own database and its list of every link", () => {
  const tables = liveTables(migrationsSql(join(process.cwd(), "supabase", "migrations")));
  const registry = readRegistry(readFileSync(REGISTRY_DOC, "utf8"));

  it("reads every table the app knows the database has", () => {
    const types = readFileSync(join(process.cwd(), "lib", "supabase", "database.types.ts"), "utf8");
    const schema = types.indexOf("\n  public: {");
    const typed = types.slice(types.indexOf("    Tables: {", schema), types.indexOf("    Views: {", schema));
    const names = [...typed.matchAll(/^ {6}([a-z_]+): \{$/gm)].map((m) => `public.${m[1]}`);
    expect(names.length).toBeGreaterThan(100);
    expect(names.filter((t) => !tables.has(t))).toEqual([]);
  });

  it("reads every column the app knows the database has, so no person can hide in a column it missed", () => {
    const types = readFileSync(join(process.cwd(), "lib", "supabase", "database.types.ts"), "utf8");
    const schema = types.indexOf("\n  public: {");
    const typed = types.slice(types.indexOf("    Tables: {", schema), types.indexOf("    Views: {", schema));
    const unread: string[] = [];
    let compared = 0;
    for (const m of typed.matchAll(/^ {6}([a-z_]+): \{\n {8}Row: \{\n([\s\S]*?)\n {8}\}/gm)) {
      compared++;
      const columns = tables.get(`public.${m[1]}`);
      for (const c of m[2]!.matchAll(/^ {10}([a-z_][a-z0-9_]*)\??:/gm)) if (!columns?.has(c[1]!)) unread.push(`${m[1]}.${c[1]}`);
    }
    expect(compared).toBeGreaterThan(100);
    expect(unread, "lib/leaving/schema-people.ts did not read these columns from supabase/migrations").toEqual([]);
  });

  it("has a line for every column that names a member of staff, a child, a family or a sign-in", () => {
    const missing = linksMissingFromRegistry(tables, registry).map((l) => `${l.table}.${l.column} (${l.who})`);
    expect(
      missing,
      "These columns name a person, and docs/leaving.md does not say what happens to them on the person's last day. " +
        "Add a row for each to its table 'Every link a person can have'.",
    ).toEqual([]);
  });

  it("has lines only for columns that exist and name a person, each with a rule", () => {
    expect(registryProblems(registry, tables)).toEqual([]);
  });
});
