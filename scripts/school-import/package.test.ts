// The import format's checks (docs/school-import-format.md), without a
// database: the mini school passes whole, and each kind of mistake a package
// can hold is caught and named with its kind, line and id. Also the loading
// tools' refusal of any database not on this machine.

import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { LoadRefusal, checkLocalUrl, describeUrl } from "./db.mjs";
import {
  FIELDS,
  KINDS,
  PackageRefusal,
  checkPackage,
  checkRecord,
  indiaDay,
  isDate,
  isMoment,
  readManifest,
} from "./package.mjs";
import { parseCreateArgs } from "./school-create.mjs";
import { describeReport, parseImportArgs, todayInIndia } from "./school-import.mjs";

const MINI = join(process.cwd(), "scripts", "school-import", "mini-school");

const made: string[] = [];
afterEach(() => {
  while (made.length) rmSync(made.pop() as string, { recursive: true, force: true });
});

/** A copy of the mini school to spoil. */
function copyOfMini(): string {
  const dir = mkdtempSync(join(tmpdir(), "rahat-pkg-"));
  made.push(dir);
  cpSync(MINI, dir, { recursive: true });
  return dir;
}

function lines(dir: string, kind: string): Record<string, unknown>[] {
  return readFileSync(join(dir, `${kind}.jsonl`), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l));
}

function rewrite(dir: string, kind: string, records: Record<string, unknown>[], recount = true): void {
  writeFileSync(join(dir, `${kind}.jsonl`), records.map((r) => JSON.stringify(r)).join("\n") + "\n");
  if (recount) {
    const manifest = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    manifest.files[kind] = records.length;
    writeFileSync(join(dir, "package.json"), JSON.stringify(manifest));
  }
}

describe("the mini school", () => {
  it("holds every kind of record and passes every check", async () => {
    const { manifest, problems, more, counts, records } = await checkPackage(MINI);
    expect(problems).toEqual([]);
    expect(more).toBe(0);
    expect(manifest.school.slug).toBe("mini-school");
    expect(Object.keys(counts)).toEqual([...KINDS]);
    for (const kind of KINDS) expect(counts[kind]).toBeGreaterThan(0);
    expect(records.children).toHaveLength(counts.children);
    // The two kinds known by their own fields are read, not kept.
    expect(records.attendance).toBeUndefined();
    expect(records.marks).toBeUndefined();
  });

  it("lists in FIELDS every field its records use", async () => {
    for (const kind of KINDS) {
      for (const r of lines(MINI, kind)) {
        for (const key of Object.keys(r)) expect(Object.keys(FIELDS[kind])).toContain(key);
      }
    }
  });
});

describe("one record", () => {
  it("names unknown and missing fields", () => {
    expect(checkRecord("subjects", { id: "x", name: "Art", colour: "red" })).toEqual(["unknown field colour"]);
    expect(checkRecord("subjects", { id: "x" })).toEqual(["name is missing"]);
    expect(checkRecord("groups", { id: "g", session: "s", subject: "x", kind: "custom", name: "G" })).toEqual([
      "sections is missing (a list, possibly empty)",
    ]);
  });

  it("checks shapes: dates that exist, moments with an offset, the values a field allows", () => {
    expect(isDate("2026-02-28")).toBe(true);
    expect(isDate("2026-02-30")).toBe(false);
    expect(isDate("26-02-28")).toBe(false);
    expect(isMoment("2026-07-15T15:00:00+05:30")).toBe(true);
    expect(isMoment("2026-07-15T15:00:00")).toBe(false);
    expect(checkRecord("attendance", { child: "c", day: "2026-07-15", status: "late" })).toEqual([
      "status must be one of present, absent, approved_leave, medical_leave",
    ]);
    expect(checkRecord("staff", { id: "s", full_name: "A", kind: "admin" })[0]).toMatch(/^kind must be one of principal/);
    expect(checkRecord("classes", { id: "c", name: "Class I", short_name: "1", order: 1.5 })).toEqual([
      "order must be a whole number",
    ]);
    // A pay line in rupees and paise, as a salary sheet writes it: 0.07 and
    // 1,250.57 are whole paise although a computer stores them a hair off.
    const slip = (amount: number) => ({
      id: "p", staff: "s", month: "2026-11-01", lines: [{ label: "HRA", amount, side: "earning" }], net: amount,
      recorded_by: "s", recorded_at: "2026-12-01T11:00:00+05:30",
    });
    expect(checkRecord("payslips", slip(0.07))).toEqual([]);
    expect(checkRecord("payslips", slip(1250.57))).toEqual([]);
    expect(checkRecord("payslips", slip(1250.575))[0]).toMatch(/^lines must be 1 to 40 lines/);
  });

  it("checks the rules a record keeps on its own", () => {
    expect(checkRecord("responsibilities", { id: "r", staff: "s", code: "class_teacher", from: "2026-04-01" })).toEqual([
      "a Class teacher is Class teacher of a section",
    ]);
    expect(checkRecord("places", { id: "p", child: "c", section: "s", from: "2026-04-01", to: "2026-05-01" })).toEqual([
      "to and ended_as go together",
    ]);
    expect(
      checkRecord("tests", {
        id: "t", group: "g", name: "T", max_marks: 20, held_on: "2026-07-01", shared_at: "2026-07-02T10:00:00+05:30",
      }),
    ).toEqual(["a test is shared only once published"]);
    expect(checkRecord("marks", { test: "t", child: "c", marks: 4, absent: true })).toEqual([
      "an absent child has no marks",
    ]);
    expect(
      checkRecord("sessions", {
        id: "s", name: "2026-27", starts_on: "2026-04-01", ends_on: "2027-03-31",
        terms: [{ name: "Term I", starts_on: "2026-03-01", ends_on: "2026-09-30" }],
      }),
    ).toEqual(["term Term I falls outside the session"]);
    expect(checkRecord("subject_choices", { id: "x", child: "c", session: "s", subject: "u", from: "2026-04-01" })).toEqual([
      "a subject choice needs its group",
    ]);
  });

  it("reads a moment's day in India", () => {
    expect(indiaDay("2026-07-15T20:00:00Z")).toBe("2026-07-16");
    expect(indiaDay("2026-07-15T23:59:00+05:30")).toBe("2026-07-15");
  });
});

