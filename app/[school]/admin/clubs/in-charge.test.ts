import { describe, expect, it } from "vitest";
import { whoCanLead } from "./in-charge";

/** Who the "Add in-charge" form offers, and whom it holds, while the card's rows change beside it (#1811's review). */

const SUNITA = { id: "s1", name: "Sunita" };
const TARUN = { id: "s2", name: "Tarun" };
const runs = (staffId: string, to: string | null = null) => ({ staffId, to });

describe("whom the form puts in charge of the Chess Club", () => {
  it("offers nobody while Sunita, the only one who can sign in, is in charge, and holds her once her time has an end", () => {
    expect(whoCanLead([SUNITA], [runs("s1")], null)).toEqual({ offered: [], staffId: "" });
    // Her time ended with the form still open: it shows her name, so Save sends her.
    expect(whoCanLead([SUNITA], [runs("s1", "2026-12-23")], null)).toEqual({ offered: [SUNITA], staffId: "s1" });
  });

  it("holds the first one offered until the admin picks, then the one picked", () => {
    expect(whoCanLead([SUNITA, TARUN], [], null).staffId).toBe("s1");
    expect(whoCanLead([SUNITA, TARUN], [], "s2").staffId).toBe("s2");
  });

  it("goes back to the first one offered when the one picked is in charge meanwhile, as the box shows", () => {
    expect(whoCanLead([SUNITA, TARUN], [runs("s2")], "s2")).toEqual({ offered: [SUNITA], staffId: "s1" });
  });
});
