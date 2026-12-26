import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession } = vi.hoisted(() => ({ mockResolveApiSession: vi.fn() }));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));

import { GET, POST } from "./route";

/**
 * A parent reading the clubs on offer to their child and choosing among them
 * (docs/school-architecture.md, "Families choose the clubs"), with the session
 * and the database mocked: what is checked first, what choose_clubs() is
 * asked, and the refusals in words. Who may read and choose, and until when,
 * is proven in the tenant-isolation suite.
 */

const CHILD = "11111111-2222-4333-8444-555555555555";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ROUND = id(1);
const [CHESS, MUSIC, ROBOTICS] = [id(2), id(3), id(4)];
const club = (group_id: string, name: string, more: object = {}) => ({
  round_id: ROUND, last_day: "2026-12-28", group_id, name, note: null, about: "What it is", learns: "What he learns", places: null, in_charge: [], is_new: false,
  choice: null, answered: false, chosen_at: null, chosen_by_name: null, chosen_by_relation: null, places_by: "draw", take_turns: false, ...more,
});

function signedIn(over: MockResponses = {}) {
  const userId = `p-${Math.random()}`;
  const supabase = createMockSupabase({
    user: { id: userId },
    responses: {
      "students.select": { data: { id: CHILD } },
      "rpc.parent_club_choices": { data: [club(CHESS, "Chess Club"), club(MUSIC, "Music"), club(ROBOTICS, "Robotics", { places: 30, is_new: true, in_charge: ["Sunita Test"] })] },
      ...over,
    },
  });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}
const at = (studentId = CHILD) => ({ params: Promise.resolve({ studentId }) });
const get = () => new Request(`http://localhost/api/parent/children/${CHILD}/club-choices`);
const post = (body: unknown) => new Request(get().url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const NOT_YOURS = { ok: false, error: "That child isn't on your list." };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("GET /api/parent/children/[studentId]/club-choices", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await GET(get(), at())).status).toBe(401);
  });

  it("answers the clubs on offer to the child and until when, private and uncached", async () => {
    const supabase = signedIn();
    const res = await GET(get(), at());
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    const body = await res.json();
    expect(body.round).toMatchObject({ id: ROUND, lastDay: "2026-12-28", answer: null, askAgain: false, placesBy: "draw", takeTurns: false });
    expect(body.round.clubs[2]).toEqual({ id: ROBOTICS, name: "Robotics", note: null, about: "What it is", learns: "What he learns", places: 30, inCharge: ["Sunita Test"], isNew: true });
    expect(supabase.callsFor("rpc.parent_club_choices")[0]?.args[0]).toEqual({ stu: CHILD });
  });

  it("answers null when the school asks nothing, and 404 for another family's child and a made-up id", async () => {
    signedIn({ "rpc.parent_club_choices": { data: [] } });
    expect(await (await GET(get(), at())).json()).toEqual({ ok: true, round: null });
    signedIn({ "students.select": { data: null }, "rpc.parent_club_choices": { data: [] } });
    const stranger = await GET(get(), at());
    expect([stranger.status, await stranger.json()]).toEqual([404, NOT_YOURS]);
    const supabase = signedIn();
    const madeUp = await GET(get(), at("not-an-id"));
    expect([madeUp.status, await madeUp.json()]).toEqual([404, NOT_YOURS]);
    expect(supabase.calls).toEqual([]);
  });

  it("502s when a read fails, never 'the school asks nothing'", async () => {
    signedIn({ "rpc.parent_club_choices": { error: { message: "down" } } });
    const res = await GET(get(), at());
    expect([res.status, await res.json()]).toEqual([502, { ok: false, error: "Couldn't load right now. Try again in a moment." }]);
  });
});

describe("POST /api/parent/children/[studentId]/club-choices", () => {
  it("sends the three clubs in the family's order", async () => {
    const supabase = signedIn({ "rpc.choose_clubs": { data: null } });
    const res = await POST(post({ round: ROUND, clubs: [ROBOTICS, MUSIC, CHESS] }), at());
    expect([res.status, await res.json()]).toEqual([200, { ok: true }]);
    expect(supabase.callsFor("rpc.choose_clubs")[0]?.args[0]).toEqual({ p_round: ROUND, p_student: CHILD, p_clubs: [ROBOTICS, MUSIC, CHESS] });
  });

  it("sends no club at all as an answer", async () => {
    const supabase = signedIn({ "rpc.choose_clubs": { data: null } });
    expect((await POST(post({ round: ROUND, clubs: [] }), at())).status).toBe(200);
    expect(supabase.callsFor("rpc.choose_clubs")[0]?.args[0]).toMatchObject({ p_clubs: [] });
  });

  it("401s when signed out, and refuses what is not a round and a list of clubs before the database is asked", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await POST(post({ round: ROUND, clubs: [] }), at())).status).toBe(401);
    for (const body of [{}, { round: "1", clubs: [] }, { round: ROUND }, { round: ROUND, clubs: "Music" }, { round: ROUND, clubs: [null] }, { round: ROUND, clubs: [CHESS, MUSIC, ROBOTICS, id(5)] }]) {
      const supabase = signedIn();
      const res = await POST(post(body), at());
      expect([res.status, (await res.json()).ok], JSON.stringify(body)).toEqual([400, false]);
      expect(supabase.callsFor("rpc.choose_clubs")).toEqual([]);
    }
    const supabase = signedIn();
    expect((await POST(post({ round: ROUND, clubs: [] }), at("not-an-id"))).status).toBe(404);
    expect(supabase.calls).toEqual([]);
  });

  it("each refusal of the database is said in words", async () => {
    for (const [hint, status, error] of [
      ["club_choices_not_yours", 404, "That child isn't on your list."],
      ["club_choices_closed", 409, "The school is no longer asking about clubs. Ask the school if something should change."],
      ["club_choices_pick", 409, "The clubs on offer have changed. Reload the page and choose again."],
    ] as const) {
      signedIn({ "rpc.choose_clubs": { error: { message: "no", hint } } });
      const res = await POST(post({ round: ROUND, clubs: [CHESS, MUSIC, ROBOTICS] }), at());
      expect([res.status, await res.json()], hint).toEqual([status, { ok: false, error }]);
    }
    signedIn({ "rpc.choose_clubs": { error: { message: "down" } } });
    const res = await POST(post({ round: ROUND, clubs: [] }), at());
    expect([res.status, await res.json()]).toEqual([502, { ok: false, error: "Couldn't save right now. Try again in a moment." }]);
  });
});
