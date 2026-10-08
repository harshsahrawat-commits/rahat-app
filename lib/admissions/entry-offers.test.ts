import { describe, expect, it } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { deadlinePassed, offerDeadline, readOffer } from "./entry-offers";

/**
 * The day a family offered a seat has until (docs/admissions.md, step 21a;
 * the owner, 8 October 2026): the day before the next list; and which list
 * an application's place is read from (step 21b). The database works them
 * out the same way (entry_offer_state), proven in the tenant-isolation
 * suite.
 */
describe("offerDeadline", () => {
  const steps = [
    { step: "first_list", starts_on: "2027-01-23" },
    { step: "first_queries", starts_on: "2027-01-24" },
    { step: "second_list", starts_on: "2027-02-09" },
    { step: "later_list", starts_on: "2027-03-05" },
    { step: "closing", starts_on: "2027-03-19" },
  ];

  it("is the day before the next list after the first", () => {
    expect(offerDeadline(steps, "2027-01-23")).toBe("2027-02-08");
    expect(offerDeadline(steps.filter((s) => s.step !== "second_list"), "2027-01-23")).toBe("2027-03-04");
  });

  it("is the closing day when no list follows, and nothing without one", () => {
    expect(offerDeadline(steps.filter((s) => !s.step.endsWith("_list") || s.step === "first_list"), "2027-01-23")).toBe("2027-03-19");
    expect(offerDeadline([{ step: "first_list", starts_on: "2027-01-23" }], "2027-01-23")).toBeNull();
  });

  it("crosses a month end", () => {
    expect(offerDeadline([{ step: "second_list", starts_on: "2027-03-01" }], "2027-02-10")).toBe("2027-02-28");
  });
});

describe("deadlinePassed", () => {
  it("lets the seat lapse from the day after the family's last day", () => {
    expect(deadlinePassed("2027-02-08", "2027-02-08")).toBe(false);
    expect(deadlinePassed("2027-02-08", "2027-02-09")).toBe(true);
    expect(deadlinePassed(null, "2027-02-09")).toBe(false);
  });
});

describe("readOffer: the latest list that is up (step 21b)", () => {
  const app = { id: "app", status: "submitted", entry_scheme_id: "scheme", class_level_id: "nursery" };
  const steps = [
    { step: "first_list", starts_on: "2027-01-23" },
    { step: "second_list", starts_on: "2027-02-09" },
    { step: "later_list", starts_on: "2027-03-05" },
    { step: "closing", starts_on: "2027-03-19" },
  ];
  const read = (responses: MockResponses, today: string) =>
    readOffer(
      createMockSupabase({ responses: { "entry_scheme_steps.select": { data: steps }, "entry_offer_ends.select": { data: [] }, ...responses } }) as unknown as Parameters<typeof readOffer>[0],
      app,
      today,
    );

  it("before the second list's day, the first list's place, even with the second published early", async () => {
    const offer = await read(
      {
        "entry_lists.select": { data: [{ id: "L1", round: "first", status: "published" }, { id: "L2", round: "second", status: "published" }] },
        "entry_list_entries.select": { data: [{ list_id: "L1", outcome: "waiting", place: 2, seat_group: "general" }, { list_id: "L2", outcome: "offered", place: 1, seat_group: "general" }] },
      },
      "2027-02-08",
    );
    expect(offer).toMatchObject({ round: "first", up: true, outcome: "waiting", place: 2, open: false, nextOn: "2027-02-09" });
  });

  it("from its day, the second list's offer, open until the day before the later list", async () => {
    const offer = await read(
      {
        "entry_lists.select": { data: [{ id: "L1", round: "first", status: "published" }, { id: "L2", round: "second", status: "published" }] },
        "entry_list_entries.select": { data: [{ list_id: "L1", outcome: "waiting", place: 2, seat_group: "general" }, { list_id: "L2", outcome: "offered", place: 1, seat_group: "general" }] },
        // An ending on the first list does not end the second list's offer.
        "entry_offer_ends.select": { data: [{ list_id: "L1", reason: "original_mismatch", claim_kind: "distance", ended_at: "2027-01-30T05:00:00Z" }] },
      },
      "2027-02-09",
    );
    expect(offer).toMatchObject({ round: "second", up: true, outcome: "offered", deadline: "2027-03-04", ended: null, open: true, nextOn: "2027-03-05" });
  });

  it("on the later list, until closing, with no list after it", async () => {
    const offer = await read(
      {
        "entry_lists.select": { data: [{ id: "L1", round: "first", status: "published" }, { id: "L3", round: "later", status: "published" }] },
        "entry_list_entries.select": { data: [{ list_id: "L1", outcome: "waiting", place: 5, seat_group: "general" }, { list_id: "L3", outcome: "offered", place: 2, seat_group: "general" }] },
      },
      "2027-03-05",
    );
    expect(offer).toMatchObject({ round: "later", deadline: "2027-03-19", nextOn: null, open: true });
  });

  it("a draft first list says nothing yet", async () => {
    const offer = await read(
      {
        "entry_lists.select": { data: [{ id: "L1", round: "first", status: "draft" }] },
        "entry_list_entries.select": { data: [{ list_id: "L1", outcome: "offered", place: 1, seat_group: "general" }] },
      },
      "2027-01-23",
    );
    expect(offer).toMatchObject({ round: "first", up: false, outcome: null, open: false });
  });
});

