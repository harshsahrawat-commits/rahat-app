import { describe, expect, it } from "vitest";
import { backTo } from "./back";

const ID = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";

describe("backTo", () => {
  it("follows a group's list, the Class teacher's list, the child's page and Your Class in the same school", () => {
    expect(backTo("sunrise", `/sunrise/remarks/groups/${ID}`)).toEqual({ href: `/sunrise/remarks/groups/${ID}`, kind: "list" });
    expect(backTo("sunrise", `/sunrise/remarks/sections/${ID}`)).toEqual({ href: `/sunrise/remarks/sections/${ID}`, kind: "list" });
    expect(backTo("sunrise", `/sunrise/students/${ID}`)).toEqual({ href: `/sunrise/students/${ID}`, kind: "child" });
    expect(backTo("sunrise", "/sunrise/your-class")).toEqual({ href: "/sunrise/your-class", kind: "yourClass" });
    expect(backTo("sunrise", `/sunrise/your-class?section=${ID}`)).toEqual({ href: `/sunrise/your-class?section=${ID}`, kind: "yourClass" });
  });

  it("leads to Remarks for anything else: nothing, another school, another site or another page", () => {
    const remarks = { href: "/sunrise/remarks", kind: "remarks" };
    for (const raw of [
      undefined,
      ["a", "b"],
      `/other/remarks/groups/${ID}`,
      "https://example.com/",
      `//example.com/sunrise/students/${ID}`,
      "/sunrise/admin",
      `/sunrise/students/${ID}/../../admin`,
      `/sunrise/remarks/groups/${ID}?x=1`,
      "/sunriseX/your-class",
    ]) {
      expect(backTo("sunrise", raw)).toEqual(remarks);
    }
  });
});
