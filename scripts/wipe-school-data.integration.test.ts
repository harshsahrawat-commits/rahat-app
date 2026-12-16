// The test-data wipe's trigger check against a real database (#1449): the
// wipe stops when a table it empties carries a TRUNCATE-level trigger, and
// only then. pg_cron puts such a trigger on its own table `cron.job` on every
// Rahat database, which the wipe never touches, so a trigger outside `public`
// must not stop it. Runs on a database of its own on the RLS suite's
// disposable server, with the real migrations replayed.
//
// Self-skips when RLS_TEST_DATABASE_URL is unset, so `npm test` stays green
// with no database; `npm run test:rls` and the CI job set it.

import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testLimit } from "@/lib/test-time";
import { freshDatabase } from "./school-import/test-database";
import { checkNoTruncateTriggers, readTruncateTriggers } from "./wipe-school-data-lib.mjs";

const BASE = process.env.RLS_TEST_DATABASE_URL;
const dbDescribe = BASE ? describe : describe.skip;

dbDescribe("the test-data wipe's check for TRUNCATE triggers, on a real database", () => {
  let db: pg.Client;

  beforeAll(async () => {
    const url = await freshDatabase(BASE as string, "wipe_school_data_test");
    db = new pg.Client({ connectionString: url });
    await db.connect();
    // A stand-in for pg_cron's table and its TRUNCATE trigger, where the
    // extension itself is not installed on the test server.
    await db.query(`
      create schema if not exists cron;
      create table if not exists cron.job (jobid bigint primary key);
      create or replace function cron.wipe_test_noop() returns trigger language plpgsql as $f$ begin return null; end $f$;
      create trigger wipe_test_cron_truncate after truncate on cron.job for each statement execute function cron.wipe_test_noop();
    `);
  }, testLimit(120_000));

  afterAll(async () => {
    await db?.end();
  });

  it("a TRUNCATE trigger on pg_cron's own table does not stop the wipe", async () => {
    const triggers = await readTruncateTriggers(db);
    expect(triggers).toEqual([]);
    expect(() => checkNoTruncateTriggers(triggers)).not.toThrow();
  });

  it("a TRUNCATE trigger on a table the wipe empties still stops it", async () => {
    await db.query(`
      create or replace function public.wipe_test_noop() returns trigger language plpgsql as $f$ begin return null; end $f$;
      create trigger wipe_test_events_truncate after truncate on public.events for each statement execute function public.wipe_test_noop();
    `);
    try {
      const triggers = await readTruncateTriggers(db);
      expect(triggers).toEqual([{ table: "events", trigger: "wipe_test_events_truncate" }]);
      expect(() => checkNoTruncateTriggers(triggers)).toThrow(/wipe_test_events_truncate/);
    } finally {
      await db.query("drop trigger wipe_test_events_truncate on public.events; drop function public.wipe_test_noop()");
    }
  });
});
