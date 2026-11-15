import { describe, expect, it } from "vitest";
import { addSpoken, BAR_VOICE_WORDS, BAR_WORDS, endsHold, keyName, MAX_WORDS, opensBar } from "./bar-words";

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
    const all = JSON.stringify(BAR_WORDS) + BAR_WORDS.opening("Notices") + JSON.stringify(BAR_VOICE_WORDS) + BAR_VOICE_WORDS.holding("⌘K") + BAR_VOICE_WORDS.allowThenHold("⌘K");
    expect(all).not.toMatch(/\b(agent|assistant|bot|AI|chatbot)\b/i);
    expect(BAR_WORDS.box).toBe("Ask Rahat about your classes, your children or the school");
  });

  it("never ask a parent about their classes, since a parent has none", () => {
    expect(BAR_WORDS.parentBox).toBe("Ask Rahat about your children or the school");
    expect(BAR_WORDS.parentBox).not.toMatch(/class/i);
  });
});

describe("speaking to the bar", () => {
  it("ends a hold of the bar's key when the K or the key held with it is let go", () => {
    expect(endsHold({ key: "k" }, true)).toBe(true);
    expect(endsHold({ key: "K" }, false)).toBe(true);
    // A Mac sends no K let go while ⌘ is held, so letting go of ⌘ ends it.
    expect(endsHold({ key: "Meta" }, true)).toBe(true);
    expect(endsHold({ key: "Control" }, false)).toBe(true);
    expect(endsHold({ key: "Control" }, true)).toBe(false);
    expect(endsHold({ key: "Meta" }, false)).toBe(false);
    expect(endsHold({ key: "j" }, true)).toBe(false);
  });

  it("adds spoken words after what is already in the field, a space between, as long as the field takes", () => {
    expect(addSpoken("", "How many children were absent today?")).toBe("How many children were absent today?");
    expect(addSpoken("Open", "  8-B's   register ")).toBe("Open 8-B's register");
    expect(addSpoken("Write a notice ", "for Friday")).toBe("Write a notice for Friday");
    expect(addSpoken("Open marks", "   ")).toBe("Open marks");
    expect(addSpoken("a".repeat(MAX_WORDS - 2), "bcd")).toHaveLength(MAX_WORDS);
    expect(addSpoken("abc", "def", 5)).toBe("abc d");
    // The question just sent, all selected: spoken words take its place, as typing would.
    expect(addSpoken("How many were absent?", "Open 8-B's register", MAX_WORDS, true)).toBe("Open 8-B's register");
    expect(addSpoken("How many were absent?", "  ", MAX_WORDS, true)).toBe("How many were absent?");
  });
});
