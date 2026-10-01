// Static shape guard for the out-of-band storage policy (supabase/storage/
// documents_bucket.sql). The full cross-school isolation proof lives in
// supabase/rls.integration.test.ts (DB-backed, RLS integration CI job); this file
// needs no database, so it runs in the everyday Quality-gates `npm test` and
// catches a policy that drifts open — a public bucket, a missing school scope, or
// a mutation path on write-once evidence — before it can be applied to prod.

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

  it("scopes every policy to the owning school's form-using kinds on the path prefix (#187)", () => {
    const policies = POLICY_SQL.match(/create\s+policy[\s\S]*?;/gi) ?? [];
    expect(policies.length).toBeGreaterThanOrEqual(2);
    for (const p of policies) {
      expect(p).toMatch(
        /has_original_kind\(\s*\(\(storage\.foldername\(name\)\)\[1\]\)::uuid\s*\)/i,
      );
      expect(p).toMatch(/bucket_id\s*=\s*'documents'/i);
    }
  });

  it("defines NO update/delete/all policy — blobs are write-once evidence", () => {
    expect(POLICY_SQL).not.toMatch(
      /create\s+policy[^;]*on\s+storage\.objects\s+for\s+(update|delete|all)\b/i,
    );
  });

  it("only ever grants read + write (select + insert), nothing mutating", () => {
    const cmds = (POLICY_SQL.match(/for\s+(select|insert|update|delete|all)\b/gi) ?? [])
      .map((m) => m.split(/\s+/)[1].toLowerCase());
    expect(cmds.length).toBeGreaterThanOrEqual(2);
    expect(new Set(cmds)).toEqual(new Set(["select", "insert"]));
  });
});
