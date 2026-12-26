// Guards Rahat's core security boundary: every table the migrations create
// must also enable row-level security. The product is multi-tenant — RLS is
// the wall between one school's data and another's, so a table shipped
// without `enable row level security` is a silent cross-tenant leak. The
// integration suite checks the policies are *correct*; this static check
// verifies RLS is *on at all*, with zero infrastructure, so a missed ALTER
// never reaches main.

import { readdirSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Tables intentionally exempt from the RLS requirement. Empty by design —
// every Rahat table is school-scoped. If a future table genuinely shouldn't
// have RLS (e.g. a read-only public lookup table), add it here with a comment
// explaining why. Adding an exemption is a deliberate, reviewable choice;
// deleting this test is not.
const RLS_EXEMPT = new Set<string>();

// Tables that exist in migrations but are intentionally NOT asserted on in the
// cross-school RLS integration suite. Empty by design — every school-scoped
// table must have at least one isolation assertion. Add an entry here only with
// a comment justifying why a table needs no cross-tenant isolation test (e.g. a
// table with no school_id that is globally public). Like RLS_EXEMPT, adding to
// this is a deliberate, reviewable choice; deleting the test is not.
const RLS_TESTED_EXEMPT = new Set<string>();

function normalizeTable(raw: string): string {
  const name = raw.replace(/"/g, "").toLowerCase();
  return name.includes(".") ? name : `public.${name}`;
}

// Drop `--` line comments so commented-out or prose SQL never false-matches.
function stripSqlComments(sql: string): string {
  return sql.replace(/--[^\n]*/g, "");
}

function tablesCreated(sql: string): Set<string> {
  const re = /create\s+table\s+(?:if\s+not\s+exists\s+)?("?[\w.]+"?)/gi;
  const out = new Set<string>();
  for (const m of stripSqlComments(sql).matchAll(re)) {
    const name = m[1];
    if (name) out.add(normalizeTable(name));
  }
  return out;
}

// Tables a later migration drops (e.g. `teachers`, removed by the M1 re-pour)
// needn't keep RLS or a cross-school isolation test, so the checks below run
// against the NET live set, not every table that ever existed. A table can
// also be dropped and created again: step 5a (20261001120000) rebuilds
// enrollments, attendance, assessments and marks. So the statements are
// walked in file order, and a table is live after its last create; only an
// `enable row level security` that comes after that create counts for it.
function tableStates(sql: string): Map<string, { rls: boolean }> {
  const re =
    /\b(create\s+table|drop\s+table|alter\s+table)\s+(?:if\s+(?:not\s+)?exists\s+)?("?[\w.]+"?)(\s+enable\s+row\s+level\s+security)?/gi;
  const live = new Map<string, { rls: boolean }>();
  for (const m of stripSqlComments(sql).matchAll(re)) {
    const verb = (m[1] ?? "").toLowerCase().replace(/\s+/g, " ");
    const name = m[2];
    if (!name) continue;
    const table = normalizeTable(name);
    if (verb === "create table") live.set(table, { rls: false });
    else if (verb === "drop table") live.delete(table);
    else if (m[3]) {
      const state = live.get(table);
      if (state) state.rls = true;
    }
  }
  return live;
}

// Net live tables: created, and not dropped since their last create.
function liveTables(sql: string): Set<string> {
  return new Set(tableStates(sql).keys());
}

// Pure core check — kept separate from the filesystem read so it can be
// exercised with synthetic SQL, including the failure case.
function tablesMissingRls(sql: string): string[] {
  return [...tableStates(sql)]
    .filter(([t, state]) => !state.rls && !RLS_EXEMPT.has(t))
    .map(([t]) => t)
    .sort();
}

function realMigrationSql(): string {
  const dir = join(process.cwd(), "supabase", "migrations");
  return readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => readFileSync(join(dir, f), "utf8"))
    .join("\n");
}

describe("migration RLS parser", () => {
  it("flags a table created without row-level security", () => {
    expect(tablesMissingRls("create table public.leak (id uuid);")).toEqual([
      "public.leak",
    ]);
  });

  it("passes a table that enables row-level security", () => {
    const sql =
      "create table public.ok (id uuid);\n" +
      "alter table public.ok enable row level security;";
    expect(tablesMissingRls(sql)).toEqual([]);
  });

  it("treats a bare table name as public-schema", () => {
    const sql =
      "create table widgets (id uuid);\n" +
      "alter table public.widgets enable row level security;";
    expect(tablesMissingRls(sql)).toEqual([]);
  });

  it("ignores create index / trigger / policy / function", () => {
    const sql =
      "create index foo_idx on public.foo(id);\n" +
      "create trigger foo_t before update on public.foo;\n" +
      "create policy foo_p on public.foo for all using (true);\n" +
      "create or replace function public.f() returns trigger as $$ $$;";
    expect(tablesCreated(sql).size).toBe(0);
  });

  it("does not match SQL inside -- comments", () => {
    expect(
      tablesMissingRls("-- create table public.ghost (id uuid);"),
    ).toEqual([]);
  });

  it("does not require RLS on a table that a later migration drops", () => {
    const sql =
      "create table public.temp (id uuid);\n" +
      "drop table public.temp;";
    expect(tablesMissingRls(sql)).toEqual([]);
    expect([...liveTables(sql)]).not.toContain("public.temp");
  });

  it("treats a table dropped and created again as live, needing its own enable", () => {
    const rebuilt =
      "create table public.marks (id uuid);\n" +
      "alter table public.marks enable row level security;\n" +
      "drop table public.marks;\n" +
      "create table public.marks (id uuid);";
    expect([...liveTables(rebuilt)]).toContain("public.marks");
    expect(tablesMissingRls(rebuilt)).toEqual(["public.marks"]);
    expect(tablesMissingRls(`${rebuilt}\nalter table public.marks enable row level security;`)).toEqual([]);
  });
});

describe("migrations on disk", () => {
  const sql = realMigrationSql();

  it("the parser detects the known core tables", () => {
    const created = [...tablesCreated(sql)];
    for (const table of [
      "public.teachers",
      "public.classes",
      "public.students",
      "public.assessments",
      "public.marks",
      "public.attendance",
    ]) {
      expect(created).toContain(table);
    }
  });

  it("every table in supabase/migrations enables row-level security", () => {
    expect(tablesMissingRls(sql)).toEqual([]);
  });
});

// ─── Events ledger: append-only enforcement (static) ─────────────────────────
// The integration suite proves the floor holds against a live, privileged
// connection; this static check guards the three structural commitments that
// make it append-only, so a future migration can't silently loosen any of them.
describe("events ledger is append-only", () => {
  const sql = stripSqlComments(realMigrationSql());

  it("grants authenticated only select+insert on events (no update/delete)", () => {
    expect(sql).toMatch(/revoke\s+all\s+on\s+public\.events\s+from\s+anon,\s*authenticated/i);
    expect(sql).toMatch(/grant\s+select,\s*insert\s+on\s+public\.events\s+to\s+authenticated/i);
    // A blanket update/delete grant to authenticated would defeat the ledger.
    expect(sql).not.toMatch(/grant[^;]*\b(update|delete)\b[^;]*on\s+public\.events\s+to\s+authenticated/i);
  });

  it("takes the SELECT grant back off events and never re-grants it", () => {
    // The ledger is write-only through the API (20260801220000): the read is a
    // work-timing surface Rahat does not offer, so the grant above was
    // deliberately withdrawn. The assertions above stay as the HISTORICAL
    // record of what the ledger migration installed; this one pins the END
    // STATE, and the ordering check means a later migration cannot quietly
    // re-open the read by re-granting select.
    const revokeSelect = /revoke\s+select\s+on\s+public\.events\s+from\s+authenticated/i;
    expect(sql).toMatch(revokeSelect);

    // Migration files are concatenated in filename (chronological) order, so
    // everything after the revoke is a LATER migration.
    const after = sql.slice(sql.search(revokeSelect));
    expect(after).not.toMatch(
      /grant[^;]*\bselect\b[^;]*on\s+public\.events\s+to[^;]*\bauthenticated\b/i,
    );
  });

  it("defines no update/delete/all policy on events", () => {
    // Only `for select` and `for insert` policies are permitted — an `all`,
    // `update`, or `delete` policy would open a mutation path through RLS.
    expect(sql).not.toMatch(
      /create\s+policy[^;]*on\s+public\.events\s+for\s+(update|delete|all)\b/i,
    );
  });

  it("installs before-update and before-delete triggers that block mutation", () => {
    expect(sql).toMatch(/create\s+trigger[^;]*before\s+update\s+on\s+public\.events/i);
    expect(sql).toMatch(/create\s+trigger[^;]*before\s+delete\s+on\s+public\.events/i);
  });

  it("preserves prior state via an after update/delete history trigger on marks and attendance", () => {
    expect(sql).toMatch(/after\s+update\s+or\s+delete\s+on\s+public\.marks/i);
    expect(sql).toMatch(/after\s+update\s+or\s+delete\s+on\s+public\.attendance/i);
  });
});

// ─── Consents: never-deletable (static) ──────────────────────────────────────
// A withdrawal is a stamp, never a delete — the consent trail can't be erased.
// Enforced at every layer; this guards the structural commitments so a later
// migration can't quietly reintroduce a delete path.
describe("consents are never deletable", () => {
  const sql = stripSqlComments(realMigrationSql());

  it("grants authenticated select/insert/update but not delete on consents", () => {
    expect(sql).toMatch(/revoke\s+all\s+on\s+public\.consents\s+from\s+anon,\s*authenticated/i);
    expect(sql).toMatch(/grant\s+select,\s*insert,\s*update\s+on\s+public\.consents\s+to\s+authenticated/i);
    expect(sql).not.toMatch(/grant[^;]*\bdelete\b[^;]*on\s+public\.consents\s+to\s+authenticated/i);
  });

  it("defines no delete (or all) policy on consents", () => {
    expect(sql).not.toMatch(/create\s+policy[^;]*on\s+public\.consents\s+for\s+(delete|all)\b/i);
  });

  it("installs a before-delete trigger that blocks deletion", () => {
    expect(sql).toMatch(/create\s+trigger[^;]*before\s+delete\s+on\s+public\.consents/i);
  });
});

// ─── Provenance and role floors (static) ─────────────────────────────────────
// Three one-line commitments that are easy to undo by accident and expensive to
// notice: the staff role vocabulary a parent must never appear in, and the two
// destructive grants that outlived the policies meant to govern them.
describe("provenance and role floors", () => {
  const sql = stripSqlComments(realMigrationSql());

  it("removes 'parent' from the global staff role vocabulary and never re-seeds it", () => {
    // A parent account is never a staff row (founder ruling 2026-08-01): a
    // parent-as-staff membership would satisfy is_member() and inherit reads
    // across the school. Re-seeding this row would make that representable again.
    const deleteParent =
      /delete\s+from\s+public\.vocab\s+where\s+school_id\s+is\s+null\s+and\s+domain\s*=\s*'role'\s+and\s+code\s*=\s*'parent'/i;
    expect(sql).toMatch(deleteParent);

    // Migration files are concatenated in filename (chronological) order, so
    // everything after the delete is a LATER migration. The RLS suite cannot
    // back this up — it re-seeds 'parent' itself to keep the PAR canary — so a
    // vocab INSERT mentioning 'parent' after this point must come through a
    // conscious edit of this guard, not quietly.
    const after = sql.slice(sql.search(deleteParent));
    expect(after).not.toMatch(/insert\s+into\s+public\.vocab[^;]*'parent'/i);
  });

  it("revokes update and delete on identity_claims from authenticated", () => {
    // Provenance is append-only: a claim is superseded by a new row, never
    // rewritten or erased.
    expect(sql).toMatch(
      /revoke\s+update,\s*delete\s+on\s+public\.identity_claims\s+from\s+authenticated/i,
    );
  });

  it("revokes delete on guardians from authenticated", () => {
    // The delete POLICY went in 20260727120000; the delete GRANT survived it.
    // A family must not be able to vanish from the school's record.
    expect(sql).toMatch(
      /revoke\s+delete\s+on\s+public\.guardians\s+from\s+authenticated/i,
    );
  });
});

// ─── Status is vocab-backed, not a hard CHECK (B5, static) ───────────────────
// The marks/attendance status enums moved from Postgres CHECK constraints to the
// vocab table + a validating trigger, so a school can extend them without a
// migration. Guard the three structural commitments of that conversion.
describe("marks/attendance status is vocab-backed", () => {
  const sql = stripSqlComments(realMigrationSql());

  it("seeds the status domains into vocab", () => {
    expect(sql).toMatch(/'marks_status'/);
    expect(sql).toMatch(/'attendance_status'/);
  });

  it("validates status via a trigger on marks and attendance", () => {
    expect(sql).toMatch(/create\s+trigger[^;]*on\s+public\.marks\s+for\s+each\s+row\s+execute\s+function\s+public\.validate_status_vocab/i);
    expect(sql).toMatch(/create\s+trigger[^;]*on\s+public\.attendance\s+for\s+each\s+row\s+execute\s+function\s+public\.validate_status_vocab/i);
  });

  it("drops the old hard status CHECK constraints", () => {
    expect(sql).toMatch(/drop\s+constraint\s+if\s+exists\s+marks_status_check/i);
    expect(sql).toMatch(/drop\s+constraint\s+if\s+exists\s+attendance_status_check/i);
  });
});

// ─── (A) Applied-migration immutability ──────────────────────────────────────
// "Never edit an applied migration." A migration's filename timestamp is its
// registered version in Supabase; editing the body after it has shipped means
// the file on disk no longer matches what was applied to prod — silent drift
// that `supabase db push` will not re-apply. We pin every previously-recorded
// file to a sha256 in a committed manifest. New files are allowed freely (you
// regenerate the manifest when adding one); changing or deleting a recorded
// file fails CI.

const CHECKSUM_MANIFEST = join(
  process.cwd(),
  "supabase",
  "migrations.checksums.json",
);

type ChecksumManifest = {
  // filename -> "sha256:<hex>"
  migrations: Record<string, string>;
};

function sha256File(path: string): string {
  return "sha256:" + createHash("sha256").update(readFileSync(path)).digest("hex");
}

function migrationFiles(): string[] {
  const dir = join(process.cwd(), "supabase", "migrations");
  return readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort();
}

function readManifest(): ChecksumManifest {
  return JSON.parse(readFileSync(CHECKSUM_MANIFEST, "utf8")) as ChecksumManifest;
}

describe("applied-migration immutability (checksum manifest)", () => {
  const manifest = readManifest();
  const dir = join(process.cwd(), "supabase", "migrations");
  const onDisk = migrationFiles();

  it("every recorded migration still matches its committed checksum", () => {
    const changed: string[] = [];
    for (const [file, expected] of Object.entries(manifest.migrations)) {
      const path = join(dir, file);
      // A recorded file that vanished is also a violation (handled below), so
      // only hash files that still exist here.
      if (!onDisk.includes(file)) continue;
      const actual = sha256File(path);
      if (actual !== expected) changed.push(file);
    }
    expect(
      changed,
      `These already-applied migrations were edited after the fact — never edit ` +
        `an applied migration; add a new timestamped one instead. If a change is ` +
        `genuinely legitimate, re-record it with: npm run migrations:checksums`,
    ).toEqual([]);
  });

  it("no recorded migration has been deleted or renamed", () => {
    const missing = Object.keys(manifest.migrations).filter(
      (f) => !onDisk.includes(f),
    );
    expect(
      missing,
      `These recorded migrations are gone from disk (deleted or renamed). ` +
        `Applied migrations are immutable. Restore them, or if this is ` +
        `intentional, re-record with: npm run migrations:checksums`,
    ).toEqual([]);
  });

  it("every new migration file has been recorded in the manifest", () => {
    // New files are allowed — but you must record them so they become immutable
    // from that point on. An unrecorded .sql means someone forgot to run the
    // generator; without this, a brand-new file could be edited freely forever.
    const unrecorded = onDisk.filter((f) => !(f in manifest.migrations));
    expect(
      unrecorded,
      `These migration files are not in the checksum manifest. After adding a ` +
        `new migration, record it with: npm run migrations:checksums`,
    ).toEqual([]);
  });
});

// ─── (B) New-table RLS integration-test coverage ─────────────────────────────
// The "every table enables RLS" check above proves RLS is *on*. This proves
// every table is also *exercised* by the real-Postgres isolation suite — so a
// new table can never ship with RLS enabled but never actually tested for
// cross-tenant leakage. Static + cheap: we read rls.integration.test.ts as text
// and require each created table's name to appear in it (in a `from <table>` /
// `into <table>` / `update <table>` position, or the per-table isolation loop).

function rlsIntegrationSource(): string {
  return readFileSync(
    join(process.cwd(), "supabase", "rls.integration.test.ts"),
    "utf8",
  );
}

// A table is "covered" if its bare name appears in a SQL DML position or in the
// per-table isolation loop inside the integration suite. We match
// word-boundaried occurrences after from/into/update/join/table, which is how
// every assertion in that file references a table.
function tablesReferencedInRlsSuite(suiteSrc: string): Set<string> {
  const out = new Set<string>();
  const re = /\b(?:from|into|update|join|table)\s+("?[\w.]+"?)/gi;
  for (const m of suiteSrc.matchAll(re)) {
    const name = m[1];
    if (name) out.add(normalizeTable(name));
  }
  // Also count the `for (const table of [...] as const)` isolation loop, which
  // lists tables as quoted strings rather than in a SQL clause.
  const loopList = suiteSrc.match(/for\s*\(\s*const\s+table\s+of\s*\[([\s\S]*?)\]/);
  if (loopList?.[1]) {
    for (const m of loopList[1].matchAll(/"([\w.]+)"/g)) {
      if (m[1]) out.add(normalizeTable(m[1]));
    }
  }
  return out;
}

describe("RLS-suite reference parser", () => {
  it("detects a table referenced via `from` in the RLS suite text", () => {
    expect(
      tablesReferencedInRlsSuite("c.query('select id from widgets')"),
    ).toContain("public.widgets");
  });

  it("detects a table listed in the per-table isolation loop", () => {
    const src = 'for (const table of ["widgets", "gadgets"] as const) {';
    const refs = tablesReferencedInRlsSuite(src);
    expect(refs).toContain("public.widgets");
    expect(refs).toContain("public.gadgets");
  });
});

describe("new-table RLS integration coverage", () => {
  const sql = realMigrationSql();
  const suiteSrc = rlsIntegrationSource();
  const live = liveTables(sql);
  const referenced = tablesReferencedInRlsSuite(suiteSrc);

  it("the parser detects the known tables referenced in the RLS suite", () => {
    // Guards the matcher itself: if this regression breaks, the coverage check
    // below would false-pass. These are all asserted in rls.integration.test.ts.
    // (teachers is intentionally absent — the M1 re-pour drops it.)
    for (const table of [
      "public.classes",
      "public.students",
      "public.assessments",
      "public.marks",
      "public.attendance",
      "public.schools",
      "public.staff",
      "public.vocab",
      "public.class_assignments",
      "public.student_health",
      "public.events",
      "public.documents",
      "public.document_links",
      "public.consents",
      "public.enrollments",
      "public.guardians",
      "public.student_guardians",
      "public.identity_claims",
    ]) {
      expect([...referenced]).toContain(table);
    }
  });

  it("every live table a migration creates is exercised by the RLS integration suite", () => {
    const uncovered = [...live]
      .filter((t) => !referenced.has(t) && !RLS_TESTED_EXEMPT.has(t))
      .sort();
    expect(
      uncovered,
      `These tables exist in migrations but are never referenced in ` +
        `supabase/rls.integration.test.ts — they would ship without a ` +
        `cross-tenant isolation assertion. Add a seed + isolation test there ` +
        `(see the existing per-table loop), or, with justification, add to ` +
        `RLS_TESTED_EXEMPT.`,
    ).toEqual([]);
  });
});

// ─── The planned Section moves' job (20261222215000) ─────────────────────────
// The tenant-isolation suite's plain Postgres has no pg_cron, so the job's
// schedule is checked here from the migration's text; what a run does at an
// India time is checked on a real database (rls.integration.test.ts, "a move
// for a later day is planned").
describe("planned Section moves are made at five past every hour in India (20261222215000)", () => {
  const sql = readFileSync(
    join(process.cwd(), "supabase", "migrations", "20261222215000_a_move_for_a_later_day_is_planned_and_made_on_its_day.sql"),
    "utf8",
  );
  const india = (at: Date) =>
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(at);

  it("the job rahat-section-moves runs carry_out_section_moves() at 35 minutes past every hour, which pg_cron reads in UTC", () => {
    expect(sql).toContain(
      "cron.schedule('rahat-section-moves', '35 * * * *', 'select public.carry_out_section_moves()')",
    );
  });

  it("35 minutes past every UTC hour is five past an hour in India, so a day's first run is at 00:05 in India, 18:35 UTC the evening before", () => {
    for (let h = 0; h < 24; h++) {
      expect(india(new Date(Date.UTC(2026, 11, 24, h, 35)))).toMatch(/:05$/);
    }
    expect(india(new Date(Date.UTC(2026, 11, 24, 18, 35)))).toBe("25, 00:05");
  });
});

// Each new school setting rewrites the whole list of allowed ones, so a
// change built beside another one, not on top of it, would silently take the
// other's setting away again: a school could then no longer save it. Two such
// changes can go live in one group (scripts/promote-migration-lib.mjs), and
// one can wait for weeks while others go live, so every rewrite is held to the
// one numbered just before it.
describe("the list of allowed school settings only ever grows", () => {
  type Migration = { name: string; sql: string };

  /** The settings each rewrite of the list allows, in the order of the migrations. */
  function allowedSettings(migrations: Migration[]): { name: string; settings: string[] }[] {
    const list = /create\s+(?:or\s+replace\s+)?function\s+public\.school_setting_is_valid\s*\([^)]*\)[\s\S]*?as\s+(\$\w*\$)([\s\S]*?)\1/gi;
    return migrations.flatMap(({ name, sql }) =>
      [...stripSqlComments(sql).matchAll(list)].map((found) => ({ name, settings: [...found[2].matchAll(/\bwhen\s+'(\w+)'\s+then\b/g)].map((when) => when[1]) })),
    );
  }

  /** Each setting a rewrite drops, as "<migration> drops <setting>". */
  function dropped(migrations: Migration[]): string[] {
    const lists = allowedSettings(migrations);
    return lists.flatMap(({ name, settings }, i) => (lists[i - 1]?.settings ?? []).filter((s) => !settings.includes(s)).map((s) => `${name} drops ${s}`));
  }

  it("when two changes in a group both rewrite the list of allowed school settings, the later one still allows the earlier one's setting", () => {
    const rewrite = (settings: string[]) =>
      `create or replace function public.school_setting_is_valid(setting text, value jsonb) returns boolean language sql as $$ select case setting ${settings.map((s) => `when '${s}' then true`).join(" ")} else false end; $$;`;
    const medical = { name: "20261223200000_medical_room.sql", sql: rewrite(["quiet_hours", "medical_room"]) };
    expect(dropped([medical, { name: "20261223210000_library.sql", sql: rewrite(["quiet_hours", "medical_room", "library"]) }])).toEqual([]);
    expect(dropped([medical, { name: "20261223210000_library.sql", sql: rewrite(["quiet_hours", "library"]) }])).toEqual(["20261223210000_library.sql drops medical_room"]);
  });

  it("holds for every migration on disk", () => {
    const dir = join(process.cwd(), "supabase", "migrations");
    const migrations = readdirSync(dir)
      .filter((f) => f.endsWith(".sql"))
      .sort()
      .map((name) => ({ name, sql: readFileSync(join(dir, name), "utf8") }));
    const newest = allowedSettings(migrations).at(-1)!;
    expect(newest.settings).toEqual(expect.arrayContaining(["quiet_hours", "early_collection"]));
    expect(dropped(migrations)).toEqual([]);
  });
});
