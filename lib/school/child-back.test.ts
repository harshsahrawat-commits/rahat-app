import { describe, expect, it } from "vitest";
import { childPageFrom, classesBackLabel, classesBackPath } from "./child-back";

describe("the way back from a child's page to Classes", () => {
  it("round-trips a Classes page", () => {
    const from = "/sunrise/classes/sections/abc-123/remarks";
    const url = childPageFrom("sunrise", "kid-1", from);
    expect(url).toBe("/sunrise/students/kid-1?from=%2Fsunrise%2Fclasses%2Fsections%2Fabc-123%2Fremarks");
    expect(classesBackPath("sunrise", new URL(url, "https://x.test").searchParams.get("from") ?? undefined)).toBe(from);
  });

  it("leads back to the Chess Club from Rohan's page, opened from the club's own", () => {
    const url = new URL(childPageFrom("sunrise", "rohan", "/sunrise/clubs/chess-1", "Chess Club"), "https://x.test");
    expect(classesBackPath("sunrise", url.searchParams.get("from") ?? undefined)).toBe("/sunrise/clubs/chess-1");
    expect(classesBackLabel(url.searchParams.get("back") ?? undefined)).toBe("Chess Club");
  });

  it("follows only this school's Classes, houses, clubs and teams", () => {
    for (const bad of [undefined, ["/sunrise/classes/a"], "/other/classes/a", "/other/clubs/a", "/sunrise/clubs", "/sunrise/students", "https://evil.test/sunrise/classes/a", "/sunrise/classes//evil.test", "/sunrise/classes/../admin", "/sunrise/classes/a?x=1", "/sunrise/classes/a\\b"]) {
      expect(classesBackPath("sunrise", bad)).toBeNull();
    }
  });

  it("carries the name of the page it came from, so the child's page says where back goes (#1424)", () => {
    const url = new URL(childPageFrom("sunrise", "kid-1", "/sunrise/classes/c-8", "Class 8"), "https://x.test");
    expect(url.searchParams.get("from")).toBe("/sunrise/classes/c-8");
    expect(classesBackLabel(url.searchParams.get("back") ?? undefined)).toBe("Class 8");
    expect(childPageFrom("sunrise", "kid-1", "/sunrise/classes/c-8")).not.toContain("back=");
  });

  it("reads no name that is empty, over forty letters or not text", () => {
    for (const bad of [undefined, ["Class 8"], "", "   ", "x".repeat(41)]) {
      expect(classesBackLabel(bad)).toBeNull();
    }
    expect(classesBackLabel("  Attendance rules ")).toBe("Attendance rules");
  });
});
