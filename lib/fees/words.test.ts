// The words Accounts reads on a child's fees page (lib/fees/words.ts): here,
// how long the family keeps the yearly fee certificate for income tax on
// their own Fees page, which follows each school's own days after a child
// leaves (#1187, migration 20261223140000), worded as the leaving section on
// the child's page words them (LEAVING_COPY.intro).

import { describe, expect, it } from "vitest";
import { FEES_TAX_WORDS } from "./words";

describe("the tax certificate's line on a child's fees page", () => {
  it("tells Mr Arun (Accounts) the school's own days that Kabir's family keeps it after Kabir leaves, 90 when the school chose none", () => {
    expect(FEES_TAX_WORDS.intro(90)).toBe(
      "For the family's income-tax return: the tuition fees received from April to March, with each receipt and who paid it. The family gets it on their own Fees page too, until 90 days after the child leaves.",
    );
    expect(FEES_TAX_WORDS.intro(30)).toContain("The family gets it on their own Fees page too, until 30 days after the child leaves.");
    expect(FEES_TAX_WORDS.intro(30)).not.toContain("90");
  });

  it("says 1 day for a school that chose 1, and the last day itself for a school that chose 0", () => {
    expect(FEES_TAX_WORDS.intro(1)).toContain("until 1 day after the child leaves.");
    expect(FEES_TAX_WORDS.intro(0)).toContain("The family gets it on their own Fees page too, up to the child's last day only.");
    expect(FEES_TAX_WORDS.intro(0)).not.toContain("days after");
  });
});
