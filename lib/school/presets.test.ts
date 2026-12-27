// Keeps the presets the screens show equal to the ones the database seeds
// into every school, and checks the "suggest, never limit" rule for Classes.
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_KIND_KEYS, defaultKind } from "@/lib/permissions/catalogue";
import { PRESET_POST_TITLES, PRESET_RESPONSIBILITIES, isUsualLevel, presetResponsibility, offeredWithKind } from "./presets";

const MIGRATIONS_DIR = path.join(__dirname, "../../supabase/migrations");
/** The newest migration that writes this function: what a new school starts with today. */
const latest = (fn: string) =>
  readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => readFileSync(path.join(MIGRATIONS_DIR, f), "utf8"))
    .filter((sql) => sql.includes(`function public.${fn}(s uuid)`))
    .at(-1) ?? "";

describe("the preset post titles", () => {
  it("match the titles the latest migration seeds into every school, row for row", () => {
    const body = latest("seed_default_staff_designations").match(/function public\.seed_default_staff_designations[\s\S]*?\) as d\(/)?.[0] ?? "";
    const rows = [
      ...body.matchAll(/\('([a-z_]+)', '([a-z_]+)', '((?:[^']|'')+)', (\d+), (null(?:::smallint)?|-?\d+), (null(?:::smallint)?|-?\d+)\)/g),
    ];
    expect(rows.length).toBe(PRESET_POST_TITLES.length);
    rows.forEach(([, kind, key, name, , lo, hi], i) => {
      const preset = PRESET_POST_TITLES[i]!;
      expect({ kind, key, name: name!.replace(/''/g, "'") }).toEqual({ kind: preset.kind, key: preset.key, name: preset.name });
      const levels = lo!.startsWith("null") ? null : { from: Number(lo), to: Number(hi) };
      expect(levels, key).toEqual(preset.usualLevels);
    });
  });

  it("belong to Rahat's twelve default kinds, with unique keys and names that fit the column", () => {
    for (const t of PRESET_POST_TITLES) {
      expect(DEFAULT_KIND_KEYS, t.key).toContain(t.kind);
      expect(t.name.length, t.key).toBeLessThanOrEqual(40);
    }
    expect(new Set(PRESET_POST_TITLES.map((t) => t.key)).size).toBe(PRESET_POST_TITLES.length);
    expect(new Set(PRESET_POST_TITLES.map((t) => t.name.toLowerCase())).size).toBe(PRESET_POST_TITLES.length);
    expect(PRESET_POST_TITLES.filter((t) => t.kind === "teacher").map((t) => t.name)).toEqual(["PGT", "TGT", "PRT", "NTT", "PET"]);
  });

  it("put a driver on the Driver user type, conductors, bus attendants and marshals on Marshal, and only the Transport in-charge on Transport (Harsh, 22 December 2026)", () => {
    const titles = (kind: string) => PRESET_POST_TITLES.filter((t) => t.kind === kind).map((t) => t.name);
    expect(titles("transport")).toEqual(["Transport In-charge"]);
    expect(titles("driver")).toEqual(["Driver"]);
    expect(titles("marshal")).toEqual(["Conductor", "Bus Attendant", "Marshal"]);
    for (const kind of ["driver", "marshal", "support"]) expect(defaultKind(kind)!.noSignIn, kind).toBe(true);
  });

  it("suggest a title's usual Classes and never hold back any other", () => {
    const prt = PRESET_POST_TITLES.find((t) => t.key === "prt")!;
    const pet = PRESET_POST_TITLES.find((t) => t.key === "pet")!;
    const ntt = PRESET_POST_TITLES.find((t) => t.key === "ntt")!;
    expect(isUsualLevel(prt, 3)).toBe(true);
    expect(isUsualLevel(prt, 8)).toBe(false);
    expect(isUsualLevel(ntt, -1)).toBe(true);
    expect(isUsualLevel(ntt, 1)).toBe(false);
    expect(isUsualLevel(pet, 12)).toBe(true);
    expect(isUsualLevel(prt, null)).toBe(true);
    expect(isUsualLevel(null, 7)).toBe(true);
  });
});

