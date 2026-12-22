import { describe, expect, it, vi } from "vitest";
import { NO_ANSWER, saveThenOpen } from "./save-form";

describe("a save from a SaveForm", () => {
  it("Mr Arun adds the Transport head: the save runs with his form, then the fee plan opens at the address it answers with", async () => {
    const form = new FormData();
    form.set("name", "Transport");
    const save = vi.fn(async (sent: FormData) => (sent.get("name") === "Transport" ? "/nextgen/fees/plan?saved=1&n=ab12#heads" : "wrong"));
    const open = vi.fn();
    await expect(saveThenOpen(save, form, open)).resolves.toBeNull();
    expect(save).toHaveBeenCalledWith(form);
    expect(open).toHaveBeenCalledWith("/nextgen/fees/plan?saved=1&n=ab12#heads");
  });

  it("a save that never comes back opens nothing and says to reload and look", async () => {
    const open = vi.fn();
    const answer = await saveThenOpen(async () => {
      throw new Error("network");
    }, new FormData(), open);
    expect(answer).toBe(NO_ANSWER);
    expect(open).not.toHaveBeenCalled();
  });
});
