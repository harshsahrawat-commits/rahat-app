// Keeps the departments the screens know equal to the ones the database
// seeds into every school.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { OFFICE_KEY, PRESET_DEPARTMENTS, PRESET_DEPARTMENT_JOBS } from "./departments";

const MIGRATION = readFileSync(
  path.join(__dirname, "../../supabase/migrations/20261120220000_departments.sql"),
  "utf8",
);
const SEED = MIGRATION.match(/function public\.seed_default_departments[\s\S]*?\n\$\$;/)?.[0] ?? "";

describe("the preset departments", () => {
  it("match the departments the migration seeds into every school, row for row", () => {
    const rows = [...SEED.matchAll(/\('([a-z_]+)', '((?:[^']|'')+)', '((?:[^']|'')+)', (\d+)\)/g)];
    expect(rows.length).toBe(PRESET_DEPARTMENTS.length);
    rows.forEach(([, key, name, purpose, sortOrder], i) => {
      expect({
        key,
        name: name!.replace(/''/g, "'"),
        purpose: purpose!.replace(/''/g, "'"),
        sortOrder: Number(sortOrder),
      }).toEqual(PRESET_DEPARTMENTS[i]);
    });
  });

  it("have unique keys and names, in the order they are listed, with the Office first", () => {
    expect(new Set(PRESET_DEPARTMENTS.map((d) => d.key)).size).toBe(PRESET_DEPARTMENTS.length);
    expect(new Set(PRESET_DEPARTMENTS.map((d) => d.name.toLowerCase())).size).toBe(PRESET_DEPARTMENTS.length);
    const orders = PRESET_DEPARTMENTS.map((d) => d.sortOrder);
    expect(orders).toEqual([...orders].sort((a, b) => a - b));
    expect(PRESET_DEPARTMENTS[0]!.key).toBe(OFFICE_KEY);
    // The rule that keeps the Office on names it by this key.
    expect(MIGRATION).toContain(`built_in_key = '${OFFICE_KEY}'`);
  });

  it("ship the named jobs the migration seeds, each inside a preset department", () => {
    const jobs = [...SEED.matchAll(/select s, d\.id, '([a-z_]+)', '((?:[^']|'')+)'[\s\S]*?d\.built_in_key = '([a-z_]+)'/g)].map(
      ([, key, name, department]) => ({ department, key, name }),
    );
    expect(jobs).toEqual(PRESET_DEPARTMENT_JOBS);
    for (const job of PRESET_DEPARTMENT_JOBS) {
      expect(PRESET_DEPARTMENTS.map((d) => d.key), job.key).toContain(job.department);
    }
  });
});
