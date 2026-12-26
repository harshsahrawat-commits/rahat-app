import { beforeEach, describe, expect, it, vi } from "vitest";
import { anthropicAdapter } from "@/lib/agent/adapters/anthropic";
import type { Adapter } from "@/lib/agent/adapters";
import { BAR_WORDS } from "@/lib/agent/bar-words";
import { memoryRecords } from "@/lib/agent/records-in-memory";
import type { RunRecords } from "@/lib/agent/records";
import type { SocketDeps } from "@/lib/agent/socket";
import { standInModel, standInRouter, type StandInTurn } from "@/lib/agent/stand-in";
import { readEvents } from "@/lib/agent/wire";

const { mockStaffAsker } = vi.hoisted(() => ({ mockStaffAsker: vi.fn() }));
vi.mock("@/lib/agent/ask", () => ({ staffAsker: mockStaffAsker }));

import { POST } from "./route";

const KEY = "0b7d2c1e-4f5a-4b6c-8d7e-9f0a1b2c3d4e";

/** Records kept in memory, with chat ids shaped as the database's are, since the route takes only those. */
function recordsWithIds() {
  const mem = memoryRecords();
  const alias = new Map<string, string>();
  let n = 0;
  const records: RunRecords = {
    ...mem.records,
    async startChat(owner, chat) {
      const id = await mem.records.startChat(owner, chat);
      const uuid = `${String((n += 1)).padStart(8, "0")}-1111-4111-8111-111111111111`;
      alias.set(uuid, id);
      return id;
    },
    async findChat(owner, chatId) {
      return mem.records.findChat(owner, alias.get(chatId) ?? chatId);
    },
  };
  const uuidOf = (id: string) => [...alias].find(([, real]) => real === id)?.[0] ?? id;
  return { ...mem, records, uuidOf };
}

function signedIn(turns: StandInTurn[], over: { pages?: SocketDeps["pages"]; kind?: "go" | "fact" | "job" } = {}) {
  const mem = recordsWithIds();
  const model = standInModel(turns);
  const adapter: Adapter = { ...anthropicAdapter, model: () => model };
  const asker = { userId: `user-${Math.random()}`, schoolId: "school-dev", side: "staff" as const, staffId: "staff-sunita" };
  mockStaffAsker.mockResolvedValue({
    ok: true,
    asker,
    deps: {
      records: mem.records,
      briefing: async () => ({ cached: "RULES AND SCHOOL", person: "You are answering Mrs Sunita Sharma." }),
      adapterFor: () => adapter,
      router: standInRouter(over.kind ?? "fact").router,
      pages: over.pages,
    },
    tools: [],
  });
  return { mem, model, asker };
}

