import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  ADMIN_ONLY_CODES,
  DEFAULT_KIND_KEYS,
  DEFAULT_KINDS,
  ORIGINAL_KIND_KEYS,
  PERMISSION_CODES,
  checkKindCodes,
  defaultKind,
  isPermissionCode,
  isWholeSchoolOnly,
  needsEveryChild,
  permission,
  permissionSentence,
} from "./catalogue";
import { can } from "./check";

// The access rebuild (#64), where the catalogue took its present codes and
// the database began to enforce them.
const MIGRATION = readFileSync(
  path.join(__dirname, "../../supabase/migrations/20261003180000_access_rule_in_force.sql"),
  "utf8",
);

// The access rule's tidy-up, which stopped accepting the retired codes.
const TIDY_UP = readFileSync(
  path.join(__dirname, "../../supabase/migrations/20261003230000_access_rule_tidy_up.sql"),
  "utf8",
);

// Notices (20261029180000): "Send notices to parents", added to the
// catalogue and to the Principal, Teacher and Office kinds after the access
// rebuild. The rebuild's own lists are the catalogue without it.
const NOTICES = readFileSync(
  path.join(__dirname, "../../supabase/migrations/20261029180000_notices.sql"),
  "utf8",
);
// Remarks (20261030130000): "Write remarks about children for their
// parent-teacher meetings", added to the Principal, Teacher and Counsellor
// kinds by 20261030150000.
const REMARKS_TICK = readFileSync(
  path.join(__dirname, "../../supabase/migrations/20261030150000_remarks_tick_in_default_kinds.sql"),
  "utf8",
);
// Salaries (20261115220000): "Look after salaries", added to the catalogue and
// to the Accounts kind in one migration, since production held no school.
const SALARIES = readFileSync(
  path.join(__dirname, "../../supabase/migrations/20261115220000_salaries.sql"),
  "utf8",
);
// The admin admits children (20261124210000, #1025): the Admin kind's
// description no longer says the admin "changes no child's".
const ADMIN_ADMITS = readFileSync(
  path.join(__dirname, "../../supabase/migrations/20261124210000_admin_admits_children.sql"),
  "utf8",
);
// The admin keeps the school's other work (20261125010000, #1051): the Admin
// kind's description says the admin can do any of the school's work.
const ADMIN_OTHER_WORK = readFileSync(
  path.join(__dirname, "../../supabase/migrations/20261125010000_admin_keeps_the_schools_other_work.sql"),
  "utf8",
);
// The principal can teach (20261128000000): the Principal kind gains "Take
// attendance" and "Enter and publish marks", which the Teacher kind held
// from the start (the owner, 27 November 2026).
const PRINCIPAL_TEACHES = readFileSync(
  path.join(__dirname, "../../supabase/migrations/20261128000000_principal_teaches.sql"),
  "utf8",
);
// The board's circulars (20261128120000): the database learns "Receive the
// board's circulars", and the Principal kind gains it (the owner, 31 October
// 2026; docs/board-circulars.md).
const BOARD_CIRCULARS = readFileSync(
  path.join(__dirname, "../../supabase/migrations/20261128120000_board_circulars.sql"),
  "utf8",
);
const FEES = readFileSync(
  path.join(__dirname, "../../supabase/migrations/20261222010000_fee_plan_and_what_each_child_owes.sql"),
  "utf8",
);
const LIBRARY = readFileSync(
  path.join(__dirname, "../../supabase/migrations/20261223210000_library_books_and_who_has_them.sql"),
  "utf8",
);
// Transport (20261223090000): the school's buses. Drivers, conductors and bus
// attendants leave the Transport kind for the one that never signs in, so both
// kinds are described anew.
const TRANSPORT = readFileSync(
  path.join(__dirname, "../../supabase/migrations/20261223090000_buses_and_which_child_boards_where.sql"),
  "utf8",
);
// Driver and Marshal, two user types of their own (20261223130000; the owner,
// 22 December 2026): every school gains the two, and Support no longer names
// the people they are for.
const BUS_SIGN_IN = readFileSync(
  path.join(__dirname, "../../supabase/migrations/20261223130000_driver_and_marshal_sign_in_to_their_own_bus.sql"),
  "utf8",
);
/** The two kinds no school had before it: every school's copy comes from the seed. */
const NEW_WITH_BUS_SIGN_IN = ["driver", "marshal"];
// The Library's pages (20261226180000): the Library and laboratory kind's
// description no longer says "when built".
const LIBRARY_PAGES = readFileSync(
  path.join(__dirname, "../../supabase/migrations/20261226180000_library_in_the_menu_and_its_department.sql"),
  "utf8",
);
// One issue tick for each kind of document (20261221230000; audit F-123 and
// F-062, Harsh's answer of 5 December 2026): the database learns six ticks,
// and the Principal kind gains the five that are not relieving letters.
const ISSUE_TICKS = readFileSync(
  path.join(__dirname, "../../supabase/migrations/20261221230000_issue_tick_for_each_document_kind.sql"),
  "utf8",
);
const NEW_ISSUE_CODES = [
  "documents.issue_certificates",
  "documents.issue_letters",
  "documents.issue_circulars",
  "documents.issue_forms",
  "documents.issue_other",
  "documents.issue_relieving",
];
// A see-only health tick (20261222040000; audit F-003, b37): the database
// learns "health.see", and the Principal, Teacher and Counsellor kinds hold it
// in place of the medical room's "health.manage", which they held only to read.
const HEALTH_SEE = readFileSync(
  path.join(__dirname, "../../supabase/migrations/20261222040000_teachers_see_health_without_recording_it.sql"),
  "utf8",
);
const SWAPPED_TO_SEE = ["principal", "teacher", "counselor"];
// A see-only salaries tick (20261223070000; audit F-017, should-have b22): the admin lets
// someone read every payslip without recording pay. No kind holds it by default.
const SEE_SALARIES = readFileSync(
  path.join(__dirname, "../../supabase/migrations/20261223070000_see_salaries_without_recording_them.sql"),
  "utf8",
);
const ADDED_SINCE = ["notices.send", "remarks.write", "pay.manage", "circulars.receive", ...NEW_ISSUE_CODES, "health.see", "pay.see"];
const ADDED_TO_PRINCIPAL = ["attendance.mark", "marks.enter"];
const withoutAdded = (codes: readonly string[], key?: string) =>
  codes
    .map((c) => (c === "health.see" && key !== undefined && SWAPPED_TO_SEE.includes(key) ? "health.manage" : c))
    .filter((c) => !ADDED_SINCE.includes(c) && !(key === "principal" && ADDED_TO_PRINCIPAL.includes(c)));

