import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { clubsCopy } from "./copy";

/**
 * What the page says before a house, club or team closes and once it is open
 * again, and that ending someone's time in charge leaves an open form alone
 * (#1811's review).
 */

const copy = clubsCopy();
const SUNITA = { staffId: "s1", name: "Mrs Sharma" };
const NEHA = { staffId: "s2", name: "Neha Kapoor" };

describe("what closing a club asks first", () => {
  it("names Mrs Sharma once when she is in charge until 31 December and again from 5 January", () => {
    expect(copy.close.question("Chess Club", 0, [SUNITA, SUNITA])).toBe("Close Chess Club? Mrs Sharma is no longer in charge. You can open it again later; it then starts empty.");
    expect(copy.close.question("Chess Club", 2, [SUNITA, NEHA, SUNITA])).toBe(
      "Close Chess Club? Its 2 children leave it today, and Mrs Sharma and Neha Kapoor are no longer in charge. You can open it again later; it then starts empty.",
    );
  });

  it("names both when two people of the same name are in charge", () => {
    expect(copy.close.question("Chess Club", 0, [SUNITA, { staffId: "s3", name: "Mrs Sharma" }])).toBe(
      "Close Chess Club? Mrs Sharma and Mrs Sharma are no longer in charge. You can open it again later; it then starts empty.",
    );
  });
});

describe("what opening a closed one again says", () => {
  it("says it is empty, and tells the admin to do nothing this page can't", () => {
    expect(copy.closed.opened("Chess Club")).toBe("Chess Club is open again, with no children in it and nobody in charge.");
  });
});

/**
 * A SOURCE SCAN, as redraw.test.ts beside it is, because the unit tests draw
 * no page: journey 25 (journeys/clubs.journey.ts) does it in a browser.
 */
describe("ending someone's time in charge while the club is being edited", () => {
  const src = readFileSync(join(process.cwd(), "app/[school]/admin/clubs/ClubsManager.tsx"), "utf8");
  /** What the card does with one of its messages, up to the end of that function. */
  const does = (name: string) => src.slice(src.indexOf(`const ${name} = (`, src.indexOf("function GroupCard("))).split("\n  };")[0]!;

  it("says so without closing the form, so nothing typed in it is lost", () => {
    const onDone = /<InChargeRow [^>]*onDone=\{(\w+)\}/.exec(src)?.[1];
    expect(onDone).toBe("ended");
    expect(does(onDone!)).toContain("setAnnounce(message)");
    expect(does(onDone!)).not.toContain("setOpen");
    // The form's own save does close it.
    expect(does("said")).toContain("setOpen(null)");
  });
});
