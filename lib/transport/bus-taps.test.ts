import { describe, expect, it } from "vitest";
import type { KeptTap } from "./bus-day";
import { ACCOUNT_HEADER, forgetRefused, isSamePress, keepTap, oneRound, readTaps, settleTaps, TAPS_AT_ONCE, tapStore, toSend } from "./bus-taps";

// Kavita (marshal of Bus 4) taps at a stop with no signal (docs/transport.md,
// "The marshal's page"): nothing she taps may be lost, sent as somebody
// else's, or saved with the time of a phone whose clock is wrong.

const phone = () => {
  const held = new Map<string, string>();
  return { held, storage: () => ({ getItem: (k: string) => held.get(k) ?? null, setItem: (k: string, v: string) => void held.set(k, v), removeItem: (k: string) => void held.delete(k) }) };
};
const tap = (id: string, over: Partial<KeptTap> = {}): KeptTap => ({ id, route: "r1", trip: "to_home", day: "2027-01-04", what: "on", who: "aarav", madeAt: 1_000_000, ...over });

describe("the marshal's taps while there is no signal", () => {
  it("are still on the phone after the page was closed and opened again, in the order they were made", () => {
    const { storage } = phone();
    const store = tapStore("school", "kavita", storage);
    keepTap(store, tap("a"));
    keepTap(store, tap("b", { what: "off" }));
    expect(tapStore("school", "kavita", storage).read().taps.map((t) => t.id)).toEqual(["a", "b"]);
  });

  it("are nobody else's: another marshal on the same phone, or the same one at another school, has none of them", () => {
    const { storage } = phone();
    keepTap(tapStore("school", "kavita", storage), tap("a"));
    expect(tapStore("school", "lata", storage).read().taps).toEqual([]);
    expect(tapStore("other", "kavita", storage).read().taps).toEqual([]);
  });

  it("leave the phone when Rahat has answered, and those made meanwhile stay", () => {
    const { held, storage } = phone();
    const store = tapStore("school", "kavita", storage);
    keepTap(store, tap("a"));
    keepTap(store, tap("b"));
    settleTaps(store, [{ tap: "a", done: true, answer: "saved" }]);
    expect(store.read()).toEqual({ taps: [tap("b")], refused: [] });
    settleTaps(store, [{ tap: "b", done: true, answer: "already" }]);
    expect(held.size).toBe(0);
  });

  it("a tap Rahat refused is not sent again and is shown until she has read it", () => {
    const store = tapStore("school", "kavita", phone().storage);
    keepTap(store, tap("a"));
    settleTaps(store, [{ tap: "a", done: false, answer: "bus_tap_finished" }]);
    expect(store.read()).toEqual({ taps: [], refused: [{ tap: tap("a"), answer: "bus_tap_finished" }] });
    forgetRefused(store, "a");
    expect(store.read()).toEqual({ taps: [], refused: [] });
  });

  it("a phone that keeps nothing still holds them while the page is open", () => {
    const full = () => ({ getItem: () => null, removeItem: () => {}, setItem: () => { throw new Error("no space left"); } });
    const store = tapStore("school", "kavita", full);
    keepTap(store, tap("a"));
    keepTap(store, tap("b"));
    expect(store.read().taps).toHaveLength(2);
    const none = tapStore("school", "kavita", () => { throw new Error("storage is switched off"); });
    keepTap(none, tap("a"));
    expect(none.read().taps).toHaveLength(1);
  });

  it("something unreadable on the phone counts as nothing kept, never as a broken page", () => {
    const { held, storage } = phone();
    held.set("rahat-bus-taps school kavita", "{half a");
    expect(tapStore("school", "kavita", storage).read()).toEqual({ taps: [], refused: [] });
    held.set("rahat-bus-taps school kavita", '{"taps":3}');
    expect(tapStore("school", "kavita", storage).read()).toEqual({ taps: [], refused: [] });
  });
});

