// Rahat's hourly clock, for a journey that needs what it does (journey 41).
// On the live site the database's clock calls POST /api/clock each hour
// (docs/operations.md, "Rahat's clock"); the test stack has no clock and no
// clock secret, so a journey runs the one database function that part of the
// hour calls, exactly as the clock does, and nothing else of it. It runs only
// on the local test stack's database and refuses any other address, so
// production is never touched.
import pg from "pg";
import { isLocalDatabase } from "./school-day-rule";

const DATABASE_URL = process.env.JOURNEY_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

/** The hour's check for official forms: Rahat asks the families whose child's details are needed for one (lib/parent/forms-clock.ts). */
export async function rahatAsksFamiliesBeforeForms(): Promise<void> {
  if (!isLocalDatabase(DATABASE_URL)) throw new Error("A journey runs Rahat's hourly check only on the local test stack's database.");
  const client = new pg.Client({ connectionString: DATABASE_URL });
  await client.connect();
  try {
    await client.query("select public.ask_families_before_forms()");
  } finally {
    await client.end();
  }
}