describe("the preset responsibilities", () => {
  it("match the responsibilities the latest migration seeds into every school", () => {
    const body = latest("seed_default_responsibilities").match(/function public\.seed_default_responsibilities[\s\S]*?\) as r\(/)?.[0] ?? "";
    const rows = [...body.matchAll(/\('([a-z_]+)', '((?:[^']|'')+)', (\d+), '([a-z_]+)', '([a-z]+)'\)/g)];
    expect(rows.map(([, code, label, , kind, scope]) => ({ kind, code, label, scope }))).toEqual(
      PRESET_RESPONSIBILITIES.map((r) => ({ kind: r.kind, code: r.code, label: r.label, scope: r.scope })),
    );
  });

  it("never take Rahat's own code, and say what each applies to", () => {
    expect(PRESET_RESPONSIBILITIES.map((r) => r.code)).not.toContain("class_teacher");
    expect(presetResponsibility("in_charge")?.scope).toBe("classes");
    expect(presetResponsibility("arrangement_in_charge")?.scope).toBe("classes");
    expect(presetResponsibility("leave_approver")?.scope).toBe("classes");
    expect(presetResponsibility("head_of_department")?.scope).toBe("subject");
    expect(presetResponsibility("hod")).toBeNull();
  });
});

// Harsh named the job of arranging substitutions "Substitution in Charge"
// (audit F-260, 5 December 2026); its code arrangement_in_charge stays.
describe("the job that arranges substitutions", () => {
  const ROOT = path.join(__dirname, "../..");
  /** Every source file of the screens and the Rahat bar, tests left out. */
  function sources(dir: string): string[] {
    return readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
      const rel = path.join(dir, e.name);
      if (e.isDirectory()) return sources(rel);
      return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [rel] : [];
    });
  }

  it("is called Substitution in Charge, for some Classes or the whole school", () => {
    expect(presetResponsibility("arrangement_in_charge")).toMatchObject({ label: "Substitution in Charge", scope: "classes" });
  });

  it("is never called Arrangement in-charge on any screen or in the Rahat bar", () => {
    const old = ["app", "lib", "components"]
      .flatMap(sources)
      .filter((f) => /arrangement in-charge/i.test(readFileSync(path.join(ROOT, f), "utf8")));
    expect(old).toEqual([]);
  });
});

describe("Section allotment is offered for every kind of employee in Add person (the owner, 22 December 2026)", () => {
  const allotment = { code: "section_allotment", kind: "teacher" };
  it("with a teacher, an accountant, an office employee, a principal and a kind the school added", () => {
    for (const builtInKey of ["teacher", "accounts", "office", "principal", "counselor", "medical", "library_lab", null]) {
      expect(offeredWithKind(allotment, { builtInKey, noSignIn: false }), String(builtInKey)).toBe(true);
    }
  });
  it("not with the admin, who places every child already, nor a driver, whose kind never signs in", () => {
    expect(offeredWithKind(allotment, { builtInKey: "admin", noSignIn: false })).toBe(false);
    expect(offeredWithKind(allotment, { builtInKey: "transport", noSignIn: true })).toBe(false);
  });
  it("every other responsibility stays with its own kind: Head of department with a teacher, not an accountant, and the school's own with none", () => {
    const head = { code: "head_of_department", kind: "teacher" };
    expect(offeredWithKind(head, { builtInKey: "teacher", noSignIn: false })).toBe(true);
    expect(offeredWithKind(head, { builtInKey: "accounts", noSignIn: false })).toBe(false);
    expect(offeredWithKind({ code: "assembly", kind: null }, { builtInKey: null, noSignIn: false })).toBe(false);
  });
});
