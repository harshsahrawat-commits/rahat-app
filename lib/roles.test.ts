import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { ACCOUNT_KINDS, ADMIN_ROLE, isAdminRole, roleSatisfies } from "./roles";

describe("roleSatisfies", () => {
  it("passes a role that is on the list", () => {
    expect(roleSatisfies("principal", ["principal", "office"])).toBe(true);
    expect(roleSatisfies("office", ["principal", "office"])).toBe(true);
  });

  it("refuses a role that is not on the list", () => {
    expect(roleSatisfies("teacher", ["principal", "office"])).toBe(false);
    expect(roleSatisfies("counselor", ["principal", "office"])).toBe(false);
  });

  it("passes the admin for every list, as has_role() does", () => {
    expect(roleSatisfies(ADMIN_ROLE, ["principal", "office"])).toBe(true);
    expect(roleSatisfies(ADMIN_ROLE, ["counselor"])).toBe(true);
    expect(roleSatisfies(ADMIN_ROLE, [])).toBe(true);
  });

  it("never passes a role outside Rahat's account kinds", () => {
    expect(roleSatisfies("parent", ["principal", "office", "counselor", "teacher"])).toBe(false);
    expect(roleSatisfies("", ["principal"])).toBe(false);
    // Case matters: the database stores lowercase codes.
    expect(roleSatisfies("Admin", ["principal"])).toBe(false);
  });
});

describe("isAdminRole", () => {
  it("is true only for the admin account kind", () => {
    expect(isAdminRole("admin")).toBe(true);
    for (const role of ["principal", "teacher", "office", "counselor", "parent", "", null, undefined]) {
      expect(isAdminRole(role), String(role)).toBe(false);
    }
  });
});

describe("ACCOUNT_KINDS matches the database", () => {
  // The global 'role' vocabulary is written only by migrations. Collect every
  // role code inserted or deleted there, in file order, and compare.
  it("equals the global role vocabulary the migrations leave behind", () => {
    const dir = join(__dirname, "..", "supabase", "migrations");
    const roles = new Set<string>();
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
      const sql = readFileSync(join(dir, file), "utf8").replace(/--[^\n]*/g, "");
      for (const m of sql.matchAll(/\(null,\s*'role',\s*'([a-z_]+)'/g)) roles.add(m[1]);
      for (const m of sql.matchAll(
        /delete from public\.vocab[^;]*domain\s*=\s*'role'[^;]*code\s*=\s*'([a-z_]+)'/g,
      )) {
        roles.delete(m[1]);
      }
    }
    expect([...roles].sort()).toEqual([...ACCOUNT_KINDS].sort());
  });
});
