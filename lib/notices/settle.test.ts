import { describe, expect, it, vi } from "vitest";
import type { Asker } from "@/lib/jev/system-one";
import type { NoticeForLevel } from "./level";
import { settleNoticeLevel, type SettleDeps } from "./settle";

const NOTICE: NoticeForLevel = {
  title: "School closed tomorrow",
  text: "Because of the heavy rain warning, the school will stay closed tomorrow.",
  sender: "Meera Iyer",
  audience: "Parents of the whole school",
  sentOn: "2026-11-03",
  dueOn: null,
  senderUrgent: false,
  asksReply: false,
};

const SAYS_CLOSED: Asker = {
  ask: async () => ({
    model: "jev-1.14.0",
    requestId: null,
    answers: {
      asks_action: { type: "noul", noul: 0.1 },
      act_soon: { type: "noul", noul: 0.2 },
      day_changes: { type: "noul", noul: 0.95 },
      health_or_safety: { type: "noul", noul: 0.05 },
    },
  }),
};

function deps(over: Partial<SettleDeps> = {}): SettleDeps & { record: ReturnType<typeof vi.fn>; read: ReturnType<typeof vi.fn> } {
  return {
    asker: SAYS_CLOSED,
    read: vi.fn(async () => NOTICE),
    record: vi.fn(async () => null),
    ...over,
  } as SettleDeps & { record: ReturnType<typeof vi.fn>; read: ReturnType<typeof vi.fn> };
}

describe("settleNoticeLevel", () => {
  it("records JEV's level for the notice it read", async () => {
    const d = deps();
    expect(await settleNoticeLevel(d, "n1")).toBe("jev");
    expect(d.read).toHaveBeenCalledWith("n1");
    expect(d.record).toHaveBeenCalledWith("n1", expect.objectContaining({ level: "urgent", by: "jev", model: "jev-1.14.0", fellBack: false }));
  });

  it("does nothing without a JEV key: the sender's level stands, and the notice is not even read", async () => {
    const d = deps({ asker: null });
    expect(await settleNoticeLevel(d, "n1")).toBe("sender");
    expect(d.read).not.toHaveBeenCalled();
    expect(d.record).not.toHaveBeenCalled();
  });

  it("records nothing when JEV cannot answer", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const d = deps({ asker: { ask: async () => Promise.reject(new Error("timed out")) } });
    expect(await settleNoticeLevel(d, "n1")).toBe("sender");
    expect(d.record).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it("leaves the sender's level when the notice cannot be read, and says so without its words", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await settleNoticeLevel(deps({ read: async () => null }), "n1")).toBe("unread");
    expect(await settleNoticeLevel(deps({ read: async () => Promise.reject(new Error("42501")) }), "n1")).toBe("unread");
    expect(JSON.stringify(error.mock.calls)).not.toContain("heavy rain");
    error.mockRestore();
  });

  it("never throws when recording fails, and reports it", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await settleNoticeLevel(deps({ record: async () => "that notice's level is already settled" }), "n1")).toBe("unrecorded");
    expect(await settleNoticeLevel(deps({ record: async () => Promise.reject(new Error("network")) }), "n1")).toBe("unrecorded");
    expect(error).toHaveBeenCalledTimes(2);
    error.mockRestore();
  });
});
