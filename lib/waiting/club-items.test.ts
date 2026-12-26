import { describe, expect, it } from "vitest";
import { clubChoiceWaiting, clubPlaceItems, type ClubPlaceRow } from "./club-items";
import { toFamilyClubRound } from "@/lib/parent/club-choices";
import { inBell, whenWords } from "./items";

/**
 * What a family hears of the yearly choice of clubs: the school asks ("just a
 * notification sent to each parent", the owner, 22 December 2026), and later
 * the club the child got. What the two functions answer is proven in the RLS
 * suite; here: the words, how long each stays and when the bell counts it.
 */

const AARAV = { id: "aarav", fullName: "Aarav Test" };
type Row = Parameters<typeof toFamilyClubRound>[0][number];
const club = (name: string, more: Partial<Row> = {}): Row => ({
  round_id: "round", last_day: "2027-01-31", group_id: name, name, note: null, about: "a", learns: "b", places: null, in_charge: [], is_new: false,
  choice: null, answered: false, chosen_at: null, chosen_by_name: null, chosen_by_relation: null, places_by: "draw", take_turns: false, ...more,
});
const place = (more: Partial<ClubPlaceRow> = {}): ClubPlaceRow => ({ round_id: "round", placed_at: "2026-12-22T09:00:00Z", group_id: "music", name: "Music", note: "Fridays, last period", choice: 2, ...more });

describe("the school asks a family to choose clubs", () => {
  it("waits from the day the school asks, due on the last day, and the bell counts it at once", () => {
    const [item, ...more] = clubChoiceWaiting(AARAV, toFamilyClubRound([club("Chess Club"), club("Music"), club("Robotics")]), "2026-12-22");
    expect(more).toEqual([]);
    expect(item).toMatchObject({ key: "club-choice:round:aarav", what: "Choose Aarav's clubs", detail: "A first, a second and a third choice", dueOn: "2027-01-31", urgent: false, href: "/parent/children/aarav/clubs", action: "Choose clubs" });
    expect(whenWords(item!, "2026-12-22")).toBe("Due 31 Jan 2027");
    expect(inBell(item!, "2026-12-22")).toBe(true);
  });

  it("names the clubs that are new this time", () => {
    const [item] = clubChoiceWaiting(AARAV, toFamilyClubRound([club("Chess Club"), club("Music"), club("Pottery", { is_new: true }), club("Robotics", { is_new: true })]), "2026-12-22");
    expect(item!.detail).toBe("A first, a second and a third choice · New: Pottery and Robotics");
  });

  it("one new club in the middle of the year asks for one answer, not for three", () => {
    const [item] = clubChoiceWaiting(AARAV, toFamilyClubRound([club("Robotics", { is_new: true })]), "2026-12-22");
    expect(item!.detail).toBe("New: Robotics");
    const [two] = clubChoiceWaiting(AARAV, toFamilyClubRound([club("Music"), club("Robotics")]), "2026-12-22");
    expect(two!.detail).toBe("A first and a second choice");
  });

  it("goes once the family has answered, no club this time included, and comes back when a chosen club is no longer on offer", () => {
    const said = { answered: true, chosen_at: "2026-12-22T06:00:00Z", chosen_by_name: "Pooja Test" };
    expect(clubChoiceWaiting(AARAV, toFamilyClubRound([club("Music", { ...said, choice: 1 })]), "2026-12-22")).toEqual([]);
    expect(clubChoiceWaiting(AARAV, toFamilyClubRound([club("Music", said)]), "2026-12-22")).toEqual([]);
    const [again] = clubChoiceWaiting(AARAV, toFamilyClubRound([club("Music", { ...said, answered: false }), club("Robotics", { ...said, answered: false, choice: 2 })]), "2026-12-22");
    // Closed, or not for the child's Class any more: the family is told the same, so the words hold for both.
    expect(again!.detail).toBe("A club you chose is no longer on offer. Choose again.");
    expect(clubChoiceWaiting(AARAV, null, "2026-12-22")).toEqual([]);
  });
});

describe("the club a child got", () => {
  it("says the club, that it was the second choice, and when it meets", () => {
    expect(clubPlaceItems(AARAV, [place()], "2026-12-22")).toEqual([
      { key: "club-place:round:aarav", what: "Aarav Test is in Music", detail: "Your second choice · Fridays, last period", arrivedAt: "2026-12-22T09:00:00Z", href: "/parent/children/aarav#groups", action: "Open clubs" },
    ]);
    expect(clubPlaceItems(AARAV, [place({ choice: 1, note: null })], "2026-12-22")[0]!.detail).toBe("Your first choice");
    expect(clubPlaceItems(AARAV, [place({ choice: 3 })], "2026-12-22")[0]!.detail).toBe("Your third choice · Fridays, last period");
  });

  it("a club the family did not name is said to be the school's choice", () => {
    expect(clubPlaceItems(AARAV, [place({ choice: null, note: null })], "2026-12-22")[0]!.detail).toBe("The school chose it");
  });

  it("no place in any club the family chose is said plainly, and leads to the child's page without promising clubs there", () => {
    expect(clubPlaceItems(AARAV, [place({ group_id: null, name: null, note: null, choice: null })], "2026-12-22")[0]).toMatchObject({
      what: "There was no place for Aarav Test in the clubs you chose",
      detail: null,
      href: "/parent/children/aarav",
      action: "Aarav's page",
    });
  });

  it("stays 30 days", () => {
    expect(clubPlaceItems(AARAV, [place()], "2027-01-20")).toHaveLength(1);
    expect(clubPlaceItems(AARAV, [place()], "2027-01-21")).toEqual([]);
  });
});
