// Rahat's reading of a Fit my school request, with a stand-in for the bar's agent (docs/fit-my-school.md).

import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { hasDoingLine } from "@/lib/agent/doing";
import type { AskInput, SocketDeps, SocketEvent } from "@/lib/agent/socket";
import type { ShownCard } from "@/lib/agent/cards";
import { schoolSetUpTools, staffTools, type AnyRahatTool, type StaffToolContext } from "@/lib/agent/tools";
import { FIT_RULE_TOOL, fitNote, fitTools, readingKey, runReading, type ReadingWho } from "./reading";

const tool = (name: string, does: "read" | "draft" | "go"): AnyRahatTool => ({
  name,
  does,
  description: name,
  input: z.object({}),
  run: async () => ({ output: null, line: name }),
});

const ADMIN = { userId: "user-rao", schoolId: "school-dev", side: "staff" as const, staffId: "staff-rao" };
const DEPS = { records: {}, briefing: async () => ({}), adapterFor: () => ({}), skills: { shelf: async () => [] }, pages: async () => null, setAtOnce: async () => null } as unknown as SocketDeps;
const WHO: ReadingWho = {
  asker: ADMIN,
  deps: DEPS,
  tools: [tool("school_staff", "read"), tool("change_ability", "draft"), tool("add_to_diary", "draft"), tool("write_notice", "draft"), tool("go_to", "go")],
  setUp: new Set(["school_staff", "change_ability"]),
};
const REQUEST = { id: "req-1", words: "Mr Amit Kumar should see 5-A's marks from 9 December", updatedAt: "2026-12-09T08:30:00Z", teamWords: null };

const card = (id: string, state: ShownCard["state"] = "waiting"): ShownCard => ({
  id,
  runId: "run-1",
  tool: "give_ability",
  title: "Mr Amit Kumar sees 5-A's published marks",
  proposal: {},
  final: null,
  edited: false,
  cannotUndo: false,
  state,
  failed: null,
  expiresAt: "2026-12-16T08:30:00Z",
  change: null,
});

/** A stand-in for the bar's agent: records what it was asked with, and answers with the events given (after calling any tool named). */
function standIn(events: SocketEvent[], call?: { tool: string; input: unknown }) {
  const asked: { input: AskInput | null; deps: SocketDeps | null } = { input: null, deps: null };
  async function* run(input: AskInput, deps: SocketDeps): AsyncGenerator<SocketEvent> {
    asked.input = input;
    asked.deps = deps;
    if (call) await input.tools!.find((t) => t.name === call.tool)!.run(call.input, undefined);
    for (const e of events) yield e;
  }
  return { run, asked };
}

