import { describe, expect, it } from "vitest";
import { ERROR_DAYS } from "@/lib/admissions/entered-in-error";
import { COULDNT_REACH } from "@/lib/documents/words";
import { lateMonthsWords } from "@/lib/fees/not-paid";
import { formatRupees } from "@/lib/pay/payslip";
import { emergencyRows, ERROR_COPY, familyChangeLines, joinNames, LEAVING_COPY, listNotRead, relationWord, SIGN_IN_COPY } from "./copy";

describe("the words of a child's parent sign-in", () => {
  it("names relations as people say them", () => {
    expect(relationWord("mother")).toBe("Mother");
    expect(relationWord("father")).toBe("Father");
    expect(relationWord("guardian")).toBe("Guardian");
    expect(relationWord("grandmother")).toBe("Grandmother");
    expect(relationWord(null)).toBe("Parent");
  });

  it("joins names as a sentence does", () => {
    expect(joinNames([])).toBe("");
    expect(joinNames(["Aarav Test (4-A)"])).toBe("Aarav Test (4-A)");
    expect(joinNames(["Aarav", "Diya"])).toBe("Aarav and Diya");
    expect(joinNames(["Aarav", "Diya", "Kabir"])).toBe("Aarav, Diya and Kabir");
  });

  it("says before anything changes what it changes, brothers and sisters included", () => {
    expect(SIGN_IN_COPY.notes.change("Anika", "Aarav Test (4-A)")).toBe(
      "The old address then no longer sees Anika or Aarav Test (4-A). The new one confirms Anika first.",
    );
    expect(SIGN_IN_COPY.notes.change("Anika", "")).toBe("The old address then no longer sees Anika. The new one confirms Anika first.");
    expect(SIGN_IN_COPY.notes.moveFrom("Pooja Parent Test", "Anika", "")).toBe("Pooja Parent Test then no longer signs in for Anika.");
    expect(SIGN_IN_COPY.notes.alsoCovers("Vikram", "Aarav Test (4-A)")).toBe("The sign-in also covers Aarav Test (4-A), once Vikram confirms them.");
    expect(SIGN_IN_COPY.notes.take("Pooja Parent Test", "Anika", "")).toBe(
      "Pooja Parent Test then no longer signs in for Anika. Their name, phone and email stay on the record.",
    );
  });

  it("tells a screen reader which parent each sign-in button is for, starting with the visible words", () => {
    const { actions, actionsAria } = SIGN_IN_COPY;
    expect(actionsAria.give("Meera")).toBe("Give sign-in to Meera");
    expect(actionsAria.giveInstead("Meera")).toBe("Move sign-in to Meera");
    expect(actionsAria.change("Meera")).toBe("Change email for Meera");
    expect(actionsAria.take("Meera")).toBe("Remove sign-in from Meera");
    expect(actionsAria.give("Meera").startsWith(actions.give)).toBe(true);
    expect(actionsAria.giveInstead("Meera").startsWith(actions.giveInstead)).toBe(true);
    expect(actionsAria.change("Meera").startsWith(actions.change)).toBe(true);
    expect(actionsAria.take("Meera").startsWith(actions.take)).toBe(true);
  });

  it("says who signs in and what they have answered", () => {
    expect(SIGN_IN_COPY.signsIn("parent@dev-school.test")).toBe("Signs in to Rahat with parent@dev-school.test.");
    expect(SIGN_IN_COPY.signsIn(null)).toBe("Signs in to Rahat.");
    // On a record whose admission was taken back, a sign-in is only taken away (#894).
    expect(SIGN_IN_COPY.takenBack("Anaya")).toBe(
      "Anaya's admission was taken back, so no sign-in is given or changed here. A parent who signs in for Anaya sees no child on this record; remove the sign-in if they have no other child at the school.",
    );
    expect(SIGN_IN_COPY.pending("Anika")).toBe("Hasn't confirmed that Anika is their child yet.");
    expect(SIGN_IN_COPY.denied("Anika", "6 Oct, 9:10 am")).toBe("Said on 6 Oct, 9:10 am that Anika isn't their child. Check the email with the family.");
    expect(SIGN_IN_COPY.nobody("Anika")).toBe("No parent signs in to Rahat for Anika yet.");
  });
});