const req = (body: unknown) =>
  new Request("http://localhost/api/rahat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

async function events(res: Response) {
  const out = [];
  for await (const e of readEvents(res.body!)) out.push(e);
  return out;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("POST /api/rahat", () => {
  it("streams Rahat's answer as lines of events, asked as the member of staff of the school in the address", async () => {
    const { mem, asker } = signedIn([{ text: "Aarav Mehta is absent in 3-A today." }]);
    const res = await POST(req({ school: "dev-school", words: "  Is Aarav here today?  ", requestKey: KEY, place: "/dev-school/your-class" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/x-ndjson; charset=utf-8");
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    const got = await events(res);
    // With the page it was asked on, so "this document" is the one open there.
    expect(mockStaffAsker).toHaveBeenCalledWith("dev-school", "/dev-school/your-class");
    expect(got[0]).toMatchObject({ type: "start", chatId: mem.chats[0].id });
    expect(got.filter((e) => e.type === "text").map((e) => (e as { text: string }).text).join("")).toBe("Aarav Mehta is absent in 3-A today.");
    expect(got.at(-1)).toEqual({ type: "end", outcome: "done", notice: null });
    expect(mem.chats[0]).toMatchObject({ userId: asker.userId, side: "staff", title: "Is Aarav here today?", place: "/dev-school/your-class" });
    expect(mem.runs[0].requestKey).toBe(KEY);
  });

  it("continues the chat the bar is in, and refuses one that is not the person's", async () => {
    const { mem } = signedIn([{ text: "Yes." }]);
    await events(await POST(req({ school: "dev-school", words: "Is Aarav here?", requestKey: KEY })));
    const chatId = mem.uuidOf(mem.chats[0].id);
    const again = await events(await POST(req({ school: "dev-school", words: "And Riya?", requestKey: "1b7d2c1e-4f5a-4b6c-8d7e-9f0a1b2c3d4e", chatId })));
    expect(again[0]).toMatchObject({ type: "start", chatId: mem.chats[0].id });
    expect(mem.chats).toHaveLength(1);

    const stranger = await events(
      await POST(req({ school: "dev-school", words: "And Riya?", requestKey: "2b7d2c1e-4f5a-4b6c-8d7e-9f0a1b2c3d4e", chatId: "3b7d2c1e-4f5a-4b6c-8d7e-9f0a1b2c3d4e" })),
    );
    expect(stranger).toEqual([{ type: "refused", reason: "no_chat" }]);
  });

  it("opens a page Rahat matches itself, with no model run and nothing recorded", async () => {
    const { mem, model } = signedIn([{ text: "unused" }], { kind: "go", pages: async () => ({ href: "/dev-school/notices", title: "Notices" }) });
    const got = await events(await POST(req({ school: "dev-school", words: "open notices", requestKey: KEY })));
    expect(got).toEqual([{ type: "go", href: "/dev-school/notices", title: "Notices" }]);
    expect(model.doStreamCalls).toHaveLength(0);
    expect(mem.runs).toHaveLength(0);
  });

  it("asks Sunita (teacher) \"Which Section?\" and hands her reply \"8-B\" to the page match with the request it answers (#1583)", async () => {
    const asked: [string, string | null | undefined][] = [];
    const links = [
      { href: "/dev-school/sections/s-4a/attendance", title: "4-A register" },
      { href: "/dev-school/sections/s-8b/attendance", title: "8-B register" },
    ];
    const pages: SocketDeps["pages"] = async (words, after) => {
      asked.push([words, after]);
      return after ? links[1] : { ask: "Which Section?", links };
    };
    const { model } = signedIn([{ text: "unused" }], { kind: "go", pages });
    expect(await events(await POST(req({ school: "dev-school", words: "Rahat, open the register.", requestKey: KEY })))).toEqual([{ type: "choice", ask: "Which Section?", links }]);
    const reply = await events(await POST(req({ school: "dev-school", words: "8-B", requestKey: "2b7d2c1e-4f5a-4b6c-8d7e-9f0a1b2c3d4e", after: "Rahat, open the register." })));
    expect(reply).toEqual([{ type: "go", ...links[1] }]);
    expect(asked).toEqual([
      ["Rahat, open the register.", null],
      ["8-B", "Rahat, open the register."],
    ]);
    expect(model.doStreamCalls).toHaveLength(0);
  });

  it("refuses before anything runs: no question, too long, no request key, a chat that is not an id", async () => {
    signedIn([{ text: "unused" }]);
    const bad = [
      { school: "dev-school", words: "   ", requestKey: KEY },
      { school: "dev-school", words: "x".repeat(4001), requestKey: KEY },
      { school: "dev-school", words: "Hi", requestKey: "again" },
      { school: "dev-school", words: "Hi", requestKey: KEY, chatId: "chat-1" },
      { school: "", words: "Hi", requestKey: KEY },
      "not json",
    ];
    for (const body of bad) expect((await POST(req(body))).status).toBe(400);
    expect((await (await POST(req(bad[0]))).json()).error).toBe(BAR_WORDS.refused.empty);
    expect(mockStaffAsker).not.toHaveBeenCalled();
  });

  it("says why when the person may not ask here: signed out, not on this school's staff, or the school not answering", async () => {
    const cases = [
      ["sign_in", 401, BAR_WORDS.signIn],
      ["not_staff", 403, BAR_WORDS.notYours],
      ["try_again", 502, BAR_WORDS.unreachable],
    ] as const;
    for (const [refusal, status, words] of cases) {
      mockStaffAsker.mockResolvedValueOnce({ ok: false, refusal });
      const res = await POST(req({ school: "other-school", words: "Hi", requestKey: KEY }));
      expect(res.status).toBe(status);
      expect(await res.json()).toEqual({ ok: false, error: words });
    }
  });

  it("stops a person asking more than 20 questions in a minute", async () => {
    signedIn([{ text: "Yes." }]);
    for (let i = 0; i < 20; i++) {
      const res = await POST(req({ school: "dev-school", words: `Question ${i}`, requestKey: `${i.toString().padStart(8, "0")}-4f5a-4b6c-8d7e-9f0a1b2c3d4e` }));
      expect(res.status).toBe(200);
      await events(res);
    }
    const res = await POST(req({ school: "dev-school", words: "One more", requestKey: KEY }));
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBeTruthy();
  });
});
