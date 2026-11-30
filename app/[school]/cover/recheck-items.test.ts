import { describe, expect, it } from "vitest";
import { DEFAULT_TERMS } from "@/lib/terms";
import { answersInPlace } from "@/lib/waiting/items";
import { recheckWaitingItems, type RecheckCardView } from "./recheck-items";

const TODAY = "2026-11-23";
const CARD: RecheckCardView = {
  id: "c1",
  step: "call_off",
  onDate: "2026-11-27",
  raisedOn: TODAY,
  substitute: "Ms Rao",
  teacher: "Mr Mehta",
  period: "Period 4",
  lesson: "Maths, 4-A",
  sections: ["4-A"],
  teacherLeft: false,
};

describe("the cards Rahat raised, in Waiting for you", () => {
  it("asks whoever arranges the cover to call it off, answered in place and marked as Rahat's", () => {
    const [item] = recheckWaitingItems("sunrise", [CARD], TODAY, DEFAULT_TERMS);
    expect(item).toMatchObject({
      key: "recheck:c1",
      what: "Call off Ms Rao's substitution for Period 4, Maths, 4-A on Friday 27 November?",
      detail: "The calendar now closes that day for 4-A. The substitution stands until you call it off.",
      dueOn: "2026-11-27",
      arrivedOn: TODAY,
      href: "/sunrise/cover?on=2026-11-27",
      action: "Call off",
      recheck: { card: "c1", step: "call_off" },
      fromRahat: true,
    });
    expect(answersInPlace(item!)).toBe(true);
  });

  it("offers a cover back once the day is a school day again", () => {
    const [item] = recheckWaitingItems("sunrise", [{ ...CARD, step: "put_back", onDate: TODAY }], TODAY, DEFAULT_TERMS);
    expect(item).toMatchObject({
      what: "Put Ms Rao's substitution for Period 4, Maths, 4-A back today?",
      detail: "That day is a school day again for 4-A, and Mr Mehta is still away.",
      href: "/sunrise/cover",
      action: "Put back",
    });
    // A lesson drawn from several Sections is open again once any of them is, so the line names none of them.
    const [joint] = recheckWaitingItems("sunrise", [{ ...CARD, step: "put_back", onDate: TODAY, sections: ["4-A", "5-A"] }], TODAY, DEFAULT_TERMS);
    expect(joint.detail).toBe("That day is a school day again, and Mr Mehta is still away.");
  });

  it("says Mr Mehta has left the school, not that he is still away, when it offers back a substitute for a lesson of his after his last day", () => {
    const [item] = recheckWaitingItems("sunrise", [{ ...CARD, step: "put_back", onDate: TODAY, teacherLeft: true }], TODAY, DEFAULT_TERMS);
    expect(item!.detail).toBe("That day is a school day again for 4-A, and Mr Mehta has left the school.");
    const [joint] = recheckWaitingItems("sunrise", [{ ...CARD, step: "put_back", onDate: TODAY, sections: ["4-A", "5-A"], teacherLeft: true }], TODAY, DEFAULT_TERMS);
    expect(joint!.detail).toBe("That day is a school day again, and Mr Mehta has left the school.");
  });
});
