// Proves every refusal in the test-era wipe (issue #8) without a database:
// the script must not be aimable at the local stack by mistake, nor at a
// hosted project other than the one named, and the destructive run needs the
// flag pair, the download folder and the typed confirmation. The I/O lives in
// scripts/wipe-school-data.mjs and is rehearsed on the local stack instead.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  APPLY_FLAG,
  BUCKETS,
  WipeRefusal,
  buildTruncateStatement,
  checkBuckets,
  checkConfirmation,
  checkNoTruncateTriggers,
  checkTarget,
  compareMigrations,
  copyStandsForFile,
  describeApiUrl,
  describeDatabaseUrl,
  expectedConfirmation,
  isLocalAddress,
  parseArgs,
  projectRefFromDatabaseUrl,
  projectRefFromSupabaseUrl,
  verifyAfter,
  wipedTables,
} from "./wipe-school-data-lib.mjs";

const REF = "abcdefghijklmnopqrst";
const PW = "Fake-Pw-7Q2x";
const OTHER = "tsrqponmlkjihgfedcba";

const hosted = {
  DATABASE_URL: `postgresql://postgres:pw@db.${REF}.supabase.co:5432/postgres`,
  SUPABASE_URL: `https://${REF}.supabase.co`,
  SUPABASE_SECRET_KEY: "sb_secret_x",
};

const local = {
  DATABASE_URL: "postgresql://postgres:postgres@127.0.0.1:54322/postgres",
  SUPABASE_URL: "http://127.0.0.1:54321",
  SUPABASE_SECRET_KEY: "local-secret",
};

const args = (...a: string[]) => parseArgs(a);

describe("parseArgs", () => {
  it("defaults to a report", () => {
    expect(args("--local")).toMatchObject({ local: true, apply: false, understood: false, batch: 100 });
  });

  it("reads the destructive flags and the batch size", () => {
    const f = args("--project-ref", REF, "--apply", APPLY_FLAG, "--keep-blobs", "/tmp/x", "--batch", "25");
    expect(f).toMatchObject({ projectRef: REF, apply: true, understood: true, keepBlobs: "/tmp/x", batch: 25 });
  });

  it("refuses unknown flags, missing values and a bad batch", () => {
    expect(() => args("--aply")).toThrow(WipeRefusal);
    expect(() => args("--project-ref")).toThrow(/needs a value/);
    expect(() => args("--keep-blobs", "--apply")).toThrow(/needs a value/);
    expect(() => args("--batch", "0")).toThrow(/--batch/);
    expect(() => args("--batch", "ten")).toThrow(/--batch/);
  });
});

describe("addresses", () => {
  it("parses the project ref out of the API and database URLs", () => {
    expect(projectRefFromSupabaseUrl(hosted.SUPABASE_URL)).toBe(REF);
    expect(projectRefFromSupabaseUrl(local.SUPABASE_URL)).toBeNull();
    expect(projectRefFromDatabaseUrl(hosted.DATABASE_URL)).toBe(REF);
    expect(
      projectRefFromDatabaseUrl(`postgresql://postgres.${REF}:pw@aws-0-ap-south-1.pooler.supabase.com:6543/postgres`),
    ).toBe(REF);
    expect(projectRefFromDatabaseUrl(local.DATABASE_URL)).toBeNull();
  });

  it("recognises the local stack by host or by port", () => {
    expect(isLocalAddress(local.DATABASE_URL)).toBe(true);
    expect(isLocalAddress("http://localhost:54321")).toBe(true);
    expect(isLocalAddress("postgresql://postgres:postgres@some-host:54322/postgres")).toBe(true);
    expect(isLocalAddress(hosted.DATABASE_URL)).toBe(false);
    expect(isLocalAddress(hosted.SUPABASE_URL)).toBe(false);
  });

  it("hides the password when describing a database URL", () => {
    expect(describeDatabaseUrl(hosted.DATABASE_URL)).toBe(`postgresql://postgres@db.${REF}.supabase.co:5432/postgres`);
    expect(describeDatabaseUrl(hosted.DATABASE_URL)).not.toContain("pw");
  });

  it("describes the API address without credentials", () => {
    expect(describeApiUrl(hosted.SUPABASE_URL)).toBe(`https://${REF}.supabase.co`);
    expect(describeApiUrl(`postgresql://postgres:${PW}@db.${REF}.supabase.co:5432/postgres`)).not.toContain(PW);
  });
});