describe("a package", () => {
  it("is refused whole when package.json is wrong", () => {
    const dir = copyOfMini();
    const good = readFileSync(join(dir, "package.json"), "utf8");
    const write = (m: unknown) => writeFileSync(join(dir, "package.json"), JSON.stringify(m));
    const manifest = JSON.parse(good);

    write({ ...manifest, format: "rahat-school-import/2" });
    expect(() => readManifest(dir)).toThrow(PackageRefusal);
    write({ ...manifest, source: "Mini School" });
    expect(() => readManifest(dir)).toThrow(/source must be/);
    write({ ...manifest, files: { ...manifest.files, fees: 3 } });
    expect(() => readManifest(dir)).toThrow(/unknown kind fees/);
    const noSessions = { ...manifest.files };
    delete noSessions.sessions;
    write({ ...manifest, files: noSessions });
    expect(() => readManifest(dir)).toThrow(/a package holds sessions/);
    rmSync(join(dir, "remarks.jsonl"));
    write(manifest);
    expect(() => readManifest(dir)).toThrow(/remarks.jsonl is not there/);
  });

  it("names a duplicate id, a reference to nothing and a count that differs", async () => {
    const dir = copyOfMini();
    const children = lines(dir, "children");
    rewrite(dir, "children", [...children, { ...children[0] }]);
    const places = lines(dir, "places");
    places[0] = { ...places[0], section: "nowhere" };
    rewrite(dir, "places", places);
    const notes = lines(dir, "notices");
    rewrite(dir, "notices", notes.slice(1), false);

    const { problems } = await checkPackage(dir);
    expect(problems).toContainEqual({ kind: "children", line: children.length + 1, key: "ch-01", problem: "the id appears twice" });
    expect(problems).toContainEqual({
      kind: "places", line: 1, key: places[0].id, problem: "section names nowhere, which is not in sections",
    });
    expect(problems).toContainEqual({
      kind: "notices", line: 0, key: "", problem: `package.json says ${notes.length} records, the file holds ${notes.length - 1}`,
    });
  });

  it("names a register line twice over, and a calendar day replacing one that is not there", async () => {
    const dir = copyOfMini();
    const att = lines(dir, "attendance");
    rewrite(dir, "attendance", [...att, { ...att[3], status: "absent" }]);
    const days = lines(dir, "calendar_days");
    days[0] = { ...days[0], replaces: "d-missing" };
    rewrite(dir, "calendar_days", days);

    const { problems } = await checkPackage(dir);
    expect(problems).toContainEqual({
      kind: "attendance", line: att.length + 1, key: `${att[3].child} ${att[3].day}`, problem: "appears twice",
    });
    expect(problems).toContainEqual({
      kind: "calendar_days", line: 1, key: days[0].id, problem: "replaces names d-missing, which is not in calendar_days",
    });
  });

  it("names a line that is not JSON", async () => {
    const dir = copyOfMini();
    writeFileSync(join(dir, "subjects.jsonl"), readFileSync(join(dir, "subjects.jsonl"), "utf8").replace(/\n$/, "\n{oops\n"));
    const manifest = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    manifest.files.subjects += 1;
    writeFileSync(join(dir, "package.json"), JSON.stringify(manifest));
    const { problems } = await checkPackage(dir);
    expect(problems.map((p) => p.kind + ":" + p.problem.slice(0, 8))).toContain("subjects:not JSON");
  });
});