// Every migration, oldest first, to find the one that defines a function last.
const MIGRATIONS_DIR = path.join(__dirname, "../../supabase/migrations");
const ALL_MIGRATIONS = readdirSync(MIGRATIONS_DIR)
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((f) => readFileSync(path.join(MIGRATIONS_DIR, f), "utf8"));

/** The SQL of one function as the access rebuild defines it. */
function fn(name: string, end = "\\$\\$;"): string {
  return MIGRATION.match(new RegExp(`function public\\.${name}[\\s\\S]*?${end}`))?.[0] ?? "";
}

/** The SQL of one function as the latest migration that defines it has it. */
function latest(name: string, end = "\\$\\$;"): string {
  const definition = new RegExp(`create or replace function public\\.${name}\\([\\s\\S]*?${end}`);
  for (const sql of [...ALL_MIGRATIONS].reverse()) {
    const found = sql.match(definition)?.[0];
    if (found) return found;
  }
  return "";
}
const codesIn = (sql: string) => [...sql.matchAll(/'([a-z]+\.[a-z_]+)'/g)].map((m) => m[1]);

describe("the permission catalogue", () => {
  it("has unique codes in a dotted, lowercase form", () => {
    expect(new Set(PERMISSION_CODES).size).toBe(PERMISSION_CODES.length);
    for (const code of PERMISSION_CODES) expect(code).toMatch(/^[a-z]+\.[a-z_]+$/);
  });

  it("keeps exactly the codes the database knows, and none of the codes retired on 3 October", () => {
    const [current, retired] = fn("permission_code_is_known").split("Retired on 3 October 2026");
    expect(codesIn(current ?? "")).toEqual(withoutAdded(PERMISSION_CODES));
    // Since the tidy-up the database knows the catalogue's codes and no others.
    const known = TIDY_UP.match(/function public\.permission_code_is_known[\s\S]*?\$\$;/)?.[0] ?? "";
    expect(codesIn(known)).toEqual(withoutAdded(PERMISSION_CODES));
    expect(codesIn(latest("permission_code_is_known"))).toEqual([...PERMISSION_CODES]);
    expect(codesIn(retired ?? "").sort()).toEqual(
      [
        "attendance.all",
        "attendance.own_sections",
        "health.read",
        "health.write",
        "marks.all",
        "marks.own_groups",
        "pupils.read_details",
        "pupils.read_names",
        "pupils.write_details",
      ].sort(),
    );
    for (const code of codesIn(retired ?? "")) expect(isPermissionCode(code!), code).toBe(false);
  });

  it("asks the database for the same codes, in the same order, as the screens show", () => {
    expect(codesIn(latest("my_codes"))).toEqual([...PERMISSION_CODES]);
    // The codes that reach one child or one Section are all the catalogue's.
    for (const name of ["codes_for_child", "codes_for_section"]) {
      const codes = codesIn(fn(name));
      expect(codes.length, name).toBeGreaterThan(0);
      for (const code of codes) expect(isPermissionCode(code!), `${name} ${code}`).toBe(true);
    }
  });

  it("marks set-up and staff management as the admin's alone", () => {
    expect([...ADMIN_ONLY_CODES].sort()).toEqual(["setup.manage", "staff.manage"]);
  });

  it("explains every code in one sentence, in the school's own words", () => {
    for (const code of PERMISSION_CODES) expect(permission(code)!.sentence.length).toBeGreaterThan(15);
    expect(permission("nope")).toBeNull();
    const terms = { Class: "Grade", Classes: "Grades", Section: "Division", Sections: "Divisions" };
    // Audit F-046: the tick no longer opens a register to mark.
    expect(permissionSentence(permission("attendance.mark")!, terms)).toBe("Read any Division's attendance register.");
    expect(permissionSentence(permission("setup.manage")!, terms)).toContain("sessions, Grades, Divisions, subjects");
    for (const code of PERMISSION_CODES) expect(permissionSentence(permission(code)!, terms)).not.toMatch(/[{}]/);
    expect(isPermissionCode("marks.see_published")).toBe(true);
    expect(isPermissionCode("marks.everything")).toBe(false);
  });

  it("says which ticks change nothing yet, because nothing is built for them", () => {
    const notBuilt = PERMISSION_CODES.filter((c) => permission(c)!.notBuilt);
    expect(notBuilt).toEqual([
      // pupils.place left this list when "Move" on a child's record was built (docs/build-plan.md, 4.1).
      "documents.capture",
      "tasks.review",
      // fees.manage left this list when payments were built (docs/fees.md, part 4),
      // transport.manage when the Transport pages were (docs/transport.md, part 2),
      // and library.manage when books could be given and taken back (docs/library.md, part 2).
    ]);
  });

  it("limits a teacher's ticks to the children in her care, except attendance", () => {
    expect(permission("attendance.mark")!.byReach).toBeUndefined();
    expect(permission("attendance.see")!.byReach).toBeUndefined();
    for (const code of ["pupils.details", "pupils.family", "marks.see_published", "health.manage", "notices.send", "remarks.write"]) {
      expect(permission(code)!.byReach, code).toBe(true);
    }
  });

  it("gives or takes salaries, seeing them, the board's circulars, relieving letters, fees, transport and the library for the whole school only, as the database holds it", () => {
    // Relieving letters joined on 21 December 2026 (20261221230000): a letter about a member of staff, not a child.
    // Transport joined on 22 December 2026 (20261223090000): keeping it reads every child's place on a bus.
    // The Library joined the same day (20261223210000): its books are the school's.
    // "See salaries" joined on 23 December 2026 (20261223070000; audit F-017): pay is about staff, not children.
    expect(PERMISSION_CODES.filter(isWholeSchoolOnly)).toEqual([
      "documents.issue_relieving", "pay.see", "pay.manage", "circulars.receive", "fees.manage", "transport.manage", "library.manage",
    ]);
    expect(SEE_SALARIES).toMatch(/add constraint staff_abilities_pay_see_whole_school check \(code <> 'pay\.see' or scope = 'school'\)/);
    expect(ISSUE_TICKS).toMatch(
      /add constraint staff_abilities_relieving_whole_school check \(code <> 'documents\.issue_relieving' or scope = 'school'\)/,
    );
    expect(isWholeSchoolOnly("health.manage")).toBe(false);
    expect(isWholeSchoolOnly("no.such")).toBe(false);
    expect(SALARIES).toMatch(/add constraint staff_abilities_pay_whole_school check \(code <> 'pay\.manage' or scope = 'school'\)/);
    expect(BOARD_CIRCULARS).toMatch(
      /add constraint staff_abilities_circulars_whole_school check \(code <> 'circulars\.receive' or scope = 'school'\)/,
    );
    expect(FEES).toMatch(/add constraint staff_abilities_fees_whole_school check \(code <> 'fees\.manage' or scope = 'school'\)/);
    expect(LIBRARY).toMatch(/add constraint staff_abilities_library_whole_school check \(code <> 'library\.manage' or scope = 'school'\)/);
    expect(TRANSPORT).toMatch(/add constraint staff_abilities_transport_whole_school check \(code <> 'transport\.manage' or scope = 'school'\)/);
  });

  it("keeps fees, transport and the library off a kind that reaches only its own children, as the database does", () => {
    expect(PERMISSION_CODES.filter(needsEveryChild)).toEqual(["fees.manage", "transport.manage", "library.manage"]);
    expect(needsEveryChild("no.such")).toBe(false);
    for (const [sql, code] of [[FEES, "fees\\.manage"], [TRANSPORT, "transport\\.manage"], [LIBRARY, "library\\.manage"]] as const) {
      expect(sql).toMatch(new RegExp(`check \\(reach = 'school' or not \\('${code}' = any\\(codes\\)\\)\\)`));
    }
    for (const k of DEFAULT_KINDS.filter((k) => k.reach === "own")) expect(k.codes.some(needsEveryChild), k.key).toBe(false);
  });
});