describe("the marshal's taps as they are sent", () => {
  it("say how many seconds ago each was, never the phone's own time", () => {
    const { taps } = toSend([tap("a")], 1_000_000 + 95_400);
    expect(taps).toEqual([{ id: "a", route: "r1", trip: "to_home", day: "2027-01-04", what: "on", who: "aarav", ago: 95 }]);
    expect(readTaps(toSend([tap("a")], 900_000))![0]!.ago).toBe(0); // the phone's clock was set back since
  });

  // Kavita hands Diya over at 2:34 with no signal; at 2:40 the signal is back and the taps go.
  const at = (clock: string) => Date.parse(`2027-01-04T${clock}:00+05:30`);
  const HOUR = 3_600_000;
  /** How many minutes ago Rahat takes a tap to be that was made at `made` and sent at 2:40, with the phone's clock wrong by `then` at the tap and by `now` when it goes. */
  const minutesAgo = ({ made, then, now, heard = "14:10", wrongWhenHeard = then }: { made: string; then: number; now: number; heard?: string; wrongWhenHeard?: number }) => {
    const kept = tap("a", { madeAt: at(made) + then, heard: { at: at(heard), ahead: -wrongWhenHeard } });
    return (readTaps(toSend([kept], at("14:40") + now), at("14:40"))![0]!.ago as number) / 60;
  };

  it("keep the right time when the phone's clock is an hour wrong, and when it was put right before they went", () => {
    for (const wrong of [-HOUR, HOUR]) {
      expect(minutesAgo({ made: "14:34", then: wrong, now: wrong })).toBe(6);
      expect(minutesAgo({ made: "14:34", then: wrong, now: 0 })).toBe(6);
    }
  });

  it("keep the right time when the clock was put right after Rahat last answered and before the tap", () => {
    for (const wrong of [-HOUR, HOUR]) expect(minutesAgo({ made: "14:34", then: 0, now: 0, wrongWhenHeard: wrong })).toBe(6);
  });

  it("a slow answer is not taken for a clock that was changed", () => {
    expect(minutesAgo({ made: "14:34", then: 0, now: 0, wrongWhenHeard: 40_000 })).toBe(6);
  });

  it("go a hundred at a time, the oldest first", () => {
    const many = Array.from({ length: TAPS_AT_ONCE + 5 }, (_, i) => tap(`t${i}`));
    expect(toSend(many, 0).taps.map((t) => t.id)).toEqual(many.slice(0, TAPS_AT_ONCE).map((t) => t.id));
  });

  it("are read back whole on Rahat's side, without anything a tap does not have", () => {
    const sent = toSend([tap("a", { stop: "market", note: "Moved house" })], 1_060_000);
    expect(readTaps(sent)).toEqual([{ id: "a", route: "r1", trip: "to_home", day: "2027-01-04", what: "on", who: "aarav", stop: "market", note: "Moved house", ago: 60 }]);
    expect(readTaps({ taps: [{ ...sent.taps[0], school: "another" }] })![0]).not.toHaveProperty("school");
    expect(readTaps({ now: "noon", taps: [{ ...sent.taps[0], heard: "today" }] })![0]).toMatchObject({ id: "a", ago: 60 }); // no use for its clock, and the tap still counts
  });

  it("anything that is not a list of taps is refused whole", () => {
    const [good] = toSend([tap("a")], 0).taps;
    for (const body of [null, "taps", {}, { taps: [] }, { taps: "a" }, { taps: [null] }, { taps: [{ ...good, id: undefined }] }, { taps: [{ ...good, ago: "5" }] }, { taps: [{ ...good, note: 5 }] }, { taps: [{ ...good, note: "x".repeat(501) }] }, { taps: Array(TAPS_AT_ONCE + 1).fill(good) }]) {
      expect(readTaps(body), JSON.stringify(body)?.slice(0, 60)).toBeNull();
    }
  });
});

