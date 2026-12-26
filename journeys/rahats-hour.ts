// Rahat's hourly clock, for a journey that needs what it does (journey 41).
// On the live site the database's clock calls POST /api/clock each hour
// (docs/operations.md, "Rahat's clock"); the test stack has no clock and no
// clock secret, so a journey runs the one database function that part of the
// hour calls, exactly as the clock does, and nothing else of it, and reads the
// days that function goes by. It runs only
// on the local test stack's database and refuses any other address, so
// production is never touched.
import pg from "pg";
import { isLocalDatabase } from "./school-day-rule";

const DATABASE_URL = process.env.JOURNEY_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

/** The hour's check for official forms: Rahat asks the families whose child's details are needed for one (lib/parent/forms-clock.ts). */
export async function rahatAsksFamiliesBeforeForms(): Promise<void> {
  await run("select public.ask_families_before_forms()");
}

/** The first and last day Rahat asks families for CBSE in the year of `today`, from the one place that keeps them. */
export async function daysRahatAsksForCbse(today: string): Promise<{ opens: string; closes: string }> {
  const [days] = await run<{ opens: string; closes: string }>(
    "select opens_on::text as opens, closes_on::text as closes from public.board_form_window(null, $1)",
    [Number(today.slice(0, 4))],
  );
  return days;
}

async function run<Row extends pg.QueryResultRow>(sql: string, values: unknown[] = []): Promise<Row[]> {
  if (!isLocalDatabase(DATABASE_URL)) throw new Error("A journey runs Rahat's hourly check only on the local test stack's database.");
  const client = new pg.Client({ connectionString: DATABASE_URL });
  await client.connect();
  try {
    return (await client.query<Row>(sql, values)).rows;
  } finally {
    await client.end();
  }
}
