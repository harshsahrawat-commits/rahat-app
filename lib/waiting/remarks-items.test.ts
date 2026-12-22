import { describe, expect, it } from "vitest";
import { remarkItems } from "./remarks-items";

const child = { id: "c1", fullName: "Aarav Sharma" };
const remark = (id: string) => ({ remarkId: id, writtenBy: "Priya Teacher", subject: null, body: "Settles quickly.", writtenAt: "2026-10-20T05:30:00Z" });

describe("a parent's note that remarks were shared", () => {
  it("is one item a meeting, naming the child, how many remarks and the day in India, opening the child's remarks", () => {
    const items = remarkItems(child, [{ sharedAt: "2026-11-20T20:00:00Z", remarks: [remark("r1"), remark("r2")] }], "2026-11-25");
    expect(items).toEqual([
      {
        key: "remarks:c1:2026-11-20T20:00:00Z",
        what: "Aarav Sharma's remarks from the parent-teacher meeting",
        detail: "2 remarks · Shared 21 Nov 2026",
        arrivedAt: "2026-11-20T20:00:00Z",
        href: "/parent/children/c1#remarks",
        action: "Read remarks",
      },
    ]);
  });

  it("says one remark in the singular", () => {
    const [item] = remarkItems(child, [{ sharedAt: "2026-11-21T05:00:00Z", remarks: [remark("r1")] }], "2026-11-25");
    expect(item!.detail).toBe("1 remark · Shared 21 Nov 2026");
  });

  it("keeps a meeting's remarks 30 days, counting today", () => {
    const meetings = [
      { sharedAt: "2026-10-27T05:00:00Z", remarks: [remark("r1")] },
      { sharedAt: "2026-10-26T05:00:00Z", remarks: [remark("r2")] },
    ];
    expect(remarkItems(child, meetings, "2026-11-25").map((i) => i.arrivedAt)).toEqual(["2026-10-27T05:00:00Z"]);
  });
});
