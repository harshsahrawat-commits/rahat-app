// The sound patterns Rahat sends the database (lib/speech/heard-names.ts,
// `soundPattern`) read on a real PostgreSQL as JavaScript reads them, so the
// search for a child by sound (searchChildrenBySound in
// app/[school]/students/read.ts) never loses a spelling the smoothing would
// take (#1536; the review of #1544 at 8b0d173 found the dotted letters of
// Indian names, ṛ, ṣ, ṇ, missing). Only `select <name> ~* <pattern>`: no
// table is read or written.
//
// Self-skips when RLS_TEST_DATABASE_URL is unset; `npm run test:rls` and the
// CI job set it.

import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { soundPattern, soundsLike, soundWords } from "./heard-names";

const BASE = process.env.RLS_TEST_DATABASE_URL;
const dbDescribe = BASE ? describe : describe.skip;

// [said, name]: spellings that sound alike, and some that only look alike.
const PAIRS: [string, string][] = [
  ["Kabeer", "Kabir Test"],
  ["Kabir", "Kabeer Shah"],
  ["Kabir", "Kabier Rao"],
  ["Kabir", "Kabirdas Test"],
  ["Kabir", "Akabir Test"],
  ["Pooja", "Puja Rao"],
  ["Lakshmi", "Laxmi Iyer"],
  ["Laxmi", "Lakshmi Venkataraman"],
  ["Smita", "Smitha Nair"],
  ["Arav", "Aarav Mehta"],
  ["Wasim", "Vasim Khan"],
  ["Farhan", "Pharhan Ali"],
  ["Siddharth", "Sidharth Rao"],
  ["Dsouza", "Joel D'Souza"],
  ["Dsouza", "Joel D’Souza"],
  ["Dsouza", "Joel D`Souza"],
  ["Kabeer", "Kabīr Test"],
  ["Kabeer", "Kabi\u0304r Test"],
  ["Rene", "René Pinto"],
  ["Krishna", "Kṛiṣhṇa Rao"],
  ["Krishna", "Kr\u0323is\u0323hn\u0323a Rao"],
  ["Vithal", "Viṭhal Rao"],
  ["Vitthal", "Viṭṭhal Rao"],
  ["Nilkanth", "Nīlkaṇṭh Rao"],
  ["Nilkanth", "Ni\u0304lkan\u0323t\u0323h Rao"],
  ["Lakshmi", "Lakṣhmi Rao"],
  ["Farhan", "P̣harhan Ali"],
  ["Rohit", "Mohit Rao"],
  ["Riya", "Diya Test"],
];

dbDescribe("the sound patterns on a real database", () => {
  let db: pg.Client;

  beforeAll(async () => {
    db = new pg.Client({ connectionString: BASE });
    await db.connect();
  });

  afterAll(async () => {
    await db?.end();
  });

  const inPostgres = async (name: string, pattern: string) => (await db.query<{ hit: boolean }>("select $1::text ~* $2::text as hit", [name, pattern])).rows[0]!.hit;

  it("reads every pattern as JavaScript does, and never loses a name the smoothing takes for the one said", async () => {
    for (const [said, name] of PAIRS) {
      for (const key of soundWords(said)!) {
        const pattern = soundPattern(key);
        expect(await inPostgres(name, pattern), `${said} (${key}) in ${name}`).toBe(new RegExp(pattern, "i").test(name));
      }
      if (soundsLike(said, name)) {
        for (const key of soundWords(said)!) expect(await inPostgres(name, soundPattern(key)), `${said} in ${name}`).toBe(true);
      }
    }
  });

  it("finds Viṭhal, Viṭṭhal and Nīlkaṇṭh Rao when Vithal, Vitthal and Nilkanth are said, a dotted letter before an h", async () => {
    expect(await inPostgres("Viṭhal Rao", soundPattern("vital"))).toBe(true);
    expect(await inPostgres("Viṭṭhal Rao", soundPattern("vital"))).toBe(true);
    expect(await inPostgres("Nīlkaṇṭh Rao", soundPattern("nilkant"))).toBe(true);
  });

  it("finds Kṛiṣhṇa Rao when Krishna is said, with the dotted letters written whole or as a letter and its dot", async () => {
    expect(await inPostgres("Kṛiṣhṇa Rao", soundPattern("krishna"))).toBe(true);
    expect(await inPostgres("Kr\u0323is\u0323hn\u0323a Rao", soundPattern("krishna"))).toBe(true);
  });
});
