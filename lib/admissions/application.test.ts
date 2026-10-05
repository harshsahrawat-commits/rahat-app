import { describe, expect, it } from "vitest";
import {
  ageAgainstRule,
  checkApplication,
  checkStep,
  emptyDraft,
  firstProblem,
  restoreDraft,
  toApplication,
  type Draft,
  type PublicClass,
} from "./application";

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
    locality: "Pitampura",
    pincode: "110 034",
    firstTime: "no",
    previousSchool: "Bal Bharati",
    previousBoard: "CBSE",
    previousClass: "VII",
    previousResult: "",
    tcStatus: "later",
    latestRecord: "",
    declared: true,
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

  it("checks identifiers only when given and not declined, and needs the declaration", () => {
    expect(checkStep("finish", filled({ declared: false }), klass(), TODAY)).toEqual({ declared: "declare" });
    expect(checkStep("finish", filled({ aadhaar: "1234 5678 9012", pen: "123", apaarId: "1" }), klass(), TODAY)).toEqual({
      pen: "digits11",
      apaarId: "digits12",
    });
    expect(checkStep("finish", filled({ pen: "123", penDeclined: true }), klass(), TODAY)).toEqual({});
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

  it("drops the previous school for a first-timer and a declined identifier", () => {
    const a = toApplication(filled({ firstTime: "yes", aadhaar: "123412341234", aadhaarDeclined: true }), klass());
    expect(a).toMatchObject({ previous_school: null, tc_status: null, aadhaar: null, aadhaar_declined: true });
    expect(checkApplication(a, TODAY)).not.toBeNull();
  });

  it("is refused by the server when its shape or a rule is wrong", () => {
    const good = toApplication(filled(), klass());
    expect(checkApplication(null, TODAY)).toBeNull();
    expect(checkApplication({ ...good, declared: false }, TODAY)).toBeNull();
    expect(checkApplication({ ...good, gender: "other" }, TODAY)).toBeNull();
    expect(checkApplication({ ...good, first_name: " Aarav" }, TODAY)).toBeNull();
    expect(checkApplication({ ...good, date_of_birth: "2027-01-01" }, TODAY)).toBeNull();
    expect(checkApplication({ ...good, first_time_in_school: true }, TODAY)).toBeNull();
    expect(checkApplication({ ...good, people: [] }, TODAY)).toBeNull();
    expect(checkApplication({ ...good, people: [good.people[0], { ...good.people[1]!, relation: "father" }] }, TODAY)).toBeNull();
    expect(checkApplication({ ...good, people: good.people.map((p) => ({ ...p, for_sign_in: false })) }, TODAY)).toBeNull();
    expect(checkApplication({ ...good, aadhaar: "123412341234", aadhaar_declined: true }, TODAY)).toBeNull();
  });
});

describe("a draft kept on the phone", () => {
  it("comes back where its shape is right, never already declared", () => {
    const back = restoreDraft(JSON.parse(JSON.stringify(filled())));
    expect(back.firstName).toBe(" Aarav ");
    expect(back.people.father.phone).toBe("+91 98765 43210");
    expect(back.declared).toBe(false);
    expect(restoreDraft({ gender: "robot", main: 7, people: { father: { name: 3 } } })).toEqual(emptyDraft());
    expect(restoreDraft("nonsense")).toEqual(emptyDraft());
  });
});
