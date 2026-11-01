// Memory's gate fixture (./fixture.ts): it plans the sizes the memory plan
// names, the same plan every time, writes only about children each writer
// reaches, gives every question exactly the entries that answer it, and
// never corrects, closes or deletes an entry a question needs.

import { describe, expect, it } from "vitest";
import { FACT_BODIES, GATE_SIZE, keyFrom, planGate, seeded, versionsLeft, type GatePerson } from "./fixture";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

// Twenty members of staff and twenty parents, as the memory plan has them.
// Staff reach overlapping groups of children; each parent has one or two.
const PEOPLE: GatePerson[] = [
  ...Array.from({ length: 20 }, (_, i) => ({
    email: `staff-${i}@nextgen.test`,
    side: "staff" as const,
    children: Array.from({ length: 30 }, (_, j) => id(1000 + ((i * 20 + j) % 400))).sort(),
    sections: i % 2 ? [id(9000 + i)] : [],
  })),
  ...Array.from({ length: 20 }, (_, i) => ({
    email: `parent-${i}@nextgen.test`,
    side: "parent" as const,
    children: i % 3 ? [id(1000 + i)] : [id(1000 + i), id(1200 + i)],
    sections: [],
  })),
];

const OPTIONS = { from: "2026-04-01", to: "2026-10-31" };

describe("the memory gate's fixture", () => {
  const plan = planGate(PEOPLE, OPTIONS);
  const byRef = new Map(plan.writes.map((w) => [w.ref, w]));
  const person = new Map(PEOPLE.map((p) => [p.email, p]));

  it("plans the sizes the memory plan names", () => {
    expect(plan.writes.filter((w) => w.table === "personal_memory")).toHaveLength(GATE_SIZE.diary);
    expect(plan.writes.filter((w) => w.table === "record_notes")).toHaveLength(GATE_SIZE.shared);
    expect(plan.corrections).toHaveLength(GATE_SIZE.corrections);
    expect(plan.closures).toHaveLength(GATE_SIZE.closures);
    expect(plan.deletions).toHaveLength(GATE_SIZE.deletions);
    expect(plan.questions).toHaveLength(30);
    expect(plan.goneQuestions).toHaveLength(5);
    expect(versionsLeft(plan)).toBe(GATE_SIZE.diary + GATE_SIZE.shared + GATE_SIZE.corrections - GATE_SIZE.deletions);
  });

  it("is the same plan every time, with a key per write that differs by seed", () => {
    const again = planGate(PEOPLE, OPTIONS);
    expect(again).toEqual(plan);
    const keys = new Set([...plan.writes.map((w) => w.key), ...plan.corrections.map((c) => c.key)]);
    expect(keys.size).toBe(plan.writes.length + plan.corrections.length);
    for (const k of keys) expect(k).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(planGate(PEOPLE, { ...OPTIONS, seed: "another" }).writes[0]!.key).not.toBe(plan.writes[0]!.key);
    expect(keyFrom("a", "b")).toBe(keyFrom("a", "b"));
    expect(keyFrom("a", "b")).not.toBe(keyFrom("ab"));
    const a = seeded("x");
    const b = seeded("x");
    expect([a(), a()]).toEqual([b(), b()]);
  });

  it("writes only what the database would take from that person", () => {
    for (const w of plan.writes) {
      const p = person.get(w.who)!;
      expect(w.side).toBe(p.side);
      if (w.studentId) expect(p.children).toContain(w.studentId);
      if (w.sectionId) expect(p.sections).toContain(w.sectionId);
      expect(w.studentId !== null && w.sectionId !== null).toBe(false);
      expect(w.body.length).toBeGreaterThan(0);
      expect(w.body.length).toBeLessThanOrEqual(2000);
      expect(w.body).toBe(w.body.trim());
      expect(w.kind === "commitment").toBe(w.dueOn !== null);
      if (w.side === "parent") expect(w.kind).not.toBe("commitment");
      if (w.table === "record_notes") {
        expect(w.side).toBe("staff");
        expect(w.studentId).not.toBeNull();
      }
      expect(w.aboutOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      if (w.role === "haystack") {
        expect(w.aboutOn >= OPTIONS.from && w.aboutOn <= OPTIONS.to).toBe(true);
        expect(FACT_BODIES).not.toContain(w.body);
      }
    }
    for (const c of plan.closures) expect(c.until >= byRef.get(c.target)!.aboutOn).toBe(true);
  });

  it("gives each question its own answer, and leaves those entries alone", () => {
    const touched = new Set([...plan.corrections, ...plan.closures, ...plan.deletions].map((x) => x.target));
    const targets = [...plan.corrections, ...plan.closures, ...plan.deletions].map((x) => x.target);
    expect(new Set(targets).size).toBe(targets.length);
    for (const q of plan.questions) {
      for (const ref of q.expect) {
        const w = byRef.get(ref)!;
        expect(w.role).toBe("fact");
        expect(w.table).toBe(q.table);
        expect(touched.has(ref)).toBe(false);
        if (q.studentId) expect(w.studentId).toBe(q.studentId);
        // The asker may read the entry: their own diary, or a note on record about a child they reach.
        if (q.table === "personal_memory") expect(w.who).toBe(q.who);
        else expect(person.get(q.who)!.children).toContain(w.studentId);
      }
    }
    const link = plan.questions.filter((q) => q.link);
    expect(link).toHaveLength(1);
    const [dec, jan] = link[0]!.expect.map((r) => byRef.get(r)!);
    expect(dec!.aboutOn.startsWith("2025-12")).toBe(true);
    expect(jan!.aboutOn.startsWith("2026-01")).toBe(true);
    expect(dec!.studentId).toBe(jan!.studentId);
    expect(plan.questions.filter((q) => q.studentId === null).length).toBeGreaterThanOrEqual(8);
    expect(plan.questions.some((q) => q.table === "record_notes" && q.who !== byRef.get(q.expect[0]!)!.who)).toBe(true);
    expect(plan.questions.some((q) => q.table === "personal_memory" && person.get(q.who)!.side === "parent")).toBe(true);
  });

  it("deletes the five entries it looks for afterwards, and only diary entries", () => {
    const deleted = new Set(plan.deletions.map((d) => d.target));
    for (const g of plan.goneQuestions) expect(deleted.has(g.ref)).toBe(true);
    for (const d of plan.deletions) expect(byRef.get(d.target)!.table).toBe("personal_memory");
  });

  it("refuses people who cannot carry the plan", () => {
    expect(() => planGate(PEOPLE.filter((p) => p.side === "parent"), OPTIONS)).toThrow(/two members of staff/);
    expect(() => planGate(PEOPLE.filter((p) => p.side === "staff"), OPTIONS)).toThrow(/one parent/);
  });
});
