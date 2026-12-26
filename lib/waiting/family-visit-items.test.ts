import { describe, expect, it } from "vitest";
import { toFamilyVisits, type FamilyVisit } from "@/lib/parent/medical-visits";
import { familyVisitItems } from "./family-visit-items";

/**
 * What Aarav's mother reads of his visits to the medical room (the Medical
 * room's plan, checks 3, 4, 5 and 8). Which visits she is given is proven on a
 * real database in the tenant-isolation suite (20261223200000).
 */

const TODAY = "2026-12-22";
const aarav = { id: "a1", fullName: "Aarav Test" };
const headache: FamilyVisit = {
  id: "v1", cameAt: "2026-12-22T05:10:00Z", reason: "headache", details: null, given: "Water and rest", outcome: "back_to_class",
  leftAt: "2026-12-22T05:25:00Z", writtenBy: "Ms Joseph", reasonKeptBack: false, inErrorAt: null,
};
const lines = (...visits: FamilyVisit[]) => familyVisitItems(aarav, visits, TODAY);

describe("Aarav's mother reads his visits to the medical room under For your information", () => {
  it("his headache at 10:40, water and rest, back to class at 10:55, opening his page at the visit", () => {
    expect(lines(headache)).toEqual([
      {
        key: "family-medical-visit:v1:back_to_class",
        what: "Aarav Test went to the medical room",
        detail: "Headache · Given: Water and rest · Came 10:40 am · Back to class, 10:55 am",
        arrivedAt: "2026-12-22T05:25:00Z",
        href: "/parent/children/a1?visit=v1#medical-room",
        action: "Open visit",
      },
    ]);
  });

  it("a fever says how it ended is not written yet, never that he is still there, then that he was sent home at 11:40, as a new line even if she cleared the first", () => {
    const here = { ...headache, reason: "fever", details: "101 F", given: null, outcome: null, leftAt: null };
    const home = { ...here, outcome: "sent_home", leftAt: "2026-12-22T06:10:00Z", given: "Water\nParacetamol, 5 ml" };
    expect(lines(here)[0]).toMatchObject({ detail: "Fever: 101 F · Came 10:40 am · Not yet marked as back in class or sent home", arrivedAt: here.cameAt });
    expect(lines(home)[0]).toMatchObject({
      what: "Aarav Test was sent home from the medical room",
      detail: "Fever: 101 F · Given: Water, Paracetamol, 5 ml · Came 10:40 am · Sent home, 11:40 am",
    });
    expect(lines(home)[0]!.key).not.toBe(lines(here)[0]!.key);
  });

  it("a visit the nurse kept private, when he was sent home, says so and to ask the school, with no reason", () => {
    const kept = { ...headache, reason: null, details: null, given: null, outcome: "sent_home", reasonKeptBack: true };
    expect(lines(kept)[0]).toMatchObject({
      what: "Aarav Test was sent home from the medical room",
      detail: "Ask the school for the reason · Came 10:40 am · Sent home, 10:55 am",
    });
  });

  it("a visit written on him by mistake says only that it was one", () => {
    const wrong = { ...headache, reason: null, details: null, given: null, outcome: null, leftAt: null, inErrorAt: "2026-12-22T07:00:00Z" };
    expect(lines(wrong)[0]).toMatchObject({
      key: "family-medical-visit:v1:wrong",
      what: "The visit to the medical room written for Aarav Test was a mistake",
      detail: "The medical room wrote the entry of 22 Dec 2026, 10:40 am by mistake",
      arrivedAt: "2026-12-22T07:00:00Z",
    });
  });

  it("a mistake found weeks later is still told, for 30 days from the day it was marked, and names the visit's own day", () => {
    const wrong = { ...headache, cameAt: "2026-11-10T05:10:00Z", reason: null, details: null, given: null, outcome: null, leftAt: null };
    expect(lines({ ...wrong, inErrorAt: "2026-12-22T07:00:00Z" })[0]).toMatchObject({
      detail: "The medical room wrote the entry of 10 Nov 2026, 10:40 am by mistake",
      arrivedAt: "2026-12-22T07:00:00Z",
    });
    expect(lines({ ...wrong, inErrorAt: "2026-11-23T07:00:00Z" })).toHaveLength(1);
    expect(lines({ ...wrong, inErrorAt: "2026-11-22T07:00:00Z" })).toEqual([]);
  });

  it("keeps 30 days, says nothing of how an earlier visit ended when nobody wrote it, and cuts a long text that his page has whole", () => {
    const on = (day: string) => ({ ...headache, cameAt: `${day}T05:10:00Z`, outcome: null, leftAt: null });
    expect(lines(on("2026-11-22"))).toEqual([]);
    expect(lines(on("2026-11-23"))[0]!.detail).toBe("Headache · Given: Water and rest · Came 10:40 am");
    expect(lines({ ...headache, given: "x".repeat(400) })[0]!.detail).toContain(`Given: ${"x".repeat(119)}… · Came`);
  });
});

describe("what the family's app is sent of a visit", () => {
  it("is built field by field, so nothing the database adds later reaches a family by itself", () => {
    const row = {
      id: "v1", came_at: "t", reason: "fever", details: null, given: null, outcome: null, left_at: null, written_by_name: "Ms Joseph",
      reason_kept_back: false, in_error_at: null, staff_id: "secret",
    };
    expect(toFamilyVisits([row])).toEqual([
      { id: "v1", cameAt: "t", reason: "fever", details: null, given: null, outcome: null, leftAt: null, writtenBy: "Ms Joseph", reasonKeptBack: false, inErrorAt: null },
    ]);
  });
});