describe("the words of an admission entered in error (#575)", () => {
  it("says before the tap what taking it back does, by the child's name and Section", () => {
    expect(ERROR_COPY.does("Anaya", "8-A")).toEqual([
      "Anaya comes off 8-A at once and is on no register.",
      "Anaya's admission number is free to give again.",
      "If Anaya came from an application, it goes back to the step it was accepted from, so you can decide it again.",
      "The family's details stay on record, but the family no longer sees Anaya on Rahat. Rahat emails 8-A's Class teacher a short correction. It does not write to the family: please tell them yourself.",
    ]);
    // In no Section there is no Class teacher to write to, so no correction is promised.
    const notPlaced = ERROR_COPY.does("Anaya", null);
    expect(notPlaced[0]).toBe("Anaya comes off the school's lists at once.");
    expect(notPlaced[3]).toBe(
      "The family's details stay on record, but the family no longer sees Anaya on Rahat. Rahat does not write to the family: please tell them yourself.",
    );
  });

  it("names the same limit the rule keeps", () => {
    expect(ERROR_COPY.intro("Anaya", ERROR_DAYS)).toContain(`for ${ERROR_DAYS} days after admitting`);
    expect(ERROR_COPY.errors.tooLate).toContain(`for ${ERROR_DAYS} days`);
  });

  it("says on the record afterwards what happened, with who and the number given back", () => {
    expect(ERROR_COPY.was("Anaya", "20 November 2026", "Mr Gupta")).toBe(
      "Anaya's admission was entered in error and taken back on 20 November 2026 by Mr Gupta. Anaya is on no register, and the family no longer sees Anaya on Rahat.",
    );
    expect(ERROR_COPY.was("Anaya", "20 November 2026", null)).toContain("taken back on 20 November 2026. Anaya");
    expect(ERROR_COPY.number("ADM-777")).toBe("Admission number ADM-777 went back to the school to give again.");
  });
});

describe("the words of a child's leaving (#1026)", () => {
  it("says leaves while the child is still at school, the last day included", () => {
    expect(LEAVING_COPY.left("Aarav", "2026-11-29", "2026-11-24", "29 November 2026")).toBe("Aarav leaves the school on 29 November 2026.");
    expect(LEAVING_COPY.left("Aarav", "2026-11-29", "2026-11-29", "29 November 2026")).toBe("Aarav leaves the school on 29 November 2026.");
  });

  it("tells whoever records Aarav's leaving how long his family still sees him, from the school's own days for families: 90, 30, 1 or none after the last day (#1572 review)", () => {
    expect(LEAVING_COPY.intro("Aarav", 90)).toBe(
      "When Aarav leaves, record the last day and why. Aarav's place ends that day; nothing is deleted, and the family still sees Aarav on Rahat for 90 days after it.",
    );
    expect(LEAVING_COPY.intro("Aarav", 30)).toContain("the family still sees Aarav on Rahat for 30 days after it.");
    expect(LEAVING_COPY.intro("Aarav", 1)).toContain("the family still sees Aarav on Rahat for 1 day after it.");
    expect(LEAVING_COPY.intro("Aarav", 0)).toBe(
      "When Aarav leaves, record the last day and why. Aarav's place ends that day; nothing is deleted, and the family sees Aarav on Rahat up to that day only.",
    );
  });

  it("says left from the day after the last day", () => {
    expect(LEAVING_COPY.left("Aarav", "2026-11-29", "2026-11-30", "29 November 2026")).toBe("Aarav left the school on 29 November 2026.");
  });
});

describe("what moves with a corrected last day, when it could not be read (#1871)", () => {
  const w = LEAVING_COPY.errors;

  it("the connection dropped while Rahat read what would change: the box offers to try again, and the typed day can still be saved", () => {
    expect(listNotRead(COULDNT_REACH)).toBe(COULDNT_REACH);
    expect(listNotRead(w.tryAgain)).toBe("Rahat couldn't read what would change just now.");
    expect(listNotRead(w.signIn)).toBe(w.signIn);
  });

  it("a day the school can't use is not a list that could not be read: it holds Save", () => {
    const refused = Object.entries(w).filter(([name]) => name !== "tryAgain" && name !== "signIn");
    expect(refused.map(([name, words]) => [name, listNotRead(words)])).toEqual(refused.map(([name]) => [name, null]));
  });
});

describe("what Accounts reads about a leaving child's fees, and the note beside a dues row (audit F-021, item d55)", () => {
  it("Kabir still owing ₹7,000 for December reads as the Fees pages write money and months", () => {
    expect(LEAVING_COPY.fees.owed(formatRupees(7000), lateMonthsWords(["2026-12-01"]))).toBe("Fees still owed: ₹7,000 for Dec 2026.");
    expect(LEAVING_COPY.fees.owed(formatRupees(10500), lateMonthsWords(["2026-12-01", "2027-01-01"]))).toBe("Fees still owed: ₹10,500 for Dec 2026 to Jan 2027.");
  });

  it("a family that owes nothing reads No fees owed, and the link to the child's fees is Open fees", () => {
    expect(LEAVING_COPY.fees.none).toBe("No fees owed.");
    expect(LEAVING_COPY.fees.open).toBe("Open fees");
  });

  it("the note never lets a dues row carry what the family still owes (Madras High Court, 19 July 2024)", () => {
    expect(LEAVING_COPY.tc.duesNote).toBe("This certificate asks about school dues. Never write on it what the family still owes.");
  });
});

