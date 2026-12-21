import { describe, expect, it } from "vitest";
import { BUCKETS as WIPED } from "../../scripts/wipe-school-data-lib.mjs";
import { BUCKETS } from "./buckets";

describe("The buckets the second copy keeps", () => {
  it("are the same five buckets the test-data wipe empties", () => {
    expect([...BUCKETS].sort()).toEqual([...WIPED].sort());
  });
});
