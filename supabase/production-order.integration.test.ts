/**
 * A database change with a lower number than one already live goes in without
 * being re-dated, and a fresh database built from main still matches
 * production (check 6 of the plan for groups, 26 December 2026;
 * docs/operations.md, "Several changes in one group"). When this change
 * brings such a late number, the whole database is built twice, once in the
 * order production receives the files and once by number, and every table,
 * column, rule, function and grant compared. With no late number there is
 * nothing to compare, and only the small databases below are built.
 *
 * Self-skips when RLS_TEST_DATABASE_URL is unset, so `npm test` stays green
 * with no database; `npm run test:rls` and the CI job set it.
 */

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";
import { describe, expect, it } from "vitest";
import { testLimit } from "../lib/test-time";
import { freshDatabase, readMigration, repositoryMigrations } from "../scripts/school-import/test-database";
import { describeDatabase, differences, lateMigrations, migrationsOnMain, productionOrder } from "./production-order";

const BASE = process.env.RLS_TEST_DATABASE_URL;
const dbDescribe = BASE ? describe : describe.skip;

type Migration = { name: string; sql: string };

/** Builds one database in the given order and describes everything in it. */
async function built(name: string, migrations: Migration[], bucket = true): Promise<Map<string, string>> {
  const db = new pg.Client({ connectionString: await freshDatabase(BASE!, name, migrations, bucket) });
  await db.connect();
  try {
    return await describeDatabase(db);
  } finally {
    await db.end();
  }
}

describe("which changes arrive late", () => {
  const main = ["20261222210000_settings.sql", "20261223100000_certificates.sql"];

  it("names the ones numbered below the newest on main, and puts them after everything main holds", () => {
    const all = [...main, "20261222230000_fee_certificate.sql", "20261224000000_library.sql"].sort();
    expect(lateMigrations(all, main)).toEqual(["20261222230000_fee_certificate.sql"]);
    expect(productionOrder(all, main)).toEqual([...main, "20261222230000_fee_certificate.sql", "20261224000000_library.sql"]);
  });

  it("finds none when every new number is higher", () => {
    expect(lateMigrations([...main, "20261224000000_library.sql"], main)).toEqual([]);
  });

  it("reads main's list from the file CI writes, and fails in CI without one rather than comparing nothing", () => {
    const folder = mkdtempSync(path.join(tmpdir(), "main-migrations-"));
    const file = path.join(folder, "list.txt");
    writeFileSync(file, main.map((name) => `supabase/migrations/${name}\n`).join(""));
    expect(migrationsOnMain({ CI: "true", MAIN_MIGRATIONS_FILE: file })).toEqual(main);
    expect(() => migrationsOnMain({ CI: "true" })).toThrow("MAIN_MIGRATIONS_FILE is not set");
    writeFileSync(file, "");
    expect(() => migrationsOnMain({ CI: "true", MAIN_MIGRATIONS_FILE: file })).toThrow("No migration was found on main");
  });

  it("is told main's list by the RLS integration check", () => {
    const ci = readFileSync(path.join(__dirname, "..", ".github", "workflows", "ci.yml"), "utf8");
    const job = ci.slice(ci.indexOf("\n  rls-integration:"));
    const step = job.slice(job.indexOf("- name: List the migrations main holds"), job.indexOf("- name: RLS integration tests"));
    expect(step).toContain('git ls-tree --name-only "$main" supabase/migrations/ > "$RUNNER_TEMP/main-migrations.txt"');
    expect(step).toContain('echo "MAIN_MIGRATIONS_FILE=$RUNNER_TEMP/main-migrations.txt" >> "$GITHUB_ENV"');
    expect(step).not.toContain("if:");
    const scripts = JSON.parse(readFileSync(path.join(__dirname, "..", "package.json"), "utf8")).scripts;
    expect(scripts["test:rls"]).toContain("supabase/production-order.integration.test.ts");
  });

  it("lists main's own migrations also when someone starts the check by hand on a branch", () => {
    const ci = readFileSync(path.join(__dirname, "..", ".github", "workflows", "ci.yml"), "utf8");
    const step = ci.slice(ci.indexOf("- name: List the migrations main holds"));
    const script = step.slice(step.indexOf("run: |") + 6, step.indexOf("\n\n")).replace(/^ {10}/gm, "");
    const root = mkdtempSync(path.join(tmpdir(), "main-list-"));
    const git = (folder: string, ...args: string[]) =>
      execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd: path.join(root, folder), encoding: "utf8" }).trim();
    const commit = (name: string) => {
      writeFileSync(path.join(root, "origin", "supabase", "migrations", name), "select 1;");
      git("origin", "add", ".");
      git("origin", "commit", "-qm", name);
      return git("origin", "rev-parse", "HEAD");
    };
    mkdirSync(path.join(root, "origin", "supabase", "migrations"), { recursive: true });
    git("origin", "init", "-q", "-b", "main");
    commit(main[0]);
    git("origin", "checkout", "-qb", "branch");
    commit("20260101000000_late.sql");
    const head = commit("20270101000000_later.sql");
    git("origin", "checkout", "-q", "--detach", "main");
    git("origin", "merge", "-q", "--no-ff", "-m", "trial merge", "branch");
    const trial = git("origin", "rev-parse", "HEAD");
    git("origin", "update-ref", "refs/pull/1/merge", trial);
    git("origin", "config", "uploadpack.allowAnySHA1InWant", "true");
    for (const [event, sha] of [["workflow_dispatch", head], ["pull_request", trial]]) {
      const clone = `clone-${event}`;
      mkdirSync(path.join(root, clone));
      git(clone, "init", "-q");
      git(clone, "remote", "add", "origin", `file://${path.join(root, "origin")}`);
      git(clone, "fetch", "-q", "--depth=1", "origin", sha);
      git(clone, "checkout", "-q", "--detach", sha);
      execFileSync("bash", ["-e", "-c", script], {
        cwd: path.join(root, clone),
        env: { ...process.env, GITHUB_EVENT_NAME: event, GITHUB_SHA: sha, RUNNER_TEMP: path.join(root, clone), GITHUB_ENV: path.join(root, clone, "env") },
        stdio: "ignore",
      });
      expect(migrationsOnMain({ MAIN_MIGRATIONS_FILE: path.join(root, clone, "main-migrations.txt") }), event).toEqual([main[0]]);
    }
  });
});

