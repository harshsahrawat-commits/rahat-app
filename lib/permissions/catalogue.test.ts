import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  ADMIN_ONLY_CODES,
  DEFAULT_KINDS,
  ORIGINAL_KIND_KEYS,
  PERMISSION_CODES,
  checkKindCodes,
  isPermissionCode,
  permission,
  permissionSentence,
} from "./catalogue";
import { can, firstHeld } from "./check";

const MIGRATION = readFileSync(
  path.join(__dirname, "../../supabase/migrations/20260929120000_staff_kinds_and_designations.sql"),
  "utf8",
);
// Step 5a, where the database's floor for records, forms and Tasks became the
// five original kinds (has_original_kind).
const RECORDS_MIGRATION = readFileSync(
  path.join(__dirname, "../../supabase/migrations/20261001120000_records_on_sections.sql"),
  "utf8",
);

describe("the permission catalogue", () => {
  it("has unique codes in a dotted, lowercase form", () => {
    expect(new Set(PERMISSION_CODES).size).toBe(PERMISSION_CODES.length);
    for (const code of PERMISSION_CODES) expect(code).toMatch(/^[a-z]+\.[a-z_]+$/);
  });

  it("keeps exactly the codes the database knows", () => {
    const body = MIGRATION.match(/function public\.permission_code_is_known[\s\S]*?\$\$;/)?.[0] ?? "";
    const inSql = [...body.matchAll(/'([a-z]+\.[a-z_]+)'/g)].map((m) => m[1]);
    expect(new Set(inSql)).toEqual(new Set(PERMISSION_CODES));
  });

  it("marks set-up and staff management as the admin's alone", () => {
    expect([...ADMIN_ONLY_CODES].sort()).toEqual(["setup.manage", "staff.manage"]);
  });

  it("explains every code in one sentence and says who enforces it", () => {
    for (const code of PERMISSION_CODES) {
      const p = permission(code)!;
      expect(p.sentence.length).toBeGreaterThan(15);
      expect(["database", "both", "nothing_yet"]).toContain(p.enforcedBy);
      if (p.planned) expect(p.enforcedBy).toBe("nothing_yet");
    }
    expect(permission("nope")).toBeNull();
    // Sentences are written with the school's own words.
    const terms = { Class: "Grade", Classes: "Grades", Section: "Division", Sections: "Divisions" };
    expect(permissionSentence(permission("attendance.own_sections")!, terms)).toBe(
      "Mark and see attendance for the Divisions they are responsible for.",
    );
    expect(permissionSentence(permission("setup.manage")!, terms)).toContain("sessions, Grades, Divisions, subjects");
    for (const code of PERMISSION_CODES) expect(permissionSentence(permission(code)!, terms)).not.toMatch(/[{}]/);
    expect(isPermissionCode("marks.all")).toBe(true);
    expect(isPermissionCode("marks.everything")).toBe(false);
  });
});

describe("who refuses a code today (#186)", () => {
  it("claims no check in Rahat's screens: no page or action reads a kind's codes yet", () => {
    // "app" was the value for "Rahat's screens check the tick"; none does
    // until step 5b wires can() in.
    for (const code of PERMISSION_CODES) expect(permission(code)!.enforcedBy).not.toBe("app");
  });

  it("says both only of the two admin-only codes, which Rahat's screens and the database keep to the Admin", () => {
    const both = PERMISSION_CODES.filter((c) => permission(c)!.enforcedBy === "both");
    expect([...both].sort()).toEqual([...ADMIN_ONLY_CODES].sort());
  });

  it("leaves forms and the Tasks queue to the database, which admits only the five original kinds since step 5a", () => {
    expect(permission("documents.capture")!.enforcedBy).toBe("database");
    expect(permission("tasks.review")!.enforcedBy).toBe("database");
    expect(permission("health.read")!.enforcedBy).toBe("database");
  });
});

