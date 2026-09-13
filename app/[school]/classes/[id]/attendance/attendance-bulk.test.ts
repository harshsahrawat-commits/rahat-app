import { describe, it, expect } from "vitest";
import { fillUnmarkedPresent, type Row } from "./attendance-bulk";

const row = (id: string, status: Row["status"]): Row => ({
  student: { id, roll_no: null, full_name: id, position: 1 },
  status,
});

describe("fillUnmarkedPresent", () => {
  it("marks only the unmarked (null) students present", () => {
    const out = fillUnmarkedPresent([row("s1", null), row("s2", null)]);
    expect(out.map((r) => r.status)).toEqual(["present", "present"]);
  });

  it("leaves a student already marked absent untouched", () => {
    // The core of the bug: bulk-present must NOT overwrite an absent student.
    const out = fillUnmarkedPresent([row("s1", "absent"), row("s2", null)]);
    expect(out.map((r) => r.status)).toEqual(["absent", "present"]);
  });

  it("leaves approved_leave and medical_leave untouched", () => {
    const out = fillUnmarkedPresent([
      row("s1", "approved_leave"),
      row("s2", "medical_leave"),
      row("s3", null),
    ]);
    expect(out.map((r) => r.status)).toEqual([
      "approved_leave",
      "medical_leave",
      "present",
    ]);
  });

  it("leaves an already-present student as present", () => {
    const out = fillUnmarkedPresent([row("s1", "present"), row("s2", null)]);
    expect(out.map((r) => r.status)).toEqual(["present", "present"]);
  });

  it("does not mutate the input array or its rows", () => {
    const input = [row("s1", "absent"), row("s2", null)];
    fillUnmarkedPresent(input);
    expect(input[0]!.status).toBe("absent");
    expect(input[1]!.status).toBe(null);
  });
});
