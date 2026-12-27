import { describe, expect, it } from "vitest";
import { DEFAULT_TERMS } from "@/lib/terms";
import { applyCopy } from "@/app/apply/[school]/copy";
import {
  ageAgainstRule,
  checkApplication,
  CONSENT_VERSION,
  checkStep,
  emptyDraft,
  firstProblem,
  restoreDraft,
  stepsFor,
  toApplication,
  type Draft,
  type PublicClass,
} from "./application";
import { TYPED, type PublicEntryScheme } from "./entry-claims";

const TODAY = "2026-10-05";
const SESSION = "00000000-0000-4000-8000-000000000001";
const CLASS = "00000000-0000-4000-8000-000000000002";

const klass = (over: Partial<PublicClass> = {}): PublicClass => ({
  id: CLASS,
  name: "Class VIII",
  level: 8,
  form: "application",
  reason: null,
  transfer_only: false,
  streams: null,
  age: null,
  ...over,
});

function filled(over: Partial<Draft> = {}): Draft {
  const d = emptyDraft();
  return {
    ...d,
    sessionId: SESSION,
    classId: CLASS,
    firstName: " Aarav ",
    lastName: "Sharma",
    dateOfBirth: "2013-05-14",
    gender: "boy",
    people: {
      father: { name: "Rohit  Sharma", guardianRelation: "", phone: "+91 98765 43210", email: "Rohit@Example.test" },
      mother: { name: "Neha Sharma", guardianRelation: "", phone: "", email: "neha@example.test" },
      guardian: { name: "", guardianRelation: "", phone: "", email: "" },
    },
    main: "father",
    signIn: "mother",
    address: "12 Park Street",
    pincode: "110 034",
    firstTime: "no",
    previousSchool: "Bal Bharati",
    previousBoard: "CBSE",
    previousClass: "VII",
    previousResult: "",
    tcStatus: "later",
    declared: true,
    consent: true,
    ...over,
  };
}

