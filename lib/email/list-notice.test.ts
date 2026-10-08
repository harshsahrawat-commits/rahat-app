import { describe, expect, it } from "vitest";
import { buildListNotice, type ListNoticeInput } from "./list-notice";

const base: ListNoticeInput = {
  to: "neha@example.test",
  parentName: "Neha Sharma",
  children: [
    {
      name: "Aarav Sharma",
      reference: "ADM-7F3A-91C2",
      place: { kind: "offered" },
      seats: "the general seats",
      points: 75,
      breakdown: [
        { label: "Distance", points: 70 },
        { label: "Girl child", points: 0 },
        { label: "First or second child", points: 5 },
      ],
    },
  ],
  school: "Sunrise School",
  className: "Nursery",
  sessionName: "2027-28",
  queries: { from: "2027-01-24", until: "2027-02-03" },
};

describe("the first list's email", () => {
  it("gives the child's place and points by criterion, where the list is, when to ask, and the reference, with no link", () => {
    const { subject, text } = buildListNotice(base);
    expect(subject).toBe("First list: Aarav Sharma, Nursery, Sunrise School");
    expect(text).toContain("Hello Neha,");
    expect(text).toContain("Sunrise School has put up its first list for Nursery in 2027-28.");
    expect(text).toContain("Aarav Sharma is offered a seat in the general seats, with 75 points (Distance 70, First or second child 5).");
    expect(text).toContain("The school will tell you how to complete the admission.");
    expect(text).toContain("on the school's notice board and on its admissions page: scan the school's QR code.");
    expect(text).toContain("If you have a question about the points, ask the school's office between 24 Jan 2027 and 3 Feb 2027.");
    expect(text).toContain("Your reference number is ADM-7F3A-91C2.");
    expect(text).not.toMatch(/https?:\/\//);
    expect(text).not.toMatch(/!|’/);
  });

  it("tells a family offered a seat the day it has until, and to bring the originals (step 21a)", () => {
    const { text } = buildListNotice({ ...base, admitBy: "2027-02-08" });
    expect(text).toContain("To complete the admission, come to the school's office by 8 Feb 2027 with the original papers for the claims; a seat not taken by then passes to the waiting list.");
    expect(text).not.toContain("The school will tell you how");
  });

  it("gives a waiting-list place, and says what happens to it", () => {
    const { text } = buildListNotice({ ...base, children: [{ ...base.children[0]!, place: { kind: "waiting", place: 4 }, seats: "the seats for brothers and sisters", points: 0, breakdown: [] }] });
    expect(text).toContain("Aarav Sharma is on the waiting list for the seats for brothers and sisters, at place 4, with 0 points.");
    expect(text).toContain("If a seat comes free, the school offers it to the waiting list in order, in its later lists.");
  });

  it("names twins together, with both references, and leaves out the questions when the school set no days", () => {
    const { subject, text } = buildListNotice({
      ...base,
      queries: null,
      children: [
        { ...base.children[0]!, name: "Tara Sharma", reference: "ADM-0001-0001" },
        { ...base.children[0]!, name: "Tarun Sharma", reference: "ADM-0001-0002", points: 70, breakdown: [{ label: "Distance", points: 70 }] },
      ],
    });
    expect(subject).toBe("First list: Tara Sharma and Tarun Sharma, Nursery, Sunrise School");
    expect(text).toContain("Tara Sharma is offered a seat");
    expect(text).toContain("Tarun Sharma is offered a seat in the general seats, with 70 points (Distance 70).");
    expect(text).toContain("As twins, they go through the list together.");
    expect(text).toContain("Your reference numbers are ADM-0001-0001 and ADM-0001-0002.");
    expect(text).not.toContain("question");
  });

  it("asks on one day when the window is a single day, and greets a parent with no name plainly", () => {
    const { text } = buildListNotice({ ...base, parentName: " ", queries: { from: "2027-01-24", until: null } });
    expect(text).toContain("ask the school's office on 24 Jan 2027.");
    expect(text).toContain("Hello there,");
  });
});

describe("a second or later list's email (step 21b)", () => {
  const waiting = { ...base.children[0]!, place: { kind: "waiting" as const, place: 2 } };

  it("names the list, and tells a waiting family the next list's day", () => {
    const { subject, text } = buildListNotice({ ...base, round: "second", children: [waiting], nextListOn: "2027-03-05" });
    expect(subject).toMatch(/^Second list: /);
    expect(text).toContain("has put up its second list for Nursery in 2027-28.");
    expect(text).toContain("in its next list on 5 Mar 2027.");
  });

  it("says the last list is the last", () => {
    const { subject, text } = buildListNotice({ ...base, round: "later", children: [waiting], queries: null, nextListOn: null });
    expect(subject).toMatch(/^Later list: /);
    expect(text).toContain("This is the school's last list for 2027-28.");
    expect(text).not.toContain("question");
  });
});

