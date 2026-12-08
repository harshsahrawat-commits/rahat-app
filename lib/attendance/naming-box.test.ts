import { describe, expect, it } from "vitest";
import { initialNameBox, nameBoxReducer, nameButtonSaving, removeButtonSaving, type NameBoxAction, type NameBoxState } from "./naming-box";

/**
 * What the "Name a teacher for a day" box on 3-A's class attendance page
 * shows while it works (#1252, items 3 and 4; Harsh, 8 December 2026): each
 * button saves on its own, and an old failure to remove a name goes away once
 * a new name is sent. The reducer is plain code because the Vitest glob never
 * runs a .test.tsx file.
 */

const run = (actions: NameBoxAction[], from: NameBoxState = initialNameBox): NameBoxState => actions.reduce(nameBoxReducer, from);

describe("an old failure to remove a name, on the box's Monday row", () => {
  const failedMonday: NameBoxAction[] = [{ type: "remove-started", day: "2026-12-14" }, { type: "remove-failed", day: "2026-12-14", text: "Couldn't save. Try again." }];

  it("is kept on Monday's row while Mrs Sharma (teacher; Class teacher of 3-A) does nothing else", () => {
    expect(run(failedMonday).removeError).toEqual({ day: "2026-12-14", text: "Couldn't save. Try again." });
  });

  it("is gone the moment Mrs Sharma sends a name for Mr Dev (teacher; Maths, Class 6)", () => {
    expect(run([...failedMonday, { type: "name-started" }]).removeError).toBeNull();
  });

  it("is gone after Mr Dev is named for Wednesday 16 December, which shows its own line", () => {
    const after = run([...failedMonday, { type: "name-started" }, { type: "name-succeeded", text: "Mr Dev is named for Wednesday, 16 December 2026." }]);
    expect(after.removeError).toBeNull();
    expect(after.done).toBe("Mr Dev is named for Wednesday, 16 December 2026.");
  });

  it("is gone when Mrs Sharma cancels the question on that row", () => {
    expect(run([...failedMonday, { type: "remove-cancelled" }]).removeError).toBeNull();
  });
});

describe("while Mrs Sharma names Mr Dev for a day", () => {
  const naming = run([{ type: "name-started" }]);

  it("the Name button says Saving…, and no row's Remove does", () => {
    expect(nameButtonSaving(naming)).toBe(true);
    expect(removeButtonSaving(naming, "2026-12-14")).toBe(false);
    expect(removeButtonSaving(naming, "2026-12-16")).toBe(false);
  });

  it("the Name button is back to Name once the name is saved, or refused", () => {
    expect(nameButtonSaving(run([{ type: "name-succeeded", text: "ok" }], naming))).toBe(false);
    const refused = run([{ type: "name-failed", text: "Name a teacher of this school who is still here that day." }], naming);
    expect(nameButtonSaving(refused)).toBe(false);
    expect(refused.error).toBe("Name a teacher of this school who is still here that day.");
  });
});

describe("while Mrs Sharma takes Mr Dev's name away for Monday 14 December", () => {
  const removing = run([{ type: "remove-started", day: "2026-12-14" }]);

  it("only Monday's Remove says Saving…, and the Name button keeps saying Name", () => {
    expect(removeButtonSaving(removing, "2026-12-14")).toBe(true);
    expect(removeButtonSaving(removing, "2026-12-16")).toBe(false);
    expect(nameButtonSaving(removing)).toBe(false);
  });

  it("Monday's Remove stops saving once the name is gone, and the line says so", () => {
    const gone = run([{ type: "remove-succeeded", day: "2026-12-14", text: "The name for Monday, 14 December 2026 is taken away." }], removing);
    expect(removeButtonSaving(gone, "2026-12-14")).toBe(false);
    expect(gone.removed).toBe("The name for Monday, 14 December 2026 is taken away.");
  });
});

describe("while Mrs Sharma takes Mr Dev's name away for Monday and Ms Iyer's for Wednesday, one after the other", () => {
  const both = run([{ type: "remove-started", day: "2026-12-14" }, { type: "remove-started", day: "2026-12-16" }]);

  it("both rows say Saving… until their own name is gone", () => {
    expect(removeButtonSaving(both, "2026-12-14")).toBe(true);
    expect(removeButtonSaving(both, "2026-12-16")).toBe(true);
  });

  it("Monday's row stops saving when Monday's name is gone, and Wednesday's keeps saving", () => {
    const mondayGone = run([{ type: "remove-succeeded", day: "2026-12-14", text: "gone" }], both);
    expect(removeButtonSaving(mondayGone, "2026-12-14")).toBe(false);
    expect(removeButtonSaving(mondayGone, "2026-12-16")).toBe(true);
  });

  it("Wednesday's row stops saving when Wednesday's name cannot be taken away, with its error on its own row, and Monday's keeps saving", () => {
    const wednesdayFailed = run([{ type: "remove-failed", day: "2026-12-16", text: "Couldn't save. Try again." }], both);
    expect(removeButtonSaving(wednesdayFailed, "2026-12-16")).toBe(false);
    expect(removeButtonSaving(wednesdayFailed, "2026-12-14")).toBe(true);
    expect(wednesdayFailed.removeError).toEqual({ day: "2026-12-16", text: "Couldn't save. Try again." });
  });
});

describe("the lines under the box", () => {
  it("a new name clears the line about the last name taken away, and taking one away clears the line about the last name given", () => {
    const named = run([{ type: "name-started" }, { type: "name-succeeded", text: "Mr Dev is named for Monday, 14 December 2026." }]);
    expect(run([{ type: "remove-started", day: "2026-12-14" }], named).done).toBeNull();
    const gone = run([{ type: "remove-started", day: "2026-12-14" }, { type: "remove-succeeded", day: "2026-12-14", text: "gone" }]);
    expect(run([{ type: "name-started" }], gone).removed).toBeNull();
  });

  it("choosing another teacher or day clears the line that says the last name was given", () => {
    const named = run([{ type: "name-started" }, { type: "name-succeeded", text: "Mr Dev is named for Monday, 14 December 2026." }]);
    expect(run([{ type: "choice-changed" }], named).done).toBeNull();
  });

  it("a badly filled box shows its refusal without saving anything", () => {
    const bad = run([{ type: "name-refused", text: "Choose a teacher and a day." }]);
    expect(bad.error).toBe("Choose a teacher and a day.");
    expect(nameButtonSaving(bad)).toBe(false);
  });
});
