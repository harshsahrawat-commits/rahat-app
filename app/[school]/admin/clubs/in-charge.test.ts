import { describe, expect, it } from "vitest";
import { whoCanLead } from "./in-charge";

/** Who the "Add in-charge" form offers, and whom it holds, while the card's rows change beside it (#1811's review). */

const SUNITA = { id: "s1", name: "Sunita" };
const TARUN = { id: "s2", name: "Tarun" };
const runs = (staffId: string, to: string | null = null) => ({ staffId, to });

describe("whom the form puts in charge of the Chess Club", () => {
  it("offers nobody while Sunita, the only one who can sign in, is in charge, and holds her once her time has an end", () => {
    expect(whoCanLead([SUNITA], [runs("s1")], "")).toEqual({ offered: [], staffId: "" });
    // Her time ended with the form still open: it shows her name, so Save sends her.
    expect(whoCanLead([SUNITA], [runs("s1", "2026-12-23")], "")).toEqual({ offered: [SUNITA], staffId: "s1" });
  });

  it("holds the first one offered, then the one shown or picked, also when someone before them in the list is offered again", () => {
    expect(whoCanLead([SUNITA, TARUN], [], "").staffId).toBe("s1");
    expect(whoCanLead([SUNITA, TARUN], [runs("s1")], "").staffId).toBe("s2");
    expect(whoCanLead([SUNITA, TARUN], [runs("s1", "2026-12-23")], "s2").staffId).toBe("s2");
  });

  it("goes back to the first one offered when the one shown is put in charge meanwhile", () => {
    expect(whoCanLead([SUNITA, TARUN], [runs("s2")], "s2")).toEqual({ offered: [SUNITA], staffId: "s1" });
  });
});
