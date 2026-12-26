import { describe, expect, it } from "vitest";
import { NO_BOX, opened, saving, wrote } from "./one-box";

// Each save on Board registration loads the page afresh, which would drop the
// words in any other box that is open. So one box is open at a time, and one
// with words of the person's own is never closed by opening another.

const ROHANS_NOTE = "ask-rohan-father_name";
const DEVS_NUMBER = "apaar-dev";

describe("Mrs Iyer (office; admits children) has one box open at a time on Board registration", () => {
  it("her note to Rohan's family is not lost when she presses Add for Dev: it stays open, and she is told to finish it first", () => {
    const writing = wrote(opened(NO_BOX, ROHANS_NOTE), true);
    const pressed = opened(writing, DEVS_NUMBER);
    expect(pressed).toMatchObject({ open: ROHANS_NOTE, typed: true, finishFirst: 1 });
    // Pressing again brings her back to it again.
    expect(opened(pressed, DEVS_NUMBER)).toMatchObject({ open: ROHANS_NOTE, finishFirst: 2 });
  });

  it("a box she only opened closes by itself when she opens another", () => {
    expect(opened(opened(NO_BOX, ROHANS_NOTE), DEVS_NUMBER)).toEqual({ open: DEVS_NUMBER, typed: false, saving: false, finishFirst: 0 });
  });

  it("once she takes her words out again, or cancels, the next box opens", () => {
    const writing = wrote(opened(NO_BOX, ROHANS_NOTE), true);
    expect(opened(wrote(writing, false), DEVS_NUMBER).open).toBe(DEVS_NUMBER);
    expect(opened(NO_BOX, DEVS_NUMBER).open).toBe(DEVS_NUMBER);
  });

  it("once her save is refused, 'Save or cancel this first.' is gone, so that the box can say why; it stays open, and another button tells her again", () => {
    const cleared = wrote(opened(NO_BOX, DEVS_NUMBER), true);
    const pressed = opened(cleared, ROHANS_NOTE);
    expect(saving(pressed, false)).toEqual({ open: DEVS_NUMBER, typed: true, saving: false, finishFirst: 0 });
    expect(opened(saving(pressed, false), ROHANS_NOTE)).toMatchObject({ open: DEVS_NUMBER, finishFirst: 1 });
  });

  it("while a save is on its way no other box opens, since the page is about to load again", () => {
    const sending = saving(opened(NO_BOX, ROHANS_NOTE), true);
    expect(opened(sending, DEVS_NUMBER)).toEqual(sending);
    expect(opened(saving(sending, false), DEVS_NUMBER).open).toBe(DEVS_NUMBER);
  });
});
