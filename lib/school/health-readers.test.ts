// Who sees a child's full health notes on his page, from the codes the
// database gives for him (draft card D-0029, 16 December 2026; migration
// 20261222040000). The comparison with the database itself is in
// supabase/rls.integration.test.ts.
import { describe, expect, it } from "vitest";
import { seesFullHealth } from "./health-readers";

describe("Who sees a child's full health notes on his page", () => {
  it("Mrs Rao, who teaches Aarav Hindi, sees them with the see-only tick", () => {
    expect(seesFullHealth(false, ["pupils.details", "health.see"])).toBe(true);
  });
  it("the nurse sees them with the medical room's tick", () => {
    expect(seesFullHealth(false, ["health.manage"])).toBe(true);
  });
  it("the admin sees them for every child", () => {
    expect(seesFullHealth(true, [])).toBe(true);
  });
  it("the office clerk, with neither tick for Aarav, sees only the emergency box", () => {
    expect(seesFullHealth(false, ["pupils.details", "pupils.family", "pupils.admit"])).toBe(false);
  });
});