describe("Rahat's reading of a Fit my school request", () => {
  it("Mrs Rao's (admin) request for Mr Amit Kumar (teacher) comes back as his card with Rahat's words, from the bar's own agent working ahead of her: no skill, no page, nothing carried out at once (D-0012)", async () => {
    const { run, asked } = standIn([
      { type: "start", chatId: "chat-1", runId: "run-1" },
      { type: "text", text: "Mr Amit Kumar (teacher; 7-A) can also see 5-A's published marks, " },
      { type: "card", card: card("card-1") },
      { type: "text", text: "from 9 December 2026, with no end date." },
      { type: "end", outcome: "done", notice: null },
    ]);
    const reading = await runReading(WHO, REQUEST, run);
    expect(reading).toEqual({
      runId: "run-1",
      cards: ["card-1"],
      rule: null,
      words: "Mr Amit Kumar (teacher; 7-A) can also see 5-A's published marks, from 9 December 2026, with no end date.",
    });
    expect(asked.input).toMatchObject({ asker: ADMIN, words: REQUEST.words, chatId: null, place: null, requestKey: readingKey("req-1", REQUEST.updatedAt) });
    expect(asked.input?.ahead).toMatchObject({ title: `Fit my school: ${REQUEST.words}`, startedBy: "on_arrival" });
    // Every read, School set-up's changes and the rule tool; no other change and no page.
    expect(asked.input?.tools?.map((t) => t.name)).toEqual(["school_staff", "change_ability", FIT_RULE_TOOL]);
    expect(asked.deps?.skills).toBeUndefined();
    expect(asked.deps?.pages).toBeUndefined();
    expect(asked.deps?.setAtOnce).toBeUndefined();
    expect(asked.deps?.records).toBe(DEPS.records);
  });

  it("a request for 5-A's unpublished marks names the rule and keeps no card, so it shows Not possible (the plan's check 5)", async () => {
    const { run } = standIn(
      [
        { type: "start", chatId: "chat-1", runId: "run-2" },
        { type: "card", card: card("card-2") },
        { type: "text", text: "Published marks can be seen instead." },
        { type: "end", outcome: "done", notice: null },
      ],
      { tool: FIT_RULE_TOOL, input: { rule: "unpublished_marks" } },
    );
    expect(await runReading(WHO, REQUEST, run)).toEqual({ runId: "run-2", cards: [], rule: "unpublished_marks", words: "Published marks can be seen instead." });
  });

  it("a request Rahat cannot carry out, such as Mr Amit Kumar taking 5-A's attendance register every morning, keeps no card and no rule, so it stays Sent for the Rahat team (the plan's check 6)", async () => {
    const { run } = standIn([
      { type: "start", chatId: "chat-1", runId: "run-3" },
      { type: "text", text: "This goes to the Rahat team, who answer by the next morning." },
      { type: "end", outcome: "done", notice: null },
    ]);
    expect(await runReading(WHO, REQUEST, run)).toEqual({ runId: "run-3", cards: [], rule: null, words: "This goes to the Rahat team, who answer by the next morning." });
  });

  it("a reading that does not finish keeps nothing and names its run, so the cards it proposed can be let go", async () => {
    for (const end of [
      { type: "end", outcome: "failed", notice: "Rahat can't answer that just now." },
      { type: "end", outcome: "unavailable", notice: "Rahat can't answer that just now." },
      { type: "end", outcome: "stopped", notice: "Stopped." },
    ] as SocketEvent[]) {
      const { run } = standIn([{ type: "start", chatId: "chat-1", runId: "run-4" }, { type: "card", card: card("card-4") }, end]);
      expect(await runReading(WHO, REQUEST, run)).toEqual({ unfinished: true, runId: "run-4" });
    }
    // The model's call breaking off after a card was proposed.
    const breaking = async function* (): AsyncGenerator<SocketEvent> {
      yield { type: "start", chatId: "chat-1", runId: "run-6" };
      yield { type: "card", card: card("card-6") };
      throw new Error("the connection was reset");
    };
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await runReading(WHO, REQUEST, breaking)).toEqual({ unfinished: true, runId: "run-6" });
    quiet.mockRestore();
    // A second press while the first reading runs starts nothing.
    const { run } = standIn([{ type: "refused", reason: "duplicate" }]);
    expect(await runReading(WHO, REQUEST, run)).toEqual({ unfinished: true, runId: null });
  });

  it("keeps at most five waiting cards, each once", async () => {
    const events: SocketEvent[] = [{ type: "start", chatId: "chat-1", runId: "run-5" }];
    for (let i = 1; i <= 7; i += 1) events.push({ type: "card", card: card(`card-${i}`) });
    events.push({ type: "card", card: card("card-1") }, { type: "card", card: card("card-done", "done") }, { type: "text", text: "Seven changes." }, { type: "end", outcome: "done", notice: null });
    const { run } = standIn(events);
    expect(await runReading(WHO, REQUEST, run)).toMatchObject({ cards: ["card-1", "card-2", "card-3", "card-4", "card-5"] });
  });

  it("one request as it stands gets one reading, and a new one once the Rahat team asks Rahat to prepare it, with the team's words", () => {
    expect(readingKey("req-1", "2026-12-09T08:30:00Z")).toBe(readingKey("req-1", "2026-12-09T08:30:00.000Z"));
    expect(readingKey("req-1", "2026-12-10T02:00:00Z")).not.toBe(readingKey("req-1", "2026-12-09T08:30:00Z"));
    expect(readingKey("req-2", "2026-12-09T08:30:00Z")).not.toBe(readingKey("req-1", "2026-12-09T08:30:00Z"));
    expect(fitNote(null)).not.toMatch(/Rahat team looked/);
    expect(fitNote("Give him marks.see_published for 5-A from 1 January.")).toMatch(/Give him marks\.see_published for 5-A from 1 January\./);
    expect(fitNote(null)).toMatch(/attendance register/);
  });

  it("with the admin's real tools, the reading proposes only School set-up's changes, such as giving Mr Amit Kumar an ability, and reads everything she may read", () => {
    const ctx = { db: {}, userId: "u", schoolId: "s", slug: "dev-school", today: "2026-12-09", who: { admin: true, codes: [] }, sections: async () => [] } as unknown as StaffToolContext;
    const all = staffTools(ctx);
    const setUp = new Set(schoolSetUpTools(ctx).map((t) => t.name));
    const offered = fitTools(all, setUp, () => {});
    const drafts = offered.filter((t) => t.does === "draft").map((t) => t.name);
    expect(drafts).toContain("change_ability");
    expect(drafts).toContain("change_class_teacher");
    // A house, a club or a team is set up; the points a house earns are not.
    expect(drafts).toContain("change_house_club_team");
    expect(drafts).not.toContain("give_house_points");
    for (const name of drafts) expect(setUp.has(name), name).toBe(true);
    expect(drafts).not.toContain("add_to_diary");
    expect(offered.some((t) => t.does === "go")).toBe(false);
    expect(offered.filter((t) => t.does === "read").length).toBe(all.filter((t) => t.does === "read").length + 1);
  });

  it("the rule tool shows its own line while Rahat works", () => {
    expect(hasDoingLine(FIT_RULE_TOOL)).toBe(true);
  });
});
