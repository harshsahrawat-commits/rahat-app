import { describe, expect, it } from "vitest";
import { BUCKETS as WIPED } from "../../scripts/wipe-school-data-lib.mjs";
import { BUCKETS, NOT_COPIED } from "./buckets";

describe("The buckets the second copy keeps", () => {
  it("are every bucket the test-data wipe empties but the feedback pictures, which are erased after their last day and so never copied", () => {
    expect([...NOT_COPIED]).toEqual(["feedback-pictures"]);
    expect([...BUCKETS, ...NOT_COPIED].sort()).toEqual([...WIPED].sort());
  });
});