describe("the default kinds", () => {
  it("are ten, with admin first and the no-sign-in kind holding nothing", () => {
    expect(DEFAULT_KINDS).toHaveLength(10);
    expect(DEFAULT_KINDS[0]!.key).toBe("admin");
    expect(DEFAULT_KINDS[0]!.codes).toEqual(PERMISSION_CODES);
    const support = DEFAULT_KINDS.find((k) => k.key === "support")!;
    expect(support.noSignIn).toBe(true);
    expect(support.codes).toEqual([]);
  });

  it("match the kinds the migration writes into every school, code for code", () => {
    const body = MIGRATION.match(/function public\.seed_default_staff_kinds[\s\S]*?on conflict do nothing;/)?.[0] ?? "";
    // One row per kind: (s, 'key', 'role', 'Name', 'description', array[...] | '{}'::text[], bool)
    const rows = [
      ...body.matchAll(/\(s, '([a-z_]+)', '([a-z]+)', '((?:[^']|'')+)',\s*'(?:[^']|'')*',\s*(array\[[\s\S]*?\]|'\{\}'::text\[\]),\s*(true|false)\)/g),
    ];
    expect(rows.length).toBe(DEFAULT_KINDS.length);
    for (const [, key, role, name, codesSql, noSignIn] of rows) {
      const kind = DEFAULT_KINDS.find((k) => k.key === key);
      expect(kind, key).toBeDefined();
      expect(kind!.role).toBe(role);
      expect(kind!.name).toBe(name!.replace(/''/g, "'"));
      const codes = codesSql!.startsWith("'{}'") ? [] : [...codesSql!.matchAll(/'([a-z_.]+)'/g)].map((m) => m[1]);
      expect(codes, key).toEqual([...kind!.codes]);
      expect(noSignIn === "true").toBe(kind!.noSignIn === true);
    }
  });

  it("names the five original kinds, the role words the database's floor admits", () => {
    expect([...ORIGINAL_KIND_KEYS].sort()).toEqual(["admin", "counselor", "office", "principal", "teacher"]);
    const body = RECORDS_MIGRATION.match(/function public\.has_original_kind[\s\S]*?\$\$;/)?.[0] ?? "";
    const roles = body.match(/st\.role in \(([^)]*)\)/)?.[1] ?? "";
    expect(new Set([...roles.matchAll(/'([a-z]+)'/g)].map((m) => m[1]))).toEqual(new Set(ORIGINAL_KIND_KEYS));
    for (const key of ORIGINAL_KIND_KEYS) expect(DEFAULT_KINDS.find((k) => k.key === key)!.role).toBe(key);
  });

  it("only the admin kind holds an admin-only code", () => {
    for (const kind of DEFAULT_KINDS) {
      const result = checkKindCodes(kind.codes, { isAdminKind: kind.key === "admin" });
      expect(result.ok, kind.key).toBe(true);
    }
  });
});

describe("checkKindCodes", () => {
  it("cleans a valid set into catalogue order without repeats", () => {
    const result = checkKindCodes(["marks.all", "pupils.read_names", "marks.all"]);
    expect(result).toEqual({ ok: true, codes: ["pupils.read_names", "marks.all"] });
  });

  it("refuses an unknown code, and an admin-only code on any other kind", () => {
    expect(checkKindCodes(["pupils.read_names", "fees.everything"])).toEqual({
      ok: false,
      reason: "unknown_code",
      code: "fees.everything",
    });
    expect(checkKindCodes(["staff.manage"])).toEqual({ ok: false, reason: "admin_only", code: "staff.manage" });
    expect(checkKindCodes(["staff.manage"], { isAdminKind: true })).toEqual({ ok: true, codes: ["staff.manage"] });
  });
});

describe("can", () => {
  it("answers from the kind's codes, and yes to everything for an admin", () => {
    const teacher = { role: "teacher", codes: ["pupils.read_names", "marks.own_groups"] };
    expect(can(teacher, "marks.own_groups")).toBe(true);
    expect(can(teacher, "marks.all")).toBe(false);
    expect(can({ role: "admin", codes: [] }, "health.write")).toBe(true);
    expect(firstHeld(teacher, ["marks.all", "marks.own_groups"])).toBe("marks.own_groups");
    expect(firstHeld(teacher, ["attendance.all", "attendance.own_sections"])).toBeNull();
  });
});
