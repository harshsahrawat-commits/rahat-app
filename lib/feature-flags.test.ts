import { describe, expect, it } from "vitest";
import { phoneSignInEnabled } from "./feature-flags";

describe("phoneSignInEnabled", () => {
  it("is off unless the variable says exactly on", () => {
    expect(phoneSignInEnabled({})).toBe(false);
    for (const value of ["", "off", "false", "0", "true", "1", "yes", "enabled"]) {
      expect(phoneSignInEnabled({ PHONE_SIGN_IN: value }), value).toBe(false);
    }
  });

  it("is on for on, however it was typed", () => {
    for (const value of ["on", "ON", " on "]) {
      expect(phoneSignInEnabled({ PHONE_SIGN_IN: value }), value).toBe(true);
    }
  });
});
