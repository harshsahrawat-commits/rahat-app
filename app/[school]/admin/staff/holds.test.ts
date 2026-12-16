import { describe, expect, it } from "vitest";
import { stillHolds } from "./holds";

/**
 * A person's page in School set-up keeps a row under "current" only while it
 * still holds (#400): Mrs Rao's last day of teaching 8-A, 31 October, keeps
 * her row current until then, and a group the admin closed is over at once.
 */
describe("Which rows on a person's page are still current", () => {
  const today = "2026-10-27";

  it("keeps a row with no last day current", () => {
    expect(stillHolds({ to: null }, today)).toBe(true);
  });

  it("keeps a row current on its last day and before it", () => {
    expect(stillHolds({ to: "2026-10-27" }, today)).toBe(true);
    expect(stillHolds({ to: "2026-10-31" }, today)).toBe(true);
  });

  it("moves a row to Earlier the day after its last day", () => {
    expect(stillHolds({ to: "2026-10-26" }, today)).toBe(false);
  });

  it("moves teaching to Earlier once its group is closed, even with a later last day", () => {
    expect(stillHolds({ to: "2026-10-31", closedOn: "2026-10-27" }, today)).toBe(false);
    expect(stillHolds({ to: null, closedOn: "2026-10-27" }, today)).toBe(false);
  });
});