describe("checking each step", () => {
  it("asks for a Class first", () => {
    expect(checkStep("class", emptyDraft(), null, TODAY)).toEqual({ class: "choose" });
    expect(checkStep("class", filled(), klass(), TODAY)).toEqual({});
  });

  it("checks the child's name, date of birth and gender", () => {
    expect(checkStep("child", emptyDraft(), klass(), TODAY)).toEqual({ firstName: "required", dateOfBirth: "required", gender: "choose" });
    expect(checkStep("child", filled({ dateOfBirth: "2026-10-06" }), klass(), TODAY)).toEqual({ dateOfBirth: "dateFuture" });
    expect(checkStep("child", filled({ dateOfBirth: "1990-01-01" }), klass(), TODAY)).toEqual({ dateOfBirth: "dateOld" });
    expect(checkStep("child", filled({ firstName: "x".repeat(81) }), klass(), TODAY)).toEqual({ firstName: "tooLong" });
    expect(checkStep("child", filled(), klass(), TODAY)).toEqual({});
  });

  it("needs a person, a main contact with a phone, and a sign-in email", () => {
    const none = filled({ people: emptyDraft().people, main: "", signIn: "" });
    expect(checkStep("family", none, klass(), TODAY)).toEqual({ people: "noPerson" });
    expect(checkStep("family", filled({ main: "mother" }), klass(), TODAY)).toEqual({ main: "mainNeedsPhone" });
    const noEmail = filled();
    noEmail.people = { ...noEmail.people, mother: { ...noEmail.people.mother, email: "" } };
    expect(checkStep("family", noEmail, klass(), TODAY)).toEqual({ signIn: "signInNeedsEmail" });
    expect(checkStep("family", filled({ signIn: "guardian" }), klass(), TODAY)).toEqual({ signIn: "choose" });
    expect(checkStep("family", filled(), klass(), TODAY)).toEqual({});
  });

  it("refuses a phone or email that isn't one, contacts without a name, and a guardian without a relation", () => {
    const d = filled();
    d.people = {
      father: { ...d.people.father, phone: "12345" },
      mother: { ...d.people.mother, email: "neha.example.test" },
      guardian: { name: "", guardianRelation: "", phone: "9876543210", email: "" },
    };
    expect(checkStep("family", d, klass(), TODAY)).toMatchObject({ fatherPhone: "phone", motherEmail: "email", guardianName: "personName" });
    const g = filled();
    g.people = { ...g.people, guardian: { name: "Kamla Devi", guardianRelation: "", phone: "", email: "" } };
    expect(checkStep("family", g, klass(), TODAY)).toEqual({ guardianRelation: "required" });
  });

  it("checks the address and pincode", () => {
    expect(checkStep("home", filled({ address: "", pincode: "" }), klass(), TODAY)).toEqual({ address: "required", pincode: "required" });
    expect(checkStep("home", filled({ pincode: "011034" }), klass(), TODAY)).toEqual({ pincode: "pincode" });
    expect(checkStep("home", filled(), klass(), TODAY)).toEqual({});
  });

  it("asks for the previous school unless it is the child's first time, and Class XI and transfer details where the Class needs them", () => {
    expect(checkStep("schooling", filled({ firstTime: "" }), klass(), TODAY)).toEqual({ firstTime: "choose" });
    expect(checkStep("schooling", filled({ previousSchool: "", tcStatus: "" }), klass(), TODAY)).toEqual({ previousSchool: "required", tcStatus: "choose" });
    expect(checkStep("schooling", filled({ firstTime: "yes", previousSchool: "", tcStatus: "" }), klass(), TODAY)).toEqual({});
    const xi = klass({ level: 11, streams: ["Science", "Commerce"] });
    expect(checkStep("schooling", filled(), xi, TODAY)).toEqual({ classXBoard: "required", stream: "choose" });
    expect(checkStep("schooling", filled({ classXBoard: "CBSE", stream: "Arts" }), xi, TODAY)).toEqual({ stream: "stream" });
    expect(checkStep("schooling", filled({ classXBoard: "CBSE", stream: "Science" }), xi, TODAY)).toEqual({});
    expect(checkStep("schooling", filled(), klass({ level: 10, transfer_only: true }), TODAY)).toEqual({ transferReason: "required" });
  });

  it("needs both ticks before sending: that it is true, and the parent's yes to using the details", () => {
    expect(checkStep("finish", filled({ declared: false }), klass(), TODAY)).toEqual({ declared: "declare" });
    expect(checkStep("finish", filled({ consent: false }), klass(), TODAY)).toEqual({ consent: "declare" });
    expect(checkStep("finish", filled({ declared: false, consent: false }), klass(), TODAY)).toEqual({ declared: "declare", consent: "declare" });
    expect(checkStep("finish", filled(), klass(), TODAY)).toEqual({});
  });

  it("finds the first step that still needs something", () => {
    expect(firstProblem(filled({ pincode: "" }), klass(), TODAY)).toEqual({ step: "home", problems: { pincode: "required" } });
    expect(firstProblem(filled(), klass(), TODAY)).toBeNull();
  });
});

describe("the child's age against the Class's rule", () => {
  const rule = { reference_date: "2026-03-31", min_months: 60, max_months: 72, relaxation_days: 30 };
  it("counts whole months on the reference date and says when it is outside", () => {
    expect(ageAgainstRule("2021-03-31", rule)).toEqual({ months: 60, outside: false });
    expect(ageAgainstRule("2021-04-01", rule)).toEqual({ months: 59, outside: true });
    expect(ageAgainstRule("2020-03-31", rule)).toEqual({ months: 72, outside: true });
    expect(ageAgainstRule("2020-04-01", rule)).toEqual({ months: 71, outside: false });
  });
  it("says nothing without a rule or a date", () => {
    expect(ageAgainstRule("2021-03-31", null)).toBeNull();
    expect(ageAgainstRule("", rule)).toBeNull();
    expect(ageAgainstRule("2026-04-01", rule)).toBeNull();
  });
});