// On 30 September 2026 a printed address put the production password on screen
// (#182). Every refusal names the setting and never repeats a password: these
// run each way an address can go wrong with a fake one and search the message.
describe("a password never appears in a refusal", () => {
  const pooler = `postgres.${REF}@aws-1-ap-south-1.pooler.supabase.com`;
  const refusal = (fn: () => unknown): string => {
    try {
      fn();
    } catch (err) {
      expect(err).toBeInstanceOf(WipeRefusal);
      return (err as Error).message;
    }
    throw new Error("expected a refusal");
  };

  it("names an unreadable DATABASE_URL without repeating it", () => {
    for (const DATABASE_URL of [
      `postgresql://${pooler.replace("@", `:${PW}@`)}:notaport/postgres`,
      `postgresql://${pooler.replace("@", `:${PW}@`)}:99999/postgres`,
      // A "#" in a password ends the address early, so it no longer reads.
      `postgresql://${pooler.replace("@", `:Fake#${PW}@`)}:5432/postgres`,
    ]) {
      const message = refusal(() => checkTarget(args("--project-ref", REF), { ...hosted, DATABASE_URL }));
      expect(message).toMatch(/^DATABASE_URL is not a valid address/);
      expect(message).not.toContain(PW);
      expect(message).not.toContain("pooler");
    }
  });

  it("names an unreadable SUPABASE_URL without repeating it", () => {
    const SUPABASE_URL = `https://user:${PW}@${REF}.supabase.co:notaport`;
    const message = refusal(() => checkTarget(args("--project-ref", REF), { ...hosted, SUPABASE_URL }));
    expect(message).toMatch(/^SUPABASE_URL is not a valid address/);
    expect(message).not.toContain(PW);
  });

  it("does not repeat a database address put in SUPABASE_URL by mistake", () => {
    const swapped = `postgresql://postgres:${PW}@127.0.0.1:54322/postgres`;
    for (const [flags, env] of [
      [args("--local"), { ...local, SUPABASE_URL: `postgresql://postgres:${PW}@db.${REF}.supabase.co:5432/postgres` }],
      [args("--project-ref", REF), { ...hosted, SUPABASE_URL: swapped }],
      [args("--project-ref", REF), { ...hosted, SUPABASE_URL: `postgresql://postgres:${PW}@db.${REF}.supabase.co/x` }],
    ] as const) {
      expect(refusal(() => checkTarget(flags, env))).not.toContain(PW);
    }
  });

  it("does not repeat an address typed as an argument", () => {
    const message = refusal(() => args(`postgresql://${pooler.replace("@", `:${PW}@`)}:5432/postgres`));
    expect(message).toMatch(/looks like an address/);
    expect(message).not.toContain(PW);
    expect(refusal(() => args("--aply"))).toBe('unknown argument "--aply"');
  });
});

