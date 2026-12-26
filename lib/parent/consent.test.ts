import { describe, expect, it } from "vitest";
import { TEST_WORDS_EN, TEST_WORDS_HI } from "@/lib/test-utils/consent-words";
import {
  adultLine,
  answeredLine,
  answerLine,
  answerStops,
  closedByRefusal,
  consentAsText,
  consentFill,
  consentGroups,
  consentShown,
  consentToAsk,
  consentToChange,
  contactLine,
  fill,
  isConsentWords,
  pieces,
  startLanguage,
  toConsentChildren,
  toLanguages,
  type Consent,
  type ConsentChild,
} from "./consent";

// The Mehtas (docs/parents-consent.md): Sunita (mother) and Vikram (father) of
// Kabir (4-A) and Riya (2-B) at Sunrise, Sunita also of Isha at Gyan Bharti.
const SUNITA = { id: "g-sunita", name: "Sunita Mehta", relation: "mother" };
const VIKRAM = { id: "g-vikram", name: "Vikram Mehta", relation: "father" };

function child(over: Partial<ConsentChild> = {}): ConsentChild {
  return {
    studentId: "kabir",
    studentName: "Kabir Mehta",
    schoolId: "sunrise",
    schoolName: "Sunrise Public School",
    people: [SUNITA],
    contact: { name: "Mr Verma", phone: "98100 00000", email: "office@sunrise.example" },
    needsAnswer: true,
    answer: null,
    ...over,
  };
}
const RIYA = child({ studentId: "riya", studentName: "Riya Mehta" });
const ISHA = child({ studentId: "isha", studentName: "Isha Mehta", schoolId: "gyan", schoolName: "Gyan Bharti Vidyalaya", people: [{ ...SUNITA, id: "g-sunita-2" }] });
const EN = { version: 1, language: "en", revision: 1, words: TEST_WORDS_EN };
const HI = { version: 1, language: "hi", revision: 1, words: TEST_WORDS_HI };
const asked = (...children: ConsentChild[]): Consent => ({ languages: [EN, HI], children });
const no = { agreed: false, at: "2027-06-03T05:00:00Z", byName: "Sunita Mehta", byRelation: "mother" };

describe("whom the consent page asks about", () => {
  it("Sunita Mehta is asked once for Kabir and Riya, at one school", () => {
    const group = consentToAsk(asked(child(), RIYA));
    expect(group?.children.map((c) => c.studentName)).toEqual(["Kabir Mehta", "Riya Mehta"]);
    expect(consentFill(group!, "en", null)).toMatchObject({ name: "Kabir Mehta and Riya Mehta", child: "Kabir and Riya", many: true });
  });

  it("a child at a second school is a page of its own, asked after the first", () => {
    expect(consentGroups([child(), ISHA]).map((g) => g.schoolName)).toEqual(["Sunrise Public School", "Gyan Bharti Vidyalaya"]);
    expect(consentToAsk(asked(child({ needsAnswer: false }), ISHA))?.schoolName).toBe("Gyan Bharti Vidyalaya");
  });

  it("two children whose parents on record differ are two pages: Sunita is Kabir's mother and only Tara's guardian", () => {
    expect(consentGroups([child(), child({ studentId: "tara", people: [{ ...SUNITA, relation: "guardian" }] })])).toHaveLength(2);
  });

  it("nobody is asked while no words are in force, or once everything is answered", () => {
    expect(consentToAsk({ languages: [], children: [child()] })).toBeNull();
    expect(consentToAsk(asked(child({ needsAnswer: false })))).toBeNull();
  });

  it("only a child whose no stands and whose pages are closed shows as closed: Kabir, not Riya, who still opens", () => {
    const consent = asked(child({ needsAnswer: false, answer: no }), child({ ...RIYA, needsAnswer: false, answer: no }), child({ studentId: "dev", needsAnswer: false, answer: { ...no, agreed: true } }));
    expect(closedByRefusal(consent, ["riya"]).map((c) => c.studentId)).toEqual(["kabir"]);
  });
});

