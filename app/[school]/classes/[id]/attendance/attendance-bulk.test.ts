import { describe, it, expect } from "vitest";
import {
  bulkButton,
  bulkResultMessage,
  fillUnmarkedPresent,
  type Row,
} from "./attendance-bulk";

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

describe("bulkButton", () => {
  it("promises all only when nobody is marked yet", () => {
    expect(bulkButton([row("s1", null), row("s2", null)])).toEqual({
      label: "Mark all present",
      disabled: false,
    });
  });

  it("says the rest once any student carries a mark", () => {
    // The walkthrough case: one absent, the button must not say "all".
    expect(bulkButton([row("s1", "absent"), row("s2", null)])).toEqual({
      label: "Mark the rest present",
      disabled: false,
    });
  });

  it("is disabled when nothing is left to fill", () => {
    expect(
      bulkButton([row("s1", "absent"), row("s2", "present"), row("s3", "medical_leave")]),
    ).toEqual({ label: "Everyone is marked", disabled: true });
  });

  it("stays live on an empty roster so the server's error is shown", () => {
    expect(bulkButton([])).toEqual({ label: "Mark all present", disabled: false });
  });
});

describe("bulkResultMessage", () => {
  it("reports a full fill", () => {
    expect(bulkResultMessage(3, 3)).toBe("Marked 3 students present.");
  });

  it("says how many were left alone", () => {
    expect(bulkResultMessage(2, 3)).toBe(
      "Marked 2 students present. 1 student was already marked and was not changed.",
    );
    expect(bulkResultMessage(1, 3)).toBe(
      "Marked 1 student present. 2 students were already marked and were not changed.",
    );
  });

  it("says so when nothing changed", () => {
    expect(bulkResultMessage(0, 3)).toBe("Everyone was already marked. Nothing changed.");
  });

  it("never reports a negative number left alone", () => {
    // The server can write more rows than this tab knew about if the roster grew.
    expect(bulkResultMessage(4, 3)).toBe("Marked 4 students present.");
  });
});
