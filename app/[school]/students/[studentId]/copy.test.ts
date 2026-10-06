import { describe, expect, it } from "vitest";
import { joinNames, relationWord, SIGN_IN_COPY } from "./copy";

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

  it("says who signs in and what they have answered", () => {
    expect(SIGN_IN_COPY.signsIn("parent@dev-school.test")).toBe("Signs in to Rahat with parent@dev-school.test.");
    expect(SIGN_IN_COPY.signsIn(null)).toBe("Signs in to Rahat.");
    expect(SIGN_IN_COPY.pending("Anika")).toBe("Hasn't confirmed that Anika is their child yet.");
    expect(SIGN_IN_COPY.denied("Anika", "6 Oct, 9:10 am")).toBe("Said on 6 Oct, 9:10 am that Anika isn't their child. Check the email with the family.");
    expect(SIGN_IN_COPY.nobody("Anika")).toBe("No parent signs in to Rahat for Anika yet.");
  });
});
