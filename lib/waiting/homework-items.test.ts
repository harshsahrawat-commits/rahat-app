import { describe, expect, it } from "vitest";
import { bellCount, whenWords } from "./items";
import { homeworkWaiting, homeworkKey } from "./homework-items";
import type { HomeworkRow } from "@/lib/parent/homework";

// Harsh's answers of 22 December 2026 (docs/homework.md): one notification for each piece, for each child.
const AARAV = { id: "aaaaaaaa-0000-4000-8000-00000000000a", fullName: "Aarav Mehta" };
const MON = "2027-01-04";
const THU = "2027-01-07";
const FRI = "2027-01-08";

const piece = (over: Partial<HomeworkRow> = {}): HomeworkRow => ({
  homeworkId: "11111111-0000-4000-8000-000000000001",
  subject: "Hindi",
  body: "Write page 12 again",
  dueOn: THU,
  setBy: "Mrs Rao",
  setAt: "2027-01-04T09:00:00Z",
  changedAt: null,
  files: [],
  notDoneAt: null,
  canHandIn: true,
  handedIn: null,
  ...over,
});

describe("one notification for each piece of homework", () => {
  it("Mrs Rao sets Hindi on Monday 4 January, due Thursday: Aarav's mother has one notification that day, with the subject, the words and the day", () => {
    const items = homeworkWaiting(AARAV, [piece()], MON);
    expect(items).toEqual([
      {
        key: `homework:${AARAV.id}:11111111-0000-4000-8000-000000000001`,
        what: "Hindi homework for Aarav Mehta",
        detail: "Write page 12 again",
        dueOn: THU,
        arrivedOn: MON,
        arrived: null,
        startsOn: MON,
        urgent: false,
        href: `/parent/children/${AARAV.id}#homework`,
        action: "Clear",
        clears: true,
        clearsWithAll: true,
        alsoOpens: "Homework",
      },
    ]);
    expect(bellCount(items, MON)).toBe(1);
    expect(whenWords(items[0]!, MON)).toBe("Due 7 Jan 2027");
  });

  it("Mr Khan's Maths the same day is a second one, and each keeps a key of its own", () => {
    const maths = piece({ homeworkId: "22222222-0000-4000-8000-000000000002", subject: "Maths", body: "The sum sheet", setBy: "Mr Khan", dueOn: FRI });
    const items = homeworkWaiting(AARAV, [piece(), maths], MON);
    expect(bellCount(items, MON)).toBe(2);
    expect(new Set(items.map((i) => i.key)).size).toBe(2);
  });

  it("a piece due in ten days counts from the day it is set, not two days before", () => {
    expect(bellCount(homeworkWaiting(AARAV, [piece({ dueOn: "2027-01-14" })], MON), MON)).toBe(1);
  });

  it("a correction keeps the same notification, so one she cleared stays away", () => {
    const before = homeworkWaiting(AARAV, [piece()], MON)[0]!;
    const after = homeworkWaiting(AARAV, [piece({ body: "Write page 21 again", changedAt: "2027-01-05T09:00:00Z" })], "2027-01-05")[0]!;
    expect(after.key).toBe(before.key);
    expect(after.detail).toBe("Write page 21 again");
  });

  it("it stands through its due day and goes the day after", () => {
    expect(homeworkWaiting(AARAV, [piece()], THU)).toHaveLength(1);
    expect(homeworkWaiting(AARAV, [piece()], FRI)).toEqual([]);
  });

  it("it goes once his mother has handed the piece in, and the other piece stays", () => {
    const handedIn = { at: "2027-01-06T14:00:00Z", changedAt: null, files: [{ fileId: "h1", uploadId: "u1", name: "Page 12.jpg", type: "image/jpeg" }] };
    const maths = piece({ homeworkId: "22222222-0000-4000-8000-000000000002", subject: "Maths", dueOn: FRI });
    const items = homeworkWaiting(AARAV, [piece({ handedIn }), maths], "2027-01-06");
    expect(items.map((i) => i.what)).toEqual(["Maths homework for Aarav Mehta"]);
  });

  it("twins in one class have one each", () => {
    expect(homeworkKey(AARAV.id, "h")).not.toBe(homeworkKey("another", "h"));
  });

  it("long words are cut at a word, on one line", () => {
    const [item] = homeworkWaiting(AARAV, [piece({ body: `Read the chapter\nabout the ${"river ".repeat(40)}` })], MON);
    expect(item!.detail).toMatch(/^Read the chapter about the river .*river…$/);
    expect(item!.detail!.length).toBeLessThanOrEqual(121);
    // One word as long as the line is cut where the line ends.
    expect(homeworkWaiting(AARAV, [piece({ body: "x".repeat(300) })], MON)[0]!.detail).toBe(`${"x".repeat(120)}…`);
  });

  it("the day it was set is the day in India", () => {
    // 11:30 pm on Monday 4 January in India is still Monday; 12:30 am is Tuesday.
    expect(homeworkWaiting(AARAV, [piece({ setAt: "2027-01-04T18:00:00Z" })], MON)[0]!.arrivedOn).toBe(MON);
    expect(homeworkWaiting(AARAV, [piece({ setAt: "2027-01-04T19:00:00Z" })], "2027-01-05")[0]!.arrivedOn).toBe("2027-01-05");
  });
});