describe("one issue tick for each kind of document (20261221230000)", () => {
  it("names one tick for each kind a school issues, report cards keeping reports.issue", () => {
    expect(permission("reports.issue")!.sentence).toBe("Prepare and issue report cards.");
    for (const code of NEW_ISSUE_CODES) expect(isPermissionCode(code), code).toBe(true);
    const tickOf = latest("documents_issue_code");
    for (const [kind, code] of [
      ["report_card", "reports.issue"],
      ["certificate", "documents.issue_certificates"],
      ["letter", "documents.issue_letters"],
      ["circular", "documents.issue_circulars"],
      ["form", "documents.issue_forms"],
      ["other", "documents.issue_other"],
    ] as const) {
      expect(tickOf, kind).toContain(`when p_kind = '${kind}' then '${code}'`);
    }
    expect(tickOf).toContain("when p_kind = 'letter' then 'documents.issue_relieving'");
  });

  it("in a school that changes nothing, the principal issues every kind but a relieving letter, and the admin every kind", () => {
    const principal = defaultKind("principal")!.codes as readonly string[];
    for (const code of NEW_ISSUE_CODES.filter((c) => c !== "documents.issue_relieving")) expect(principal, code).toContain(code);
    expect(principal).not.toContain("documents.issue_relieving");
    expect(DEFAULT_KINDS.filter((k) => k.codes.some((c) => NEW_ISSUE_CODES.includes(c))).map((k) => k.key)).toEqual(["principal"]);
    const holds = latest("admin_holds");
    for (const code of ["reports.issue", ...NEW_ISSUE_CODES]) expect(holds, code).toContain(`'${code}'`);
  });

  it("gives everyone who held reports.issue before it the five ticks that are not relieving letters, by kind and by person", () => {
    expect(ISSUE_TICKS).toMatch(/update public\.staff_kinds k[\s\S]*?where 'reports\.issue' = any\(k\.codes\);/);
    expect(ISSUE_TICKS).toMatch(/insert into public\.staff_abilities[\s\S]*?where a\.code = 'reports\.issue';/);
    const copied = ISSUE_TICKS.match(/update public\.staff_kinds k[\s\S]*?where 'reports\.issue' = any\(k\.codes\);/)![0];
    expect(codesIn(copied).filter((c) => c !== "reports.issue")).toEqual(NEW_ISSUE_CODES.filter((c) => c !== "documents.issue_relieving"));
  });
});

