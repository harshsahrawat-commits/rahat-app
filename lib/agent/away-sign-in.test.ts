import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { encodeMarker, REMEMBER_SECONDS } from "@/lib/supabase/session-cookies";
import { noteRememberedDevice } from "./away-sign-in";
import type { ServerSupabase } from "./tools/context";

const NOW = new Date("2026-11-06T02:00:00Z");
const seconds = Math.floor(NOW.getTime() / 1000);
const remembered = encodeMarker({ remembered: true, issuedAt: seconds - 86_400 });

const db = (answer: { data?: unknown; error?: { code: string; message: string } | null }) =>
  createMockSupabase({ user: { id: "user-gupta" }, responses: { "rpc.rahat_note_remembered_sign_in": { data: answer.data ?? null, error: answer.error ?? null } } });
const rpcCalls = (m: ReturnType<typeof createMockSupabase>) => m.calls.filter((c) => c.method === "rpc").map((c) => c.table);

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("recording a remembered device on the person's visit", () => {
  it("asks the database to record this session when the device is remembered", async () => {
    const m = db({ data: true });
    expect(await noteRememberedDevice(m as unknown as ServerSupabase, remembered, NOW)).toBe("recorded");
    expect(rpcCalls(m)).toEqual(["rpc.rahat_note_remembered_sign_in"]);
  });

  it("asks nothing for a device that is not remembered, has no marker, or is past its 90 days", async () => {
    for (const marker of [encodeMarker({ remembered: false, issuedAt: seconds - 60 }), undefined, "nonsense", encodeMarker({ remembered: true, issuedAt: seconds - REMEMBER_SECONDS - 1 })]) {
      const m = db({ data: true });
      expect(await noteRememberedDevice(m as unknown as ServerSupabase, marker, NOW)).toBe("not_remembered");
      expect(rpcCalls(m)).toEqual([]);
    }
  });

  it("says when the database would not record it, or failed, without throwing", async () => {
    expect(await noteRememberedDevice(db({ data: false }) as unknown as ServerSupabase, remembered, NOW)).toBe("refused");
    expect(await noteRememberedDevice(db({ error: { code: "42501", message: "permission denied" } }) as unknown as ServerSupabase, remembered, NOW)).toBe("failed");
  });
});
