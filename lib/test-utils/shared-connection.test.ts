// The one database connection a test file's tests share (lib/test-utils/shared-connection.ts, #1268). The check
// that matters runs through Vitest itself: the fixture in late-test-fixture/, whose first test runs past its time
// limit, is run in a Vitest of its own, and its second test must pass.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { testLimit } from "../test-time";
import { sharedConnection } from "./shared-connection";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "../..");

type Report = { testResults: { assertionResults: { title: string; status: string }[] }[] };

/** Runs the fixture in a Vitest of its own: each of its tests as "title: passed" or "title: failed", and what it printed. */
function runTheFixture(): { tests: string[]; printed: string } {
  const dir = mkdtempSync(path.join(tmpdir(), "late-test-"));
  try {
    const out = path.join(dir, "report.json");
    // The worker's own Vitest settings stay out, so the child is a run of its own.
    const env: NodeJS.ProcessEnv = { ...process.env, NO_COLOR: "1" };
    for (const key of Object.keys(env)) if (key.startsWith("VITEST")) delete env[key];
    const run = spawnSync(
      process.execPath,
      [
        path.join(REPO_ROOT, "node_modules/vitest/vitest.mjs"),
        "run",
        "--root",
        path.join(HERE, "late-test-fixture"),
        "--reporter=default",
        "--reporter=json",
        `--outputFile.json=${out}`,
      ],
      // spawnSync holds this worker, so this test's own time limit cannot fire while the child runs: the child
      // gets a shorter one of its own.
      { cwd: REPO_ROOT, env, encoding: "utf8", timeout: testLimit(50_000) },
    );
    if (run.error || !existsSync(out)) {
      const why = run.error ? run.error.message : `it ended with code ${run.status} and wrote no report`;
      throw new Error(`The fixture's own Vitest run did not finish: ${why}.\n${run.stdout}${run.stderr}`);
    }
    const report = JSON.parse(readFileSync(out, "utf8")) as Report;
    const tests = report.testResults.flatMap((file) => file.assertionResults.map((t) => `${t.title}: ${t.status}`));
    // The JSON report keeps a time-out's placeholder message; the printed report has the real one.
    return { tests, printed: `${run.stdout}${run.stderr}` };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** A stand-in connection that counts what was done to it. */
function standIn(number: number) {
  return { number, ended: false, endedAtTheDatabase: false, async end() { this.ended = true; }, on() { return this; } };
}

describe("one database connection shared by a test file's tests (#1268)", () => {
  it("a database test that runs past its time limit fails alone: the next test runs on a fresh connection and passes", () => {
    const { tests, printed } = runTheFixture();
    expect(tests).toEqual(["runs past its time limit: failed", "runs next, on a fresh connection, and passes: passed"]);
    expect(printed).toMatch(/> runs past its time limit\s+Error: Test timed out in \d+ms/);
  }, testLimit(60_000));

  it("a test that passes leaves its connection to the next test", async () => {
    let opened = 0;
    const db = sharedConnection(async () => standIn(++opened), async () => {});
    await db.open();
    await db.around(async () => {}, { task: { result: { state: "pass" } } });
    await db.around(async () => {}, { task: { result: { state: "pass" } } });
    expect(opened).toBe(1);
    expect(db.client.number).toBe(1);
    expect(db.client.ended).toBe(false);
  });

  it("after a test fails, its connection is ended at the database and in the test file, and the next test gets a fresh one", async () => {
    let opened = 0;
    const connections: ReturnType<typeof standIn>[] = [];
    const db = sharedConnection(
      async () => {
        const c = standIn(++opened);
        connections.push(c);
        return c;
      },
      async (fresh, old) => {
        expect(fresh.number).toBe(2);
        old.endedAtTheDatabase = true;
      },
    );
    await db.open();
    let ranOn = 0;
    await db.around(async () => {
      ranOn = db.client.number;
    }, { task: { result: { state: "fail" } } });
    expect(ranOn).toBe(1);
    expect(connections[0]).toMatchObject({ endedAtTheDatabase: true, ended: true });
    expect(db.client.number).toBe(2);
    expect(db.client.ended).toBe(false);
  });
});
