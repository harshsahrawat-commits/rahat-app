import { describe, expect, it } from "vitest";
import { buildDrawNotice, type DrawNoticeInput } from "./draw-notice";

const base: DrawNoticeInput = {
  to: "neha@example.test",
  parentName: "Neha Sharma",
  children: [{ name: "Aarav Sharma", reference: "ADM-7F3A-91C2" }],
  school: "Sunrise School",
  className: "Nursery",
  sessionName: "2027-28",
  seats: "the general seats",
  kind: "lottery",
  points: null,
  at: "2027-01-21T04:30:00.000Z",
  place: "the school hall",
};

describe("the notice of a draw of lots", () => {
  it("says when and where, who is in it and why, that it is filmed and parents may come, with the reference and no link", () => {
    const { subject, text } = buildDrawNotice(base);
    expect(subject).toBe("Draw of lots on Thursday, 21 January 2027: Aarav Sharma, Nursery, Sunrise School");
    expect(text).toContain("Hello Neha,");
    expect(text).toContain("Sunrise School holds a draw of lots on Thursday, 21 January 2027, 10:00 am, at the school hall. Aarav Sharma is in it.");
    expect(text).toContain("More children applied for the general seats in Nursery for 2027-28 than there are seats, and the school fills them by lottery.");
    expect(text).toContain("held in front of the parents and filmed, and you are welcome to attend");
    expect(text).toContain("Your reference number is ADM-7F3A-91C2.");
    expect(text).not.toMatch(/https?:\/\//);
    expect(text).not.toMatch(/!|’/);
  });

  it("explains a tie on equal points", () => {
    const { text } = buildDrawNotice({ ...base, kind: "tie", points: 70 });
    expect(text).toContain("Aarav Sharma is among the children tied on 70 points for the general seats in Nursery for 2027-28, and the order of children on equal points is decided by a draw.");
  });

  it("names twins together, on one slip, with both references", () => {
    const { subject, text } = buildDrawNotice({
      ...base,
      kind: "tie",
      points: 70,
      seats: "the seats for brothers and sisters",
      children: [
        { name: "Tara Sharma", reference: "ADM-0001-0001" },
        { name: "Tarun Sharma", reference: "ADM-0001-0002" },
      ],
    });
    expect(subject).toBe("Draw of lots on Thursday, 21 January 2027: Tara Sharma and Tarun Sharma, Nursery, Sunrise School");
    expect(text).toContain("Tara Sharma and Tarun Sharma are in it. As twins, they are on one slip.");
    expect(text).toContain("They are among the children tied on 70 points for the seats for brothers and sisters");
    expect(text).toContain("Your reference numbers are ADM-0001-0001 and ADM-0001-0002.");
  });

  it("greets a parent with no name plainly", () => {
    expect(buildDrawNotice({ ...base, parentName: "  " }).text).toContain("Hello there,");
  });
});

describe("a draw held on screen (step 20)", () => {
  it("says the parents make a number and anyone can check the order, with no slips in a box", () => {
    const { text } = buildDrawNotice({ ...base, method: "on_screen" });
    expect(text).toContain("The draw is held on a screen in front of the parents and filmed");
    expect(text).toContain("The parents there make a number, for example by picking numbered tokens, and Rahat puts the children in order from it.");
    expect(text).toContain("anyone can check the order from that number on the school's admissions page");
    expect(text).not.toContain("slips");
  });
});

