import { describe, expect, it } from "vitest";
import type { ShownCard } from "@/lib/agent/cards";
import { bellCount, inBell, whenWords } from "./items";
import { RAHAT_CARD_ITEM_COPY, rahatCardItem } from "./rahat-card-items";

const card = (over: Partial<ShownCard> = {}): ShownCard => ({
  id: "card-1",
  runId: "run-1",
  tool: "add_to_diary",
  title: "Add to your diary",
  proposal: { words: "Call Aarav's mother", dueOn: "2026-11-06" },
  final: null,
  edited: false,
  cannotUndo: false,
  state: "waiting",
  failed: null,
  expiresAt: "2026-11-11T02:42:00Z",
  change: null,
  ...over,
});

describe("rahatCardItem", () => {
  it("is a card Rahat proposed, tagged From Rahat, in the card's own words, opening Your chats", () => {
    const item = rahatCardItem("dev-school", { card: card(), createdAt: "2026-11-04T18:40:00Z" });
    expect(item).toEqual({
      key: "rahat-card:card-1",
      what: "Add to your diary: Call Aarav's mother",
      detail: "A promise, due Friday, 6 November 2026",
      dueOn: null,
      // 18:40 UTC is past midnight in India.
      arrivedOn: "2026-11-05",
      arrived: "Proposed",
      urgent: false,
      href: "/dev-school/chats",
      action: RAHAT_CARD_ITEM_COPY.action,
      fromRahat: true,
    });
  });

  it("says a card Rahat prepared while the person was away was prepared then", () => {
    const item = rahatCardItem("dev-school", { card: card({ awayAt: "2026-11-04T03:30:00Z" }), createdAt: "2026-11-04T03:31:00Z" });
    expect(item.arrived).toBe("Prepared while you were away");
    expect(whenWords(item, "2026-11-04")).toBe("Prepared while you were away today");
  });

  it("counts in the bell from the day it was proposed, and says how long it has waited", () => {
    const item = rahatCardItem("dev-school", { card: card(), createdAt: "2026-11-04T04:00:00Z" });
    expect(inBell(item, "2026-11-04")).toBe(true);
    expect(bellCount([item], "2026-11-04")).toBe(1);
    expect(whenWords(item, "2026-11-04")).toBe("Proposed today");
    expect(whenWords(item, "2026-11-06")).toBe("Proposed 2 days ago");
  });

  it("shows only the card's name for a change Rahat no longer has, or a proposal that does not fit it", () => {
    const unknown = rahatCardItem("dev-school", { card: card({ tool: "gone_tool" }), createdAt: "2026-11-04T04:00:00Z" });
    expect(unknown.what).toBe("Add to your diary");
    expect(unknown.detail).toBeNull();
    const odd = rahatCardItem("dev-school", { card: card({ proposal: { words: "" } }), createdAt: "2026-11-04T04:00:00Z" });
    expect(odd.what).toBe("Add to your diary");
  });

  it("keeps a long first line to one short line", () => {
    const item = rahatCardItem("dev-school", { card: card({ proposal: { words: "a".repeat(300), dueOn: null } }), createdAt: "2026-11-04T04:00:00Z" });
    expect(item.what.length).toBeLessThanOrEqual("Add to your diary: ".length + 120);
    expect(item.what.endsWith("…")).toBe(true);
    expect(item.detail).toBe("A note, with no day it is due");
  });
});
