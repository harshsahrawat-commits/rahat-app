import { describe, expect, it } from "vitest";
import { ERROR_DAYS } from "@/lib/admissions/entered-in-error";
import { emergencyRows, ERROR_COPY, joinNames, LEAVING_COPY, relationWord, SIGN_IN_COPY } from "./copy";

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

  it("says left from the day after the last day", () => {
    expect(LEAVING_COPY.left("Aarav", "2026-11-29", "2026-11-30", "29 November 2026")).toBe("Aarav left the school on 29 November 2026.");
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

  it("shows Aarav's blood group, conditions, allergies and his mother's name and phone", () => {
    expect(emergencyRows(card)).toEqual([
      { label: "Blood group", value: "O+" },
      { label: "Conditions", value: "Asthma" },
      { label: "Allergies", value: "Peanuts" },
      { label: "Main contact", value: "Meera Mehta (Mother), 9800000001" },
    ]);
  });

  it("keeps a contact with no phone, and leaves the contact empty when the family has none", () => {
    expect(emergencyRows({ ...card, contact_phone: null })[3].value).toBe("Meera Mehta (Mother)");
    expect(emergencyRows({ ...card, contact_name: null })[3].value).toBeNull();
  });

  it("never names the health notes", () => {
    expect(emergencyRows(card).map((r) => r.label)).not.toContain("Notes");
  });
});