describe("checkTarget", () => {
  it("accepts the hosted project when every address names the same ref", () => {
    const t = checkTarget(args("--project-ref", REF), hosted);
    expect(t).toMatchObject({ projectRef: REF, label: REF, secretKey: "sb_secret_x" });
  });

  it("accepts the local stack only with --local", () => {
    expect(checkTarget(args("--local"), local)).toMatchObject({ projectRef: null, label: "LOCAL" });
  });

  it("falls back to SUPABASE_SERVICE_ROLE_KEY", () => {
    const env = { ...hosted, SUPABASE_SECRET_KEY: undefined, SUPABASE_SERVICE_ROLE_KEY: "legacy" };
    expect(checkTarget(args("--project-ref", REF), env).secretKey).toBe("legacy");
  });

  it("refuses when an input is missing", () => {
    expect(() => checkTarget(args("--project-ref", REF), { ...hosted, DATABASE_URL: undefined })).toThrow(/DATABASE_URL/);
    expect(() => checkTarget(args("--project-ref", REF), { ...hosted, SUPABASE_URL: undefined })).toThrow(/SUPABASE_URL/);
    expect(() => checkTarget(args("--project-ref", REF), { ...hosted, SUPABASE_SECRET_KEY: undefined })).toThrow(
      /SUPABASE_SECRET_KEY/,
    );
  });

  it("refuses to run without --project-ref unless --local is given", () => {
    expect(() => checkTarget(args(), hosted)).toThrow(/--project-ref/);
    expect(() => checkTarget(args("--report"), hosted)).toThrow(/--project-ref/);
  });

  it("refuses a ref that does not match SUPABASE_URL or DATABASE_URL", () => {
    expect(() => checkTarget(args("--project-ref", OTHER), hosted)).toThrow(/does not match SUPABASE_URL/);
    const env = { ...hosted, DATABASE_URL: `postgresql://postgres:pw@db.${OTHER}.supabase.co:5432/postgres` };
    expect(() => checkTarget(args("--project-ref", REF), env)).toThrow(/does not match DATABASE_URL/);
  });

  it("refuses a database address that names no project", () => {
    const env = { ...hosted, DATABASE_URL: "postgresql://postgres:pw@some.other.host:5432/postgres" };
    expect(() => checkTarget(args("--project-ref", REF), env)).toThrow(/does not name a hosted project/);
  });

  it("refuses a local address without --local", () => {
    expect(() => checkTarget(args("--project-ref", REF), { ...hosted, DATABASE_URL: local.DATABASE_URL })).toThrow(
      /DATABASE_URL points at the local stack/,
    );
    expect(() => checkTarget(args("--project-ref", REF), { ...hosted, SUPABASE_URL: local.SUPABASE_URL })).toThrow(
      /SUPABASE_URL points at the local stack/,
    );
    expect(() => checkTarget(args(), local)).toThrow(/--project-ref/);
  });

  it("refuses a hosted address with --local", () => {
    expect(() => checkTarget(args("--local"), { ...local, DATABASE_URL: hosted.DATABASE_URL })).toThrow(
      /DATABASE_URL is not the local stack/,
    );
    expect(() => checkTarget(args("--local"), { ...local, SUPABASE_URL: hosted.SUPABASE_URL })).toThrow(
      /SUPABASE_URL is not the local stack/,
    );
    expect(() => checkTarget(args("--local", "--project-ref", REF), local)).toThrow(/do not go together/);
  });

  it("refuses --apply without the long flag or without --keep-blobs", () => {
    expect(() => checkTarget(args("--local", "--apply", "--keep-blobs", "/tmp/x"), local)).toThrow(
      new RegExp(APPLY_FLAG),
    );
    expect(() => checkTarget(args("--local", "--apply", APPLY_FLAG), local)).toThrow(/--keep-blobs/);
    expect(checkTarget(args("--local", "--apply", APPLY_FLAG, "--keep-blobs", "/tmp/x"), local).label).toBe("LOCAL");
  });
});