describe("the application as it is sent", () => {
  // Each application keeps CONSENT_VERSION beside the parent's yes, so the words
  // shown and the version change together.
  it("names the version of the exact words the parent agrees to", () => {
    expect([CONSENT_VERSION, applyCopy(DEFAULT_TERMS).finish.consent("Sunrise School")]).toEqual([
      "2026-12-22",
      "I am this child's parent or guardian. I agree that Sunrise School, and Rahat for the school, may use these details and papers for this admission and, if my child joins, for their school record.",
    ]);
  });

  it("is tidied, with phones as ten digits, emails in lower case, and only the named people", () => {
    const a = toApplication(filled(), klass());
    expect(a).toMatchObject({
      first_name: "Aarav",
      pincode: "110034",
      first_time_in_school: false,
      previous_school: "Bal Bharati",
      tc_status: "later",
      previous_result: null,
      class_x_board: null,
      transfer_reason: null,
    });
    expect(a.people).toEqual([
      { relation: "father", guardian_relation: null, full_name: "Rohit Sharma", phone: "9876543210", email: "rohit@example.test", is_primary: true, for_sign_in: false },
      { relation: "mother", guardian_relation: null, full_name: "Neha Sharma", phone: null, email: "neha@example.test", is_primary: false, for_sign_in: true },
    ]);
    expect(checkApplication(a, TODAY)).toEqual(a);
  });

  it("drops the previous school for a first-timer", () => {
    const a = toApplication(filled({ firstTime: "yes" }), klass());
    expect(a).toMatchObject({ previous_school: null, tc_status: null });
    expect(checkApplication(a, TODAY)).not.toBeNull();
  });

  it("sends no APAAR ID, PEN, Aadhaar, latest results or typed locality: the form asks none of them", () => {
    const a = toApplication(filled(), klass());
    expect(a).toMatchObject({ apaar_id: null, apaar_declined: false, pen: null, pen_declined: false, aadhaar: null, aadhaar_declined: false, latest_record: null, locality: null });
    for (const over of [{ apaar_id: "123412341234" }, { pen: "12345678901" }, { aadhaar: "123412341234" }, { apaar_declined: true }, { pen_declined: true }, { aadhaar_declined: true }, { latest_record: "Class 7, 85%" }, { locality: "Pitampura" }]) {
      expect(checkApplication({ ...a, ...over }, TODAY)).toBeNull();
    }
  });

  it("sends the category the parent chose, or none, with the date of the wording they agreed to", () => {
    expect(toApplication(filled(), klass())).toMatchObject({ social_category: null, consent_version: CONSENT_VERSION });
    const chosen = toApplication(filled({ category: "obc" }), klass());
    expect(chosen.social_category).toBe("obc");
    expect(checkApplication(chosen, TODAY)).toEqual(chosen);
    // A page loaded before the form asked either still sends.
    expect(checkApplication({ ...chosen, social_category: undefined, consent_version: undefined }, TODAY)).not.toBeNull();
    for (const over of [{ social_category: "mbc" }, { social_category: "" }, { consent_version: "newest" }, { consent_version: 1 }]) {
      expect(checkApplication({ ...chosen, ...over }, TODAY)).toBeNull();
    }
    expect(restoreDraft({ category: "sc" }).category).toBe("sc");
    expect(restoreDraft({ category: "mbc" }).category).toBe("");
  });

  it("is refused by the server when its shape or a rule is wrong", () => {
    const good = toApplication(filled(), klass());
    expect(checkApplication(null, TODAY)).toBeNull();
    expect(checkApplication({ ...good, declared: false }, TODAY)).toBeNull();
    expect(checkApplication({ ...good, consent: false }, TODAY)).toBeNull();
    expect(checkApplication({ ...good, consent: undefined }, TODAY)).toBeNull();
    expect(checkApplication({ ...good, gender: "other" }, TODAY)).toBeNull();
    expect(checkApplication({ ...good, first_name: " Aarav" }, TODAY)).toBeNull();
    expect(checkApplication({ ...good, date_of_birth: "2027-01-01" }, TODAY)).toBeNull();
    expect(checkApplication({ ...good, first_time_in_school: true }, TODAY)).toBeNull();
    expect(checkApplication({ ...good, people: [] }, TODAY)).toBeNull();
    expect(checkApplication({ ...good, people: [good.people[0], { ...good.people[1]!, relation: "father" }] }, TODAY)).toBeNull();
    expect(checkApplication({ ...good, people: good.people.map((p) => ({ ...p, for_sign_in: false })) }, TODAY)).toBeNull();
  });
});

describe("a draft kept on the phone", () => {
  it("comes back where its shape is right, never already ticked", () => {
    const back = restoreDraft(JSON.parse(JSON.stringify(filled())));
    expect(back.firstName).toBe(" Aarav ");
    expect(back.people.father.phone).toBe("+91 98765 43210");
    expect(back.declared).toBe(false);
    expect(back.consent).toBe(false);
    // A draft saved before the form stopped asking them is not kept on the phone.
    expect(restoreDraft({ aadhaar: "123412341234", latestRecord: "85%", locality: "Pitampura" })).toEqual(emptyDraft());
    expect(restoreDraft({ gender: "robot", main: 7, people: { father: { name: 3 } } })).toEqual(emptyDraft());
    expect(restoreDraft("nonsense")).toEqual(emptyDraft());
  });
});

