import { expect, it, vi } from "vitest";
import { askForPassword } from "./pdf-password";

it("a locked PDF is asked about once: pressing Cancel ends the question, and nothing is tried", () => {
  const ask = vi.fn(() => null);
  const open = vi.fn();
  const giveUp = vi.fn();
  askForPassword(ask, "Its password?", { open, giveUp });
  expect(ask).toHaveBeenCalledTimes(1);
  expect(open).not.toHaveBeenCalled();
  expect(giveUp).toHaveBeenCalledTimes(1);
});

it("a password typed for a locked PDF is the one tried", () => {
  const open = vi.fn();
  const giveUp = vi.fn();
  askForPassword(() => "sports", "Its password?", { open, giveUp });
  expect(open).toHaveBeenCalledWith("sports");
  expect(giveUp).not.toHaveBeenCalled();
});