describe("confirmation", () => {
  it("names the target the operator must type", () => {
    expect(expectedConfirmation(checkTarget(args("--local"), local))).toBe("WIPE LOCAL");
    expect(expectedConfirmation(checkTarget(args("--project-ref", REF), hosted))).toBe(`WIPE ${REF}`);
  });

  it("accepts only the exact line", () => {
    expect(() => checkConfirmation("WIPE LOCAL", "WIPE LOCAL")).not.toThrow();
    expect(() => checkConfirmation("  WIPE LOCAL\n", "WIPE LOCAL")).not.toThrow();
    expect(() => checkConfirmation("wipe local", "WIPE LOCAL")).toThrow(WipeRefusal);
    expect(() => checkConfirmation("WIPE", "WIPE LOCAL")).toThrow(WipeRefusal);
    expect(() => checkConfirmation(`WIPE ${OTHER}`, `WIPE ${REF}`)).toThrow(WipeRefusal);
    expect(() => checkConfirmation(null, "WIPE LOCAL")).toThrow(WipeRefusal);
    expect(() => checkConfirmation("", "WIPE LOCAL")).toThrow(WipeRefusal);
  });
});

describe("buildTruncateStatement", () => {
  it("names every table in public, sorted, quoted, with no CASCADE", () => {
    expect(buildTruncateStatement(["vocab", "events", "schools"])).toBe(
      'truncate table public."events", public."schools", public."vocab" restart identity;',
    );
  });

  it("refuses an empty list, a qualified name or schema_migrations", () => {
    expect(() => buildTruncateStatement([])).toThrow(WipeRefusal);
    expect(() => buildTruncateStatement(["supabase_migrations.schema_migrations"])).toThrow(WipeRefusal);
    expect(() => buildTruncateStatement(["schema_migrations"])).toThrow(WipeRefusal);
    expect(() => buildTruncateStatement(['a"b'])).toThrow(WipeRefusal);
  });
});

describe("checkNoTruncateTriggers", () => {
  it("passes with none and stops naming the trigger otherwise", () => {
    expect(() => checkNoTruncateTriggers([])).not.toThrow();
    expect(() => checkNoTruncateTriggers([{ table: "events", trigger: "events_no_truncate" }])).toThrow(
      /events\.events_no_truncate/,
    );
  });
});

describe("compareMigrations", () => {
  const before = [
    { version: "20260627120000", name: "first" },
    { version: "20260930120000", name: "teaching_groups_and_responsibilities" },
  ];

  it("is the same when the versions and names match", () => {
    expect(compareMigrations(before, [...before])).toEqual({ same: true, missing: [], added: [] });
  });

  it("reports a missing or an added version", () => {
    expect(compareMigrations(before, before.slice(0, 1))).toMatchObject({
      same: false,
      missing: ["20260930120000 teaching_groups_and_responsibilities"],
    });
    expect(compareMigrations(before, [...before, { version: "20261001000000", name: null }])).toMatchObject({
      same: false,
      added: ["20261001000000 "],
    });
  });
});

describe("wipedTables", () => {
  it("empties every table but the product's own library of modules, and a school's switches go", () => {
    expect(wipedTables(["vocab", "rahat_modules", "school_modules", "schools"])).toEqual(["vocab", "school_modules", "schools"]);
  });

  it("leaves the words of the page that asks parents for consent, and the parents' answers go", () => {
    expect(wipedTables(["family_consent_words", "family_consent_answers", "family_consent_contacts"])).toEqual(["family_consent_answers", "family_consent_contacts"]);
  });
});