describe("the default kinds", () => {
  it("are twelve, Driver and Marshal among them since 22 December 2026: the admin holds set-up and staff only, the Teacher kind alone reaches only its own children, and three never sign in to the school's pages and hold no permission", () => {
    expect(DEFAULT_KINDS).toHaveLength(12);
    expect(DEFAULT_KINDS[0]!.key).toBe("admin");
    expect(DEFAULT_KINDS[0]!.codes).toEqual(["setup.manage", "staff.manage"]);
    expect(DEFAULT_KINDS.filter((k) => k.reach === "own").map((k) => k.key)).toEqual(["teacher"]);
    const outside = DEFAULT_KINDS.filter((k) => k.noSignIn);
    expect(outside.map((k) => k.name)).toEqual(["Driver", "Marshal", "Support, no access"]);
    for (const kind of outside) expect(kind.codes, kind.key).toEqual([]);
    expect(defaultKind("medical")?.codes).toEqual(["health.manage"]);
    expect(defaultKind(null)).toBeNull();
  });

  it("follow the owner's rules of 3 October 2026", () => {
    const codes = (key: string) => defaultKind(key)!.codes as readonly string[];
    // The Teacher and Principal kinds take attendance and enter marks (the
    // principal since the owner's rule of 27 November 2026: a principal may teach).
    expect(DEFAULT_KINDS.filter((k) => k.codes.includes("attendance.mark")).map((k) => k.key)).toEqual(["principal", "teacher"]);
    expect(DEFAULT_KINDS.filter((k) => k.codes.includes("marks.enter")).map((k) => k.key)).toEqual(["principal", "teacher"]);
    // Admitting a child is the office's work.
    expect(DEFAULT_KINDS.filter((k) => k.codes.includes("pupils.admit")).map((k) => k.key)).toEqual(["office"]);
    // Nobody moves children by kind: Section allotment is a responsibility.
    expect(DEFAULT_KINDS.filter((k) => k.codes.includes("pupils.place"))).toEqual([]);
    // Published marks: principal, office and counsellor; health: not the office.
    for (const key of ["principal", "office", "counselor"]) expect(codes(key)).toContain("marks.see_published");
    // Health (audit F-003; 20261222040000): the principal, teacher and
    // counsellor see it; only the medical room holds the tick that records it;
    // the office neither.
    expect(codes("office")).not.toContain("health.manage");
    expect(codes("office")).not.toContain("health.see");
    for (const key of ["principal", "teacher", "counselor"]) {
      expect(codes(key), key).toContain("health.see");
      expect(codes(key), key).not.toContain("health.manage");
    }
    expect(DEFAULT_KINDS.filter((k) => k.codes.includes("health.manage")).map((k) => k.key)).toEqual(["medical"]);
  });

  it("match the kinds the migration seeds into every school, code for code", () => {
    const body = latest("seed_default_staff_kinds", "on conflict do nothing;");
    // One row per kind: (s, 'key', 'role', 'Name', 'description', array[...] | '{}'::text[], 'reach', bool)
    const rows = [
      ...body.matchAll(
        /\(s, '([a-z_]+)', '([a-z]+)', '((?:[^']|'')+)',\s*'((?:[^']|'')*)',\s*(array\[[\s\S]*?\]|'\{\}'::text\[\]),\s*'([a-z]+)', (true|false)\)/g,
      ),
    ];
    expect(rows.length).toBe(DEFAULT_KINDS.length);
    for (const [, key, role, name, description, codesSql, reach, noSignIn] of rows) {
      const kind = defaultKind(key);
      expect(kind, key).not.toBeNull();
      expect(kind!.role).toBe(role);
      expect(kind!.name).toBe(name!.replace(/''/g, "'"));
      expect(kind!.description, key).toBe(description!.replace(/''/g, "'"));
      expect(codesIn(codesSql!), key).toEqual([...kind!.codes]);
      expect(reach, key).toBe(kind!.reach);
      expect(noSignIn === "true").toBe(kind!.noSignIn === true);
    }
  });

  it("match the rewrite of every school's existing default kinds, code for code", () => {
    const block = MIGRATION.match(/insert into new_default_kinds[\s\S]*?;\n\nupdate/)?.[0] ?? "";
    // One row per kind: ('key', array[...] | '{}'::text[], 'reach', 'old words', 'new words')
    const rows = [
      ...block.matchAll(
        /\('([a-z_]+)', (array\[[\s\S]*?\]|'\{\}'::text\[\]), '([a-z]+)',\s*'(?:[^']|'')*',\s*'((?:[^']|'')*)'\)/g,
      ),
    ];
    expect([...rows.map(([, key]) => key), ...NEW_WITH_BUS_SIGN_IN].sort()).toEqual([...DEFAULT_KIND_KEYS].sort());
    // Rewordings since, oldest first, each from the words before it where the
    // school kept them.
    const rewordings = [SALARIES, ADMIN_ADMITS, ADMIN_OTHER_WORK, PRINCIPAL_TEACHES, BOARD_CIRCULARS, TRANSPORT, BUS_SIGN_IN, LIBRARY_PAGES]
      .flatMap((sql) => [
        ...sql.matchAll(
          /set description = '((?:[^']|'')*)'\s+where k\.built_in_key = '([a-z_]+)'\s+and k\.description = '((?:[^']|'')*)'/g,
        ),
      ])
      .map(([, to, key, from]) => ({ key: key!, from: from!.replace(/''/g, "'"), to: to!.replace(/''/g, "'") }));
    expect(rewordings.map((r) => r.key)).toEqual(["accounts", "admin", "admin", "principal", "principal", "transport", "support", "support", "library_lab"]);
    for (const [, key, codesSql, reach, description] of rows) {
      const kind = defaultKind(key)!;
      expect(codesIn(codesSql!), key).toEqual(withoutAdded(kind.codes, key));
      expect(reach, key).toBe(kind.reach);
      let words = description!.replace(/''/g, "'");
      for (const later of rewordings.filter((r) => r.key === key)) {
        expect(later.from, key).toBe(words);
        words = later.to;
      }
      expect(words, key).toBe(kind.description);
    }
    // Since then, every school's copy of the kinds that hold "Send notices to
    // parents" by default gained it.
    const added = NOTICES.match(/set codes = k\.codes \|\| array\['notices\.send'\]\s+where k\.built_in_key in \(([^)]*)\)/)?.[1] ?? "";
    expect([...added.matchAll(/'([a-z_]+)'/g)].map((m) => m[1])).toEqual(
      DEFAULT_KINDS.filter((k) => k.codes.includes("notices.send")).map((k) => k.key),
    );
    // And every school's copy of the kinds that hold "Write remarks about
    // children" by default gained that.
    const remarks = REMARKS_TICK.match(/set codes = k\.codes \|\| array\['remarks\.write'\]\s+where k\.built_in_key in \(([^)]*)\)/)?.[1] ?? "";
    expect([...remarks.matchAll(/'([a-z_]+)'/g)].map((m) => m[1])).toEqual(
      DEFAULT_KINDS.filter((k) => k.codes.includes("remarks.write")).map((k) => k.key),
    );
    // And every school's copy of the Accounts kind gained "Look after salaries".
    const pay = SALARIES.match(/set codes = k\.codes \|\| array\['pay\.manage'\]\s+where k\.built_in_key = '([a-z_]+)'/)?.[1];
    expect([pay]).toEqual(DEFAULT_KINDS.filter((k) => k.codes.includes("pay.manage")).map((k) => k.key));
    // And every school's copy of the Principal kind gained the teacher's two
    // ticks, so a principal who teaches keeps her groups' register and marks.
    const gained = [...PRINCIPAL_TEACHES.matchAll(/set codes = k\.codes \|\| array\['([a-z_.]+)'\]\s+where k\.built_in_key = '([a-z_]+)'/g)]
      .map(([, code, key]) => `${key}:${code}`);
    expect(gained).toEqual(ADDED_TO_PRINCIPAL.map((c) => `principal:${c}`));
    // And every school's copy of the Principal kind gained the board's
    // circulars, the only default kind that holds them.
    const circulars = [...BOARD_CIRCULARS.matchAll(/set codes = k\.codes \|\| array\['([a-z_.]+)'\]\s+where k\.built_in_key = '([a-z_]+)'/g)]
      .map(([, code, key]) => `${key}:${code}`);
    expect(circulars).toEqual(["principal:circulars.receive"]);
    expect(DEFAULT_KINDS.filter((k) => k.codes.includes("circulars.receive")).map((k) => k.key)).toEqual(["principal"]);
    // And every school's copy of the kinds that see health by default swapped
    // the medical room's tick for the see-only one (20261222040000).
    const swapped = HEALTH_SEE.match(/set codes = array_replace\(codes, 'health\.manage', 'health\.see'\)\s+where built_in_key in \(([^)]*)\)/)?.[1] ?? "";
    expect([...swapped.matchAll(/'([a-z_]+)'/g)].map((m) => m[1])).toEqual(
      DEFAULT_KINDS.filter((k) => k.codes.includes("health.see")).map((k) => k.key),
    );
    expect(SWAPPED_TO_SEE).toEqual(DEFAULT_KINDS.filter((k) => k.codes.includes("health.see")).map((k) => k.key));
  });

  it("names the five original kinds, each keeping its own role word", () => {
    expect([...ORIGINAL_KIND_KEYS].sort()).toEqual(["admin", "counselor", "office", "principal", "teacher"]);
    for (const key of ORIGINAL_KIND_KEYS) expect(defaultKind(key)!.role).toBe(key);
  });

  it("only the admin kind holds an admin-only code", () => {
    for (const kind of DEFAULT_KINDS) {
      const result = checkKindCodes(kind.codes, { isAdminKind: kind.key === "admin" });
      expect(result.ok, kind.key).toBe(true);
    }
  });
});

