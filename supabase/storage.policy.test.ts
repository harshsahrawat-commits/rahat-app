// Static shape guard for the out-of-band storage file (supabase/storage/
// documents_bucket.sql). Since the paperwork pipeline was parked (#210) the
// bucket stays, private, with no policy for anyone signed in; the DB-backed
// proof lives in supabase/rls.integration.test.ts. This file needs no database,
// so it runs in the everyday Quality-gates `npm test` and catches a public
// bucket or a policy creeping back before it can be applied to prod.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const POLICY_SQL = readFileSync(
  join(process.cwd(), "supabase", "storage", "documents_bucket.sql"),
  "utf8",
);

describe("storage documents bucket policy", () => {
  it("creates the bucket as PRIVATE (public = false)", () => {
    // a public bucket serves files over an unauthenticated URL, bypassing RLS
    expect(POLICY_SQL).toMatch(
      /insert\s+into\s+storage\.buckets[\s\S]*?'documents'[\s\S]*?false/i,
    );
    // and never as public = true
    expect(POLICY_SQL).not.toMatch(/values[\s\S]*?'documents'[\s\S]*?,\s*true\s*\)/i);
  });

  it("is parked: no policy lets anyone signed in read or upload (#210)", () => {
    expect(POLICY_SQL).not.toMatch(/create\s+policy/i);
    expect(POLICY_SQL).toMatch(/drop\s+policy\s+if\s+exists\s+"documents read own school"\s+on\s+storage\.objects/i);
    expect(POLICY_SQL).toMatch(/drop\s+policy\s+if\s+exists\s+"documents insert own school"\s+on\s+storage\.objects/i);
  });
});