describe("verifyAfter", () => {
  const clean = {
    tableCounts: [
      { table: "events", rows: 0 },
      { table: "schools", rows: 0 },
      { table: "vocab", rows: 22 },
    ],
    vocabBefore: { rows: 22, fingerprint: "abc" },
    vocabAfter: { rows: 22, fingerprint: "abc" },
    authUsers: 0,
    storageObjects: { documents: 0, "admission-documents": 0 },
    migrationsBefore: [{ version: "1", name: "a" }],
    migrationsAfter: [{ version: "1", name: "a" }],
  };

  it("passes a clean project", () => {
    expect(verifyAfter(clean)).toEqual({ ok: true, problems: [] });
  });

  it("leaves the library of modules out of the count, as the wipe leaves it", () => {
    expect(verifyAfter({ ...clean, tableCounts: [...clean.tableCounts, { table: "rahat_modules", rows: 3 }] })).toEqual({ ok: true, problems: [] });
  });

  it("does not count a run the hourly clock logged after the wipe emptied its log (#1449)", () => {
    expect(verifyAfter({ ...clean, tableCounts: [...clean.tableCounts, { table: "clock_runs", rows: 1 }] })).toEqual({ ok: true, problems: [] });
  });

  it("names every leftover", () => {
    const r = verifyAfter({
      ...clean,
      tableCounts: [{ table: "schools", rows: 1 }, { table: "vocab", rows: 21 }],
      vocabAfter: { rows: 21, fingerprint: "abc" },
      authUsers: 2,
      storageObjects: { documents: 3, "admission-documents": 2 },
      migrationsAfter: [],
    });
    expect(r.ok).toBe(false);
    expect(r.problems).toEqual([
      "public.schools still has 1 rows",
      "vocab global rows changed: 22 before, 21 after",
      "auth.users still has 2 users",
      "bucket documents still holds 3 objects",
      "bucket admission-documents still holds 2 objects",
      "schema_migrations changed: missing [1 a], added []",
    ]);
  });

  it("catches vocab rows that changed without changing count", () => {
    const r = verifyAfter({ ...clean, vocabAfter: { rows: 22, fingerprint: "xyz" } });
    expect(r.problems).toEqual(["vocab global rows have the same count but different contents"]);
  });
});

describe("The wipe empties every Storage bucket Rahat stores files in (#248)", () => {
  it("covers the documents, admission documents, school guides, workspace files, board circulars and feedback pictures buckets", () => {
    expect([...BUCKETS].sort()).toEqual(["admission-documents", "board-circulars", "documents", "feedback-pictures", "school-guides", "workspace-files"]);
  });

  it("knows every bucket the schema creates, so a new bucket cannot be left out of the wipe", () => {
    const files = [
      ...readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql")).map((f) => join("supabase/migrations", f)),
      "supabase/storage/documents_bucket.sql",
    ];
    const created = new Set<string>();
    for (const f of files) {
      for (const m of readFileSync(f, "utf8").matchAll(/insert into storage\.buckets\s*\([^)]*\)\s*values\s*\(\s*'([a-z0-9-]+)'/gi)) created.add(m[1]!);
    }
    expect([...created].sort()).toEqual([...BUCKETS].sort());
  });

  it("goes ahead when the project has exactly those buckets", () => {
    expect(() => checkBuckets([...BUCKETS])).not.toThrow();
  });

  it("refuses a project missing one of them, naming it", () => {
    expect(() => checkBuckets(BUCKETS.filter((b) => b !== "admission-documents"))).toThrow(/"admission-documents" does not exist/);
  });

  it("refuses a project with a bucket it does not know, so no school's files survive unseen", () => {
    expect(() => checkBuckets([...BUCKETS, "report-cards"])).toThrow(WipeRefusal);
    expect(() => checkBuckets([...BUCKETS, "report-cards"])).toThrow(/"report-cards" is not one the wipe knows/);
  });
});

describe("The wipe removes a stored file only once it holds a real copy (#248)", () => {
  it("accepts an empty copy of a file the bucket lists as 0 bytes", () => {
    expect(copyStandsForFile("school-1/app-1/photo-1.jpg", 0, 0)).toBe(true);
  });

  it("refuses an empty copy of a file the bucket lists with bytes", () => {
    expect(copyStandsForFile("school-1/app-1/photo-1.jpg", 0, 204800)).toBe(false);
  });

  it("refuses an empty copy when the listing gave no size", () => {
    expect(copyStandsForFile("school-1/app-1/photo-1.jpg", 0, undefined)).toBe(false);
  });

  it("accepts the dashboard's empty folder placeholder and any copy with bytes", () => {
    expect(copyStandsForFile("school-1/.emptyFolderPlaceholder", 0, undefined)).toBe(true);
    expect(copyStandsForFile("school-1/app-1/photo-1.jpg", 204800, 204800)).toBe(true);
  });
});