dbDescribe("a change with a lower number than one already live", () => {
  it(
    "leaves production the same as a fresh database built from main",
    async () => {
      const all = repositoryMigrations();
      const main = migrationsOnMain();
      const late = lateMigrations(all, main);
      if (late.length === 0) return;
      const files = (names: string[]) => names.map((name) => ({ name, sql: readMigration(name) }));
      const [production, fresh] = await Promise.all([
        built("late_production", files(productionOrder(all, main))),
        built("late_fresh", files(all)),
      ]);
      expect(
        differences(production, fresh),
        `${late.join(", ")} came after a higher number that is already live, and production would not match a fresh database in these. Give the change a number above main's newest`,
      ).toEqual([]);
    },
    testLimit(600_000),
  );

  // Small databases, so the comparison itself is proved on every run.
  const table: Migration = { name: "20260101000000_schools.sql", sql: "create table public.schools (id uuid primary key default gen_random_uuid(), name text not null);" };
  const settings = (names: string[]) =>
    `create or replace function public.setting_allowed(name text) returns boolean language sql as $$ select name in (${names.map((name) => `'${name}'`).join(", ")}) $$;`;
  const live: Migration = { name: "20260103000000_settings.sql", sql: settings(["library"]) };

  /** What differs when `late`, numbered between the other two, goes live last. */
  async function differsWhenLate(late: string, name: string, higher = live, start = table): Promise<string[]> {
    const change = { name: "20260102000000_late.sql", sql: late };
    const [production, fresh] = await Promise.all([
      built(`${name}_production`, [start, higher, change], false),
      built(`${name}_fresh`, [start, change, higher], false),
    ]);
    return differences(production, fresh);
  }

  it(
    "goes in when it touches nothing the higher one does",
    async () => {
      const books = `
        create table public.books (id uuid primary key default gen_random_uuid(), school_id uuid not null references public.schools(id), title text not null, added_at timestamptz not null default now());
        alter table public.books enable row level security;
        create policy "staff read books" on public.books for select to authenticated using (true);
        grant select on public.books to authenticated;
        insert into public.schools (name) values ('Demo');`;
      expect(await differsWhenLate(books, "late_apart")).toEqual([]);
    },
    testLimit(60_000),
  );

  // The migration that takes the rights Supabase leaves on a new table and its
  // counter away, from those there are and from the defaults (#46). A fresh test
  // database starts with those defaults.
  const defaultsGone = (): Migration => ({ name: live.name, sql: readMigration("20261227090000_tables_grant_only_what_the_app_uses.sql") });
  const marks = "create table public.bus_marks (id uuid primary key, seq bigint generated always as identity);";

  it(
    "goes in when it adds a numbered table after the rights a new table started with were taken away",
    async () => {
      expect(await differsWhenLate(marks, "late_numbered", defaultsGone())).toEqual([]);
    },
    testLimit(60_000),
  );

  it(
    "is refused when it hands out a right the higher one takes away from every table",
    async () => {
      expect(await differsWhenLate(`${marks} grant truncate on public.bus_marks to authenticated;`, "late_right", defaultsGone())).toEqual(["relation public.bus_marks"]);
    },
    testLimit(60_000),
  );

  it(
    "is refused when it rewrites the same function, whose newer words production would lose",
    async () => {
      expect(await differsWhenLate(settings(["medical_room"]), "late_function")).toEqual(["function public.setting_allowed(text)"]);
    },
    testLimit(60_000),
  );

  it(
    "is refused when both add a column to the same table, change the same grant or change the same row",
    async () => {
      const higher = {
        name: live.name,
        sql: "alter table public.schools add column city text; grant select on public.schools to authenticated; insert into public.schools (name) values ('Demo'); update public.schools set name = 'Demo school';",
      };
      const late = "alter table public.schools add column board text; revoke all on public.schools from authenticated; insert into public.schools (name) values ('Second');";
      expect(await differsWhenLate(late, "late_table", higher)).toEqual([
        "column public.schools.board",
        "column public.schools.city",
        "relation public.schools",
        "rows of public.schools",
      ]);
    },
    testLimit(60_000),
  );

  it(
    "is refused whatever kind of thing both set: a policy, a trigger, an index, a constraint, a view, a list of values, the row level security switch, who may run a function, and every other kind",
    async () => {
      const start: Migration = {
        name: table.name,
        sql: `${table.sql}
          create type public.stage as enum ('primary');
          create domain public.short_text as text;
          create sequence public.receipt_numbers;
          create function public.may_read() returns boolean language sql as $$ select true $$;
          create function public.touch() returns trigger language plpgsql as $$ begin return new; end; $$;
          create function public.look() returns event_trigger language plpgsql as $$ begin end; $$;`,
      };
      /** Both changes set the same things, each its own way. */
      const sets = (higher: boolean) => {
        const either = (one: string, other: string) => (higher ? one : other);
        return `
          drop policy if exists "staff read" on public.schools;
          create policy "staff read" on public.schools for select using (${either("true", "false")});
          drop trigger if exists touched on public.schools;
          create trigger touched before ${either("update", "insert")} on public.schools for each row execute function public.touch();
          drop index if exists public.schools_by_name;
          create index schools_by_name on public.schools (${either("name", "lower(name)")});
          alter table public.schools drop constraint if exists short_name;
          alter table public.schools add constraint short_name check (length(name) < ${either("80", "200")});
          create or replace view public.school_names as select ${either("name", "upper(name) as name")} from public.schools;
          alter type public.stage add value '${either("middle", "senior")}';
          alter table public.schools ${either("enable", "disable")} row level security;
          ${either("grant execute on function public.may_read() to", "revoke execute on function public.may_read() from")} authenticated;
          ${either("grant select (name) on public.schools to", "revoke select (name) on public.schools from")} authenticated;
          alter domain public.short_text set default '${either("a", "b")}';
          alter sequence public.receipt_numbers increment by ${either("5", "10")};
          ${either("grant create on schema public to", "revoke create on schema public from")} authenticated;
          alter default privileges in schema public ${either("grant select on tables to", "revoke select on tables from")} authenticated;
          create or replace rule kept as on delete to public.schools do ${either("instead", "also")} nothing;
          drop publication if exists changes;
          create publication changes for table public.schools with (publish = '${either("insert", "update")}');
          drop event trigger if exists looked;
          create event trigger looked on ${either("ddl_command_start", "ddl_command_end")} execute function public.look();
          ${either("drop extension if exists tcn", "create extension if not exists tcn with schema public")};`;
      };
      const differing = await differsWhenLate(sets(false), "late_kinds", { name: live.name, sql: sets(true) }, start);
      expect(differing.map((name) => name.replace(/^(default grants) \S+/, "$1"))).toEqual([
        "column public.schools.name",
        "constraint short_name on public.schools",
        "default grants public r",
        "event trigger looked",
        "extension tcn",
        "function public.may_read()",
        "function public.triggered_change_notification()",
        "index public.schools_by_name",
        "policy staff read on public.schools",
        "publication changes",
        "relation public.school_names",
        "relation public.schools",
        "rule kept on public.schools",
        "schema public",
        "sequence public.receipt_numbers",
        "trigger touched on public.schools",
        "type public.short_text",
        "type public.stage",
      ]);
    },
    testLimit(60_000),
  );
});
