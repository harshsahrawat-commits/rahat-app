import { describe, expect, it } from "vitest";
import { BAR_WORDS, keyName, opensBar } from "./bar-words";

const press = (over: Partial<{ key: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean }>) => ({
  key: "k",
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  ...over,
});

describe("the key that opens the Rahat bar", () => {
  it("is ⌘K on a Mac, and Ctrl+K is left to the Mac's own text fields", () => {
    expect(opensBar(press({ metaKey: true }), true)).toBe(true);
    expect(opensBar(press({ key: "K", metaKey: true }), true)).toBe(true);
    expect(opensBar(press({ ctrlKey: true }), true)).toBe(false);
    expect(keyName(true)).toBe("⌘K");
  });

  it("is Ctrl+K elsewhere", () => {
    expect(opensBar(press({ ctrlKey: true }), false)).toBe(true);
    expect(opensBar(press({ metaKey: true }), false)).toBe(false);
    expect(keyName(false)).toBe("Ctrl K");
  });

  it("is not K alone, nor with Shift or Alt, nor another letter", () => {
    expect(opensBar(press({}), true)).toBe(false);
    expect(opensBar(press({ metaKey: true, shiftKey: true }), true)).toBe(false);
    expect(opensBar(press({ ctrlKey: true, altKey: true }), false)).toBe(false);
    expect(opensBar(press({ key: "j", ctrlKey: true }), false)).toBe(false);
  });
});

describe("the bar's words", () => {
  it("call Rahat by its name, never an agent, an assistant, a bot or AI", () => {
    const all = JSON.stringify(BAR_WORDS) + BAR_WORDS.opening("Notices");
    expect(all).not.toMatch(/\b(agent|assistant|bot|AI|chatbot)\b/i);
    expect(BAR_WORDS.box).toBe("Ask Rahat about your classes, your children or the school");
  });

  it("never ask a parent about their classes, since a parent has none", () => {
    expect(BAR_WORDS.parentBox).toBe("Ask Rahat about your children or the school");
    expect(BAR_WORDS.parentBox).not.toMatch(/class/i);
  });
});
