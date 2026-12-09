import { describe, expect, it } from "vitest";
import { SIGN_IN_COPY } from "@/components/auth/sign-in-flow";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { AWAY_SWITCH_COPY as COPY, awayStatus, mayTurnOn, readAwaySwitch } from "./away-switch";
import type { ServerSupabase } from "./tools/context";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const NOW = new Date("2026-11-05T09:00:00.000Z"); // 2:30 pm in India
const NOW_S = Math.floor(NOW.getTime() / 1000);

function db(answer: { data?: unknown; error?: unknown }) {
  return createMockSupabase({ user: { id: "user-sharma" }, responses: { "rpc.rahat_away_state": answer } });
}

describe("the 'while I'm gone' switch on My details", () => {
  it("reads the person's own switch at the school, and nothing for someone not on its staff", async () => {
    const on = db({ data: [{ on_since: "2026-11-05T03:40:00+00:00", this_device: true }], error: null });
    expect(await readAwaySwitch(on as unknown as ServerSupabase, SCHOOL)).toEqual({ on: true, onSince: "2026-11-05T03:40:00+00:00", thisDevice: true });
    expect(on.callsFor("rpc.rahat_away_state")[0]!.args).toEqual([{ s: SCHOOL }]);
    expect(await readAwaySwitch(db({ data: [{ on_since: null, this_device: false }], error: null }) as unknown as ServerSupabase, SCHOOL)).toEqual({
      on: false,
      onSince: null,
      thisDevice: false,
    });
    expect(await readAwaySwitch(db({ data: [], error: null }) as unknown as ServerSupabase, SCHOOL)).toBeNull();
    await expect(readAwaySwitch(db({ data: null, error: { code: "08006", message: "down" } }) as unknown as ServerSupabase, SCHOOL)).rejects.toThrow();
  });

  it("offers the switch on a remembered device, even before the visit has recorded it, and never on another", () => {
    const off = { on: false, onSince: null, thisDevice: false };
    expect(mayTurnOn({ ...off, thisDevice: true }, undefined, NOW)).toBe(true);
    expect(mayTurnOn(off, `r.${NOW_S - 3600}`, NOW)).toBe(true);
    expect(mayTurnOn(off, `s.${NOW_S - 3600}`, NOW)).toBe(false);
    expect(mayTurnOn(off, `r.${NOW_S - 91 * 86_400}`, NOW)).toBe(false);
    expect(mayTurnOn(off, undefined, NOW)).toBe(false);
  });

  it("says since when it is on, in India's time, or that it is off", () => {
    expect(awayStatus({ on: true, onSince: "2026-11-05T03:40:00+00:00", thisDevice: true }, NOW)).toBe("On since today at 9:10 am.");
    expect(awayStatus({ on: true, onSince: "2026-11-04T12:00:00+00:00", thisDevice: true }, NOW)).toBe("On since yesterday at 5:30 pm.");
    expect(awayStatus({ on: true, onSince: "2026-11-01T04:30:00+00:00", thisDevice: false }, NOW)).toBe("On since 1 November at 10:00 am.");
    expect(awayStatus({ on: false, onSince: null, thisDevice: true }, NOW)).toBe(COPY.off);
  });
});

describe("the sentences on My details that name the sign-in tick box", () => {
  it("tell a teacher to tick the box by the same name the sign-in page shows, today 'Remember device'", () => {
    for (const line of [COPY.needsDevice, COPY.endsItself]) {
      expect(line).toContain(`"${SIGN_IN_COPY.remember}"`);
    }
  });
});