describe("one try to reach Rahat from the marshal's page", () => {
  const holding = (...ids: string[]) => {
    const store = tapStore("school", "kavita", phone().storage);
    for (const id of ids) keepTap(store, tap(id));
    return store;
  };
  const answer = (body: unknown, status = 200) => async () => new Response(JSON.stringify(body), { status });
  const DAY = { day: "2027-01-04" };

  it("sends what is waiting, lets go of what was saved and holds the refused apart", async () => {
    const store = holding("a", "b");
    const asked: RequestInit[] = [];
    const round = await oneRound(store, "/api/your-bus/s", "kavita", async (_, init) => {
      asked.push(init!);
      return new Response(JSON.stringify({ day: DAY, answers: [{ tap: "a", done: true, answer: "saved" }, { tap: "b", done: false, answer: "bus_tap_finished" }] }));
    });
    expect(asked[0]!.method).toBe("POST");
    expect(new Headers(asked[0]!.headers).get(ACCOUNT_HEADER)).toBe("kavita"); // whose taps they are, for a phone two marshals share
    expect(JSON.parse(asked[0]!.body as string).taps.map((t: { id: string }) => t.id)).toEqual(["a", "b"]);
    expect(round).toMatchObject({ signal: "ok", day: DAY, more: false });
    expect(round.saved.map((t) => t.id)).toEqual(["a"]);
    expect(store.read()).toMatchObject({ taps: [], refused: [{ answer: "bus_tap_finished" }] });
  });

  it("only reads the day when nothing is waiting", async () => {
    const asked: RequestInit[] = [];
    const round = await oneRound(holding(), "/api/your-bus/s", "kavita", async (_, init) => (asked.push(init!), new Response(JSON.stringify({ day: DAY }))));
    expect(asked[0]!.method).toBeUndefined();
    expect(new Headers(asked[0]!.headers).get(ACCOUNT_HEADER)).toBe("kavita");
    expect(round).toEqual({ signal: "ok", day: DAY, saved: [], more: false });
  });

  it("keeps every tap when there is no signal, when Rahat is down, and when her sign-in has ended", async () => {
    for (const [ask, signal] of [
      [async () => Promise.reject(new TypeError("Failed to fetch")), "none"],
      [answer({}, 502), "none"],
      [answer({}, 429), "none"],
      [async () => new Response("<html>a wifi's own sign-in page</html>"), "none"],
      [answer({}, 401), "signed_out"],
    ] as const) {
      const store = holding("a");
      expect(await oneRound(store, "/api/your-bus/s", "kavita", ask)).toEqual({ signal, day: null, saved: [], more: false });
      expect(store.read().taps).toHaveLength(1);
    }
  });

  it("goes on at once with a tap made while the others were on their way, and never in a circle over one Rahat says nothing of", async () => {
    const store = holding("a");
    const round = await oneRound(store, "/api/your-bus/s", "kavita", async () => {
      keepTap(store, tap("b"));
      return new Response(JSON.stringify({ day: null, answers: [{ tap: "a", done: true, answer: "saved" }] }));
    });
    expect(round).toMatchObject({ signal: "ok", day: null, more: true });
    expect((await oneRound(holding("a"), "/api/your-bus/s", "kavita", answer({ day: null, answers: [] }))).more).toBe(false);
  });
});

describe("two presses of Kavita's (marshal of Bus 4) finger close together", () => {
  const HERE = { x: 120, y: 400 };
  const first = { at: 1000, who: "aarav", point: HERE };

  it("on the same spot are one press, although Diya's name has moved under the finger", () => {
    expect(isSamePress(first, { at: 1300, who: "diya", point: { x: 126, y: 410 } })).toBe(true);
    expect(isSamePress(first, { at: 1300, point: HERE })).toBe(true); // Bus empty, once the last child is off
    expect(isSamePress(first, { at: 1700, who: "diya", point: HERE })).toBe(false);
  });

  it("on another child's own button are two, however quick she is", () => {
    expect(isSamePress(first, { at: 1200, who: "diya", point: { x: 120, y: 500 } })).toBe(false);
    expect(isSamePress(first, { at: 1200, who: "aarav", point: { x: 320, y: 400 } })).toBe(true);
  });

  it("are one after a step of the whole journey, which moves the whole page", () => {
    expect(isSamePress({ at: 1000, point: HERE }, { at: 1200, who: "diya", point: { x: 120, y: 700 } })).toBe(true);
  });
});