describe("checkKindCodes", () => {
  it("cleans a valid list into catalogue order, once each", () => {
    const result = checkKindCodes(["marks.see_published", "pupils.details", "marks.see_published"]);
    expect(result).toEqual({ ok: true, codes: ["pupils.details", "marks.see_published"] });
  });

  it("refuses an unknown or retired code, and an admin-only code outside the Admin kind", () => {
    expect(checkKindCodes(["pupils.details", "fees.everything"])).toEqual({
      ok: false,
      reason: "unknown_code",
      code: "fees.everything",
    });
    expect(checkKindCodes(["health.read"])).toEqual({ ok: false, reason: "unknown_code", code: "health.read" });
    expect(checkKindCodes(["staff.manage"])).toEqual({ ok: false, reason: "admin_only", code: "staff.manage" });
    expect(checkKindCodes(["staff.manage"], { isAdminKind: true })).toEqual({ ok: true, codes: ["staff.manage"] });
  });
});

describe("can", () => {
  it("answers from the codes the database said the person holds", () => {
    const teacher = { codes: ["attendance.mark", "marks.enter"] };
    expect(can(teacher, "attendance.mark")).toBe(true);
    expect(can(teacher, "health.manage")).toBe(false);
    // The admin holds set-up, staff and every other code but "enter marks", which the
    // database lists for the admin (admin_holds(), #1025, #1051; Harsh, 5 December 2026,
    // audit F-073: "Admin has no reason to change marks").
    // The admin sees every child's health and records none (audit F-003;
    // 20261222040000): "health.see", never the medical room's "health.manage".
    const admin = { codes: PERMISSION_CODES.filter((c) => c !== "marks.enter" && c !== "health.manage") };
    expect(can(admin, "staff.manage")).toBe(true);
    expect(can(admin, "health.see")).toBe(true);
    expect(can(admin, "health.manage")).toBe(false);
    expect(can(admin, "marks.see_published")).toBe(true);
    expect(can(admin, "marks.enter")).toBe(false);
    expect(can(admin, "pay.manage")).toBe(true);
    expect(can(admin, "nope" as never)).toBe(false);
    expect(can(teacher, "nope" as never)).toBe(false);
  });
});