describe("the database the tools write to", () => {
  it("is only one on this machine", () => {
    expect(checkLocalUrl("postgresql://postgres:postgres@127.0.0.1:54322/postgres")).toMatch(/^postgresql:/);
    expect(checkLocalUrl("postgresql://postgres:postgres@localhost:55432/postgres")).toMatch(/^postgresql:/);
    expect(() => checkLocalUrl("postgresql://postgres.abc:pw@aws-0-ap-south-1.pooler.supabase.com:5432/postgres")).toThrow(
      /REFUSING: DATABASE_URL points at aws-0-ap-south-1.pooler.supabase.com/,
    );
    expect(() => checkLocalUrl("postgresql://postgres:pw@db.abcdefghijklmnopqrst.supabase.co:5432/postgres")).toThrow(LoadRefusal);
    expect(() => checkLocalUrl(undefined)).toThrow(/DATABASE_URL is not set/);
    expect(() => checkLocalUrl("https://127.0.0.1:54321")).toThrow(/postgresql:\/\//);
  });

  it("never prints the password", () => {
    expect(describeUrl("postgresql://postgres:Fake-Pw-7Q2x@127.0.0.1:54322/postgres")).toBe(
      "postgresql://postgres@127.0.0.1:54322/postgres",
    );
    let message = "";
    try {
      checkLocalUrl("postgresql://postgres:Fake-Pw-7Q2x@db.example.com:5432/postgres");
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).not.toContain("Fake-Pw-7Q2x");
  });
});

describe("school:create's command line", () => {
  it("takes the school from a package, or from flags", () => {
    expect(parseCreateArgs(["--package", MINI, "--admin-email", "Admin@Mini-School.test"])).toEqual({
      slug: "mini-school", name: "Mini School", board: "CBSE", udiseCode: null, adminEmail: "admin@mini-school.test", adminName: null,
    });
    expect(parseCreateArgs(["--slug", "x", "--name", "X", "--admin-email", "a@x.test", "--admin-name", "Asha"])).toMatchObject({
      slug: "x", name: "X", adminName: "Asha",
    });
  });

  it("names the admin from the package's admin_name, unless --admin-name says otherwise", () => {
    const dir = copyOfMini();
    const manifest = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    writeFileSync(join(dir, "package.json"), JSON.stringify({ ...manifest, school: { ...manifest.school, admin_name: "Rahul Tyagi" } }));
    expect(parseCreateArgs(["--package", dir, "--admin-email", "a@x.test"]).adminName).toBe("Rahul Tyagi");
    expect(parseCreateArgs(["--package", dir, "--admin-email", "a@x.test", "--admin-name", "Asha"]).adminName).toBe("Asha");
    writeFileSync(join(dir, "package.json"), JSON.stringify({ ...manifest, school: { ...manifest.school, admin_name: " " } }));
    expect(() => readManifest(dir)).toThrow(/admin_name/);
  });

  it("refuses what it cannot use", () => {
    expect(() => parseCreateArgs(["--slug", "x", "--admin-email", "a@x.test"])).toThrow(/--slug and --name/);
    expect(() => parseCreateArgs(["--package", MINI, "--admin-email", "nobody"])).toThrow(/email address/);
    expect(() => parseCreateArgs(["--package", MINI, "--admin-email", "a@x.test", "--colour", "red"])).toThrow(/unknown flag/);
    expect(() => parseCreateArgs(["--package"])).toThrow(/needs a value/);
  });
});

describe("school:import's command line", () => {
  it("loads up to today in India unless told another day", () => {
    const evening = new Date("2026-10-30T20:00:00Z");
    expect(todayInIndia(evening)).toBe("2026-10-31");
    expect(parseImportArgs([MINI], evening)).toEqual({ dir: MINI, upTo: "2026-10-31" });
    expect(parseImportArgs([MINI, "--up-to", "2026-09-30"], evening)).toEqual({ dir: MINI, upTo: "2026-09-30" });
  });

  it("refuses what it cannot use", () => {
    expect(() => parseImportArgs([])).toThrow(/give the package's folder/);
    expect(() => parseImportArgs([MINI, "--up-to", "30-09-2026"])).toThrow(/--up-to needs a date/);
    expect(() => parseImportArgs([MINI, "--up-to"])).toThrow(/--up-to needs a date/);
    expect(() => parseImportArgs([MINI, MINI])).toThrow(/one folder at a time/);
    expect(() => parseImportArgs([MINI, "--fast"])).toThrow(/unknown flag --fast/);
  });

  it("reports each kind's counts and every record left out", () => {
    const text = describeReport(
      {
        tallies: { children: { loaded: 20, there: 1, waiting: 2, leftOut: 1 } },
        problems: [{ kind: "children", key: "ch-07", problem: "a place cannot start before the child's admission" }],
        more: 0,
      },
      "2026-10-30",
    );
    expect(text).toContain("Loaded up to 2026-10-30.");
    expect(text).toMatch(/children\s+20\s+1\s+2\s+1/);
    expect(text).toContain("1 record was left out:\n  children (ch-07): a place cannot start before the child's admission");
  });
});