describe("the In an emergency box on a child's page (Harsh, 14 December 2026)", () => {
  const card = {
    blood_group: "O+",
    conditions: "Asthma",
    allergies: "Peanuts",
    contact_name: " Meera Mehta ",
    contact_relation: "mother",
    contact_phone: "9800000001",
  };

  // Medicines and the family's two emergency contacts joined the box with the family's own details (the
  // families-own-details plan, reading 7; Harsh's list of the family's details, audit F-025; child_emergency_card(),
  // 20261222110000): a card that holds neither shows a dash for each.
  it("shows Aarav's blood group, conditions, allergies and his mother's name and phone, then his medicines and emergency contacts", () => {
    expect(emergencyRows(card)).toEqual([
      { label: "Blood group", value: "O+" },
      { label: "Conditions", value: "Asthma" },
      { label: "Allergies", value: "Peanuts" },
      { label: "Main contact", value: "Meera Mehta (Mother), 9800000001" },
      { label: "Medicines", value: null },
      { label: "Emergency contacts", value: null },
    ]);
  });

  it("lists Aarav's inhaler and the family's two emergency contacts, one per line, in the family's order", () => {
    const rows = emergencyRows({
      ...card,
      medicines: "Salbutamol inhaler when wheezy",
      emergency_contacts: [
        { full_name: " Ravi Mehta ", relation: "uncle", phone: "9811111111" },
        { full_name: "Asha Rao", relation: "neighbour", phone: null },
        { full_name: "", relation: "aunt", phone: "1" },
      ],
    });
    expect(rows[4]).toEqual({ label: "Medicines", value: "Salbutamol inhaler when wheezy" });
    expect(rows[5]).toEqual({ label: "Emergency contacts", value: "Ravi Mehta (Uncle), 9811111111\nAsha Rao (Neighbour)" });
  });

  it("keeps a contact with no phone, and leaves the contact empty when the family has none", () => {
    expect(emergencyRows({ ...card, contact_phone: null })[3].value).toBe("Meera Mehta (Mother)");
    expect(emergencyRows({ ...card, contact_name: null })[3].value).toBeNull();
  });

  it("never names the health notes", () => {
    expect(emergencyRows(card).map((r) => r.label)).not.toContain("Notes");
  });
});

describe("Changes by the family on a child's page, for the staff who read those details (the families-own-details plan, P2b)", () => {
  const SUNITA = "00000000-0000-4000-8000-0000000000a1";
  const RAJESH = "00000000-0000-4000-8000-0000000000a2";
  const parents = [
    { guardian_id: SUNITA, full_name: "Sunita Mehta" },
    { guardian_id: RAJESH, full_name: "Rajesh Mehta" },
  ];
  const row = {
    id: "c1",
    field: "date_of_birth",
    guardian_id: null,
    position: null,
    old_value: "2016-05-14",
    new_value: "2016-05-04",
    changed_by_name: "Sunita Mehta",
    changed_by_relation: "mother",
    changed_at: "2026-12-05T10:00:00+05:30",
  };

  it("names what Sunita changed, what it was, and who changed it on which day, as the family's own page does", () => {
    expect(familyChangeLines([row], parents, "2026-12-21")).toEqual([
      { id: "c1", what: "Birth date: 4 May 2016", was: "Was: 14 May 2016", by: "Updated by Sunita Mehta (mother), 5 December" },
    ]);
  });

  it("names his gender and category in the words the family picked", () => {
    const lines = familyChangeLines(
      [
        { ...row, id: "c6", field: "gender", old_value: null, new_value: "boy" },
        { ...row, id: "c7", field: "social_category", old_value: "general", new_value: "obc" },
      ],
      parents,
      "2026-12-21",
    );
    expect(lines.map((l) => [l.what, l.was])).toEqual([
      ["Gender: Boy", null],
      ["Category: OBC", "Was: General"],
    ]);
  });

  it("names the parent whose phone changed, an emergency contact by its number, and a detail taken away", () => {
    const lines = familyChangeLines(
      [
        { ...row, id: "c2", field: "parent_phone", guardian_id: RAJESH, old_value: null, new_value: "9800000002" },
        { ...row, id: "c3", field: "emergency_contact", position: 2, old_value: "Asha Rao (neighbour), 9800000009", new_value: null },
        { ...row, id: "c4", field: "aadhaar", old_value: null, new_value: "234567890123" },
        { ...row, id: "c5", field: "parent_pan", guardian_id: "00000000-0000-4000-8000-0000000000ff", old_value: null, new_value: "ABCDE1234F" },
      ],
      parents,
      "2026-12-21",
    );
    expect(lines.map((l) => l.what)).toEqual([
      "Rajesh Mehta's phone: 9800000002",
      "Emergency contact 2: Removed",
      "Aadhaar: 2345 6789 0123",
      "A parent's PAN: ABCDE1234F",
    ]);
    expect(lines[0].was).toBeNull();
    expect(lines[1].was).toBe("Was: Asha Rao (neighbour), 9800000009");
  });
});
