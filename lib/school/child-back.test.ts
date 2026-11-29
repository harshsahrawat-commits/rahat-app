import { describe, expect, it } from "vitest";
import { childPageFrom, classesBackPath } from "./child-back";

describe("the way back from a child's page to Classes", () => {
  it("round-trips a Classes page", () => {
    const from = "/sunrise/classes/sections/abc-123/remarks";
    const url = childPageFrom("sunrise", "kid-1", from);
    expect(url).toBe("/sunrise/students/kid-1?from=%2Fsunrise%2Fclasses%2Fsections%2Fabc-123%2Fremarks");
    expect(classesBackPath("sunrise", new URL(url, "https://x.test").searchParams.get("from") ?? undefined)).toBe(from);
  });

  it("follows only this school's Classes pages", () => {
    for (const bad of [undefined, ["/sunrise/classes/a"], "/other/classes/a", "/sunrise/students", "https://evil.test/sunrise/classes/a", "/sunrise/classes//evil.test", "/sunrise/classes/../admin", "/sunrise/classes/a?x=1", "/sunrise/classes/a\\b"]) {
      expect(classesBackPath("sunrise", bad)).toBeNull();
    }
  });
});