describe("an entry-level form (step 14)", () => {
  const NEAR = "00000000-0000-4000-8000-0000000000b1";
  const PITAMPURA = "00000000-0000-4000-8000-0000000000c1";
  const scheme = (stage: PublicEntryScheme["stage"] = "open"): PublicEntryScheme => ({
    stage,
    forms_open: "2026-10-01",
    forms_close: "2026-10-20",
    first_list: "2026-11-01",
    closing: "2026-12-01",
    steps: [],
    criteria: [
      { kind: "distance", label: "Distance from home", answer: "bands", community: null, options: [{ id: NEAR, label: "Up to 2 km", choice: null, points: 70 }] },
      { kind: "alumni", label: "A parent studied here", answer: "yes", community: null, options: [{ id: "o-al", label: "Yes", choice: null, points: 10 }] },
    ],
    localities: [{ id: PITAMPURA, name: "Pitampura", option_id: NEAR }],
  });
  const nursery = (stage: PublicEntryScheme["stage"] = "open") =>
    klass({
      name: "Nursery",
      level: -2,
      entry: { seats: 40, lottery: 10, general: { seats: 25, fill: "points" }, groups: [{ kind: "alumni", seats: 5, fill: "lottery" }] },
      scheme: scheme(stage),
    });
  const entryDraft = (over: Partial<Draft["entry"]> = {}) => filled({ firstTime: "yes", previousSchool: "", tcStatus: "", entry: { localityId: PITAMPURA, localityTyped: "", claims: {}, group: "", ...over } });

  it("adds Your points before the documents, only for an entry Class", () => {
    expect(stepsFor(klass())).not.toContain("points");
    expect(stepsFor(nursery())).toEqual(["class", "child", "family", "home", "schooling", "points", "documents", "finish"]);
  });

  it("shows the dates only outside the window", () => {
    expect(checkStep("class", entryDraft(), nursery("before"), TODAY)).toEqual({ class: "notOpen" });
    expect(checkStep("class", entryDraft(), nursery("after"), TODAY)).toEqual({ class: "notOpen" });
    expect(checkStep("class", entryDraft(), nursery(), TODAY)).toEqual({});
  });

  it("asks the locality, each claim's details, and the group once the child qualifies for one", () => {
    expect(checkStep("points", entryDraft({ localityId: "" }), nursery(), TODAY)).toEqual({ entryLocality: "choose" });
    expect(checkStep("points", entryDraft({ localityId: TYPED }), nursery(), TODAY)).toEqual({ entryLocalityTyped: "required" });
    const alumni = entryDraft({ claims: { alumni: { on: true, choice: "", details: { parent: "guardian", year: "2030" } } } });
    expect(checkStep("points", alumni, nursery(), TODAY)).toEqual({ "claim-alumni-parent": "choose", "claim-alumni-year": "year", entryGroup: "choose" });
    const ready = entryDraft({ group: "alumni", claims: { alumni: { on: true, choice: "", details: { parent: "mother", year: "1998" } } } });
    expect(checkStep("points", ready, nursery(), TODAY)).toEqual({});
  });

  it("sends the entry part, and the chosen locality as the application's", () => {
    const d = entryDraft({ group: "alumni", claims: { alumni: { on: true, choice: "", details: { parent: "mother", year: "1998" } } } });
    expect(firstProblem(d, nursery(), TODAY)).toBeNull();
    const a = toApplication(d, nursery());
    expect(a.locality).toBe("Pitampura");
    expect(a.entry).toEqual({
      group: "alumni",
      claims: [
        { kind: "distance", locality_id: PITAMPURA },
        { kind: "alumni", details: { parent: "mother", year: "1998" } },
      ],
    });
    expect(checkApplication(a, TODAY)).toEqual(a);
    expect(toApplication(filled(), klass()).entry).toBeNull();
    expect(checkApplication({ ...a, entry: { group: "nobody", claims: [] } }, TODAY)).toBeNull();
  });
});