describe("changing an answer", () => {
  it("Sunita opens Kabir's page and changes his answer alone; Riya's stays", () => {
    const consent = asked(child({ needsAnswer: false }), RIYA);
    expect(consentToChange(consent, "kabir")?.children.map((c) => c.studentId)).toEqual(["kabir"]);
    expect(consentToChange(consent, "someone-else")).toBeNull();
    expect(consentToChange({ languages: [], children: [child()] }, "kabir")).toBeNull();
  });

  it("the page says the answer that stands, with its day in the page's own language", () => {
    expect(answeredLine(TEST_WORDS_EN, no, "en")).toBe("Sunita Mehta did not agree on 3 June 2027.");
    expect(answeredLine(TEST_WORDS_EN, { ...no, agreed: true }, "hi")).toBe("Sunita Mehta agreed on 3 जून 2027.");
  });
});

describe("the page's words, from the database", () => {
  it("a row that misses a part is never shown, and English comes first", () => {
    const half = { ...TEST_WORDS_EN, answer: undefined };
    expect(isConsentWords(half)).toBe(false);
    expect(isConsentWords({ ...TEST_WORDS_EN, rows: [] })).toBe(false);
    expect(isConsentWords({ ...TEST_WORDS_EN, answer: { ...TEST_WORDS_EN.answer, adult: { mother: "I am the mother" } } })).toBe(false);
    const row = (language: string, words: unknown) => ({ version: 1, language, revision: 1, words: words as never });
    expect(toLanguages([row("bn", half), row("hi", TEST_WORDS_HI), row("en", TEST_WORDS_EN)]).map((l) => l.language)).toEqual(["en", "hi"]);
  });

  it("opens in the first language the parent's browser asks for that the page is in, else in English", () => {
    expect(startLanguage([EN, HI], ["hi-IN", "en-US"])).toBe("hi");
    expect(startLanguage([EN, HI], ["ta-IN", "en-IN", "hi"])).toBe("en");
    expect(startLanguage([EN, HI], ["ta-IN"])).toBe("en");
    expect(startLanguage([], ["en"])).toBeNull();
  });

  it("the names join as the page's own language joins them", () => {
    expect(consentFill(consentGroups([child(), RIYA])[0]!, "hi", null).child).toBe("Kabir और Riya");
    // Two children with one first name go by their full names all through.
    expect(consentFill(consentGroups([child(), { ...RIYA, studentName: "Kabir Rao" }])[0]!, "en", null).child).toBe("Kabir Mehta and Kabir Rao");
  });

  it("whom to ask is the chosen person with phone and email, the admin's name alone, or the school", () => {
    expect(contactLine(child().contact, "Sunrise Public School")).toBe("Mr Verma: 98100 00000, office@sunrise.example");
    expect(contactLine({ name: "Mrs Iyer", phone: null, email: null }, "Sunrise Public School")).toBe("Mrs Iyer");
    expect(contactLine(null, "Sunrise Public School")).toBe("Sunrise Public School");
  });

  it("a name is only ever a name: it never becomes a link, bold words or another name's place", () => {
    const names = { school: "**Sunrise** {child}", name: "", child: "[Kabir](https://bad.example)", parent: "", contact: "", many: false };
    expect(pieces("**{school}** keeps {child}. [Board](https://dpb.example) [no](http://plain.example)", names)).toEqual([
      { kind: "bold", text: "**Sunrise** {child}" },
      { kind: "text", text: " keeps [Kabir](https://bad.example). " },
      { kind: "link", text: "Board", href: "https://dpb.example" },
      { kind: "text", text: " [no](http://plain.example)" },
    ]);
    expect(fill("{school} {constructor}", { school: "Sunrise" })).toBe("Sunrise {constructor}");
    // A verb follows the number of children asked about: "Aarav stays", "Aarav and Diya stay".
    expect(fill("{child} {stays|stay} here.", { child: "Aarav", many: false })).toBe("Aarav stays here.");
    expect(fill("{child} {stays|stay} here.", { child: "Aarav and Diya", many: true })).toBe("Aarav and Diya stay here.");
    expect(fill("{day} {many}", { day: "Monday" })).toBe("Monday {many}");
  });

  it("the emailed copy holds every word the parent read, with the names in", () => {
    const names = consentFill(consentGroups([child()])[0]!, "en", SUNITA.id);
    const copy = consentAsText(TEST_WORDS_EN, names);
    expect(copy).toContain("May Sunrise Public School keep Kabir Mehta's record in Rahat?");
    expect(copy).toContain("Kabir's details: Name, date of birth, address\n  Why: To admit Kabir\n  Who can see it: The office and the principal");
    expect(copy).toContain("See the list:\n- Resend, for emails");
    expect(copy).toContain("Data Protection Board of India (https://www.dpb.example)");
    expect(copy).not.toMatch(/\{|\*\*/);
  });
});

describe("answering", () => {
  it("a father and mother who share one sign-in pick who is answering, and the line follows the pick", () => {
    const group = consentGroups([child({ people: [SUNITA, VIKRAM] })])[0]!;
    const names = consentFill(group, "en", null);
    expect(names.parent).toBe("Sunita Mehta and Vikram Mehta");
    expect(adultLine(TEST_WORDS_EN, null, names)).toBeNull();
    expect(adultLine(TEST_WORDS_EN, VIKRAM, names)).toBe("I am Kabir Mehta's father and I am 18 or older.");
    expect(adultLine(TEST_WORDS_EN, { ...VIKRAM, relation: "Uncle" }, names)).toBe("I am Kabir Mehta's parent or guardian and I am 18 or older.");
  });

  it("a yes needs somebody named and the tick; a no needs only the name", () => {
    expect(answerStops({ who: null, agree: false, adult: true })).toBe("who");
    expect(answerStops({ who: "g", agree: true, adult: false })).toBe("adult");
    expect(answerStops({ who: "g", agree: true, adult: true })).toBeNull();
    expect(answerStops({ who: "g", agree: false, adult: false })).toBeNull();
  });

  it("the record says who answered and the day in India: a yes at 1 AM on 14 May is 14 May", () => {
    expect(answerLine({ agreed: true, at: "2027-05-13T19:30:00Z", byName: "Sunita Mehta", byRelation: "mother" })).toBe("Agreed by Sunita Mehta (mother), 14 May 2027");
    expect(answerLine({ ...no, byRelation: null })).toBe("Not agreed by Sunita Mehta, 3 June 2027");
  });
});

describe("the names a press sends back", () => {
  it("Sunita answers for Kabir and Riya: for each of them the school, the child, whom to ask, her name and who she is to that child, as the page had them", () => {
    const contact = { name: "Mrs Iyer", phone: "98100 00000", email: null };
    const group = consentGroups([child({ contact }), child({ studentId: "riya", studentName: "Riya Mehta", contact })])[0]!;
    const same = { school: "Sunrise Public School", contact, parent: "Sunita Mehta", relation: "mother" };
    expect(consentShown(group, "g-sunita")).toEqual({ kabir: { ...same, child: "Kabir Mehta" }, riya: { ...same, child: "Riya Mehta" } });
  });

  it("a school with nobody to name and a parent with no relation on record are sent back as nothing, never left out", () => {
    const group = consentGroups([child({ contact: null, people: [{ id: "g-sunita", name: "Sunita Mehta", relation: null }] })])[0]!;
    expect(consentShown(group, "g-sunita")).toEqual({ kabir: { school: "Sunrise Public School", child: "Kabir Mehta", contact: null, parent: "Sunita Mehta", relation: null } });
  });
});

describe("what the family is sent", () => {
  it("only the fields the page shows, from parent_consents()", () => {
    const row = {
      school_id: "sunrise", school_name: "Sunrise Public School", student_id: "kabir", student_name: "Kabir Mehta",
      people: [{ id: "g-sunita", name: "Sunita Mehta", relation: "mother", phone: "98" }, { name: "no id" }],
      contact: { name: "Mrs Iyer", phone: null, email: null, staff_id: "x" },
      needs_answer: false, agreed: true, answered_at: "2027-05-14T05:00:00Z", answered_by_name: "Sunita Mehta", answered_by_relation: "mother", signed_on: null,
      date_of_birth: "2017-01-01",
    };
    expect(toConsentChildren([row])).toEqual([
      child({
        contact: { name: "Mrs Iyer", phone: null, email: null },
        needsAnswer: false,
        answer: { agreed: true, at: "2027-05-14T05:00:00Z", byName: "Sunita Mehta", byRelation: "mother" },
      }),
    ]);
  });
});
