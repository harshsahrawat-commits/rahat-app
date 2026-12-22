import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type CallRecord, type MockResponses, type MockResult } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession } = vi.hoisted(() => ({ mockResolveApiSession: vi.fn() }));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));

import { GET, POST } from "./route";

/**
 * Early collection on the family's page (docs/early-collection.md), with the
 * session and the database mocked: what the page is sent, what
 * add_collect_person() and remove_collect_person() are asked, and their
 * refusals in words. Who may keep the list, and every value's rule, is proven
 * in the tenant-isolation suite (20261222210000).
 */

const SCHOOL = "00000000-0000-4000-8000-000000000001";
const AARAV = "11111111-2222-4333-8444-555555555555";
const STRANGER = "11111111-2222-4333-8444-666666666666";
const SUNITA = "00000000-0000-4000-8000-0000000000a1"; // mother, no sign-in of her own
const RAJESH = "00000000-0000-4000-8000-0000000000a2"; // father, holds the family's sign-in
const OTHER = "00000000-0000-4000-8000-0000000000a3"; // a parent who signs in separately
const RAMESH = "00000000-0000-4000-8000-0000000000b1"; // grandfather, on the list
// Tuesday 22 December 2026, 11:42 am in India.
const NOW = new Date("2026-12-22T06:12:00Z");

const responses = (over: MockResponses = {}): MockResponses => ({
  "rpc.parent_children_display": { data: [{ student_id: AARAV, school_id: SCHOOL, school_name: "Dev School", class_label: "3-A" }] },
  "students.select": { data: { full_name: "Aarav Kumar" } },
  "rpc.child_collect_rule": { data: [{ rule: "family_list", keeps_list: "family", may_add: true, may_record: false, may_mark_wrong: false }] },
  "early_collection_people.select": (chain) =>
    chain.some((c) => c.method === "maybeSingle")
      ? { data: { id: RAMESH, full_name: "Ramesh Kumar", removed_at: null } }
      : {
          data: [
            {
              id: RAMESH,
              full_name: "Ramesh Kumar",
              relation: "grandfather",
              phone: "9811111111",
              added_by_name: "Sunita Kumar",
              added_by_relation: "mother",
              added_at: "2026-12-20T04:00:00Z",
              removed_at: null,
              removed_by_name: null,
            },
          ],
        },
  "early_collections.select": {
    data: [
      {
        id: "c1",
        collected_on: "2026-12-22",
        collected_at: "2026-12-22T06:12:00Z",
        collector_name: "Ramesh Kumar",
        collector_relation: "grandfather",
        id_checked: "photo_id",
        recorded_by_name: "Mrs Gupta",
        in_error_at: null,
        in_error_by_name: null,
      },
    ],
  },
  "rpc.child_family_contacts": {
    data: [
      { guardian_id: SUNITA, full_name: "Sunita Kumar", relation: "mother", phone: "9800000001", email: null, is_primary_contact: true, pan: null, blood_group: null, holds_sign_in: false },
      { guardian_id: RAJESH, full_name: "Rajesh Kumar", relation: "father", phone: "9876543210", email: null, is_primary_contact: false, pan: null, blood_group: null, holds_sign_in: true },
      { guardian_id: OTHER, full_name: "Asha Rao", relation: "mother", phone: null, email: null, is_primary_contact: false, pan: null, blood_group: null, holds_sign_in: true },
    ],
  },
  "guardians.select": { data: { id: RAJESH } },
  "rpc.add_collect_person": { data: RAMESH },
  "rpc.remove_collect_person": { data: null },
  ...over,
});

function signedIn(over: MockResponses = {}) {
  const userId = `p-${Math.random()}`;
  const supabase = createMockSupabase({ user: { id: userId }, responses: responses(over) });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return { supabase, userId };
}

const at = (studentId = AARAV) => ({ params: Promise.resolve({ studentId }) });
const get = () => new Request(`http://localhost/api/parent/children/${AARAV}/early-collection`);
const post = (body: unknown) =>
  new Request(`http://localhost/api/parent/children/${AARAV}/early-collection`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const rpcs = (db: ReturnType<typeof createMockSupabase>, fn: string) => db.callsFor(`rpc.${fn}`).map((c) => c.args[0]);

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
});

describe("Aarav's family reads early collection on his page", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await GET(get(), at())).status).toBe(401);
  });

  it("sends the school's rule, Aarav's list, today's collection by his grandfather and the parents this sign-in speaks for, private and uncached", async () => {
    const { userId, supabase } = signedIn();
    const res = await GET(get(), at());
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    const body = await res.json();
    expect(body).toMatchObject({ ok: true, today: "2026-12-22", signedIn: userId, schoolId: SCHOOL });
    expect(body.collect).toMatchObject({
      rule: "family_list",
      keepsList: "family",
      mayAdd: true,
      mayRecord: false,
      mayMarkWrong: false,
      people: [{ id: RAMESH, name: "Ramesh Kumar", relation: "grandfather", addedBy: "Sunita Kumar", addedByRelation: "mother" }],
      collections: [{ collectorName: "Ramesh Kumar", idChecked: "photo_id", recordedBy: "Mrs Gupta" }],
      parents: [],
    });
    // His family records no collection, so the parents' names the office picks from are not asked for.
    expect(supabase.callsFor("rpc.child_collect_parents")).toHaveLength(0);
    // Sunita has no sign-in of her own and Rajesh is the one signed in; Asha signs in separately and speaks for herself.
    expect(body.speakers).toEqual([
      { id: SUNITA, name: "Sunita Kumar", relation: "mother" },
      { id: RAJESH, name: "Rajesh Kumar", relation: "father" },
    ]);
    // Rajesh's own record is found by his sign-in, at Aarav's school: a parent with a child at another school too is
    // a different record there, and would name the wrong parents under "Who is this?".
    const me = supabase.callsFor("guardians");
    expect(me).toContainEqual(expect.objectContaining({ method: "eq", args: ["user_id", userId] }));
    expect(me).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }));
  });

  it("answers a stranger's child and a made-up id with the same 404, and reads nothing else", async () => {
    const { supabase } = signedIn();
    for (const id of [STRANGER, "aarav"]) {
      const res = await GET(get(), at(id));
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ ok: false, error: "That child isn't on your list." });
    }
    expect(supabase.callsFor("rpc.child_collect_rule")).toHaveLength(0);
  });

  it("says it couldn't load, rather than showing nothing, when a read fails", async () => {
    signedIn({ "rpc.child_collect_rule": { data: null, error: { message: "down" } } });
    const res = await GET(get(), at());
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ ok: false, error: "Couldn't load right now. Try again in a moment." });
  });

  it("says it couldn't load when the family's parents cannot be read, rather than offering nobody under Who is this?", async () => {
    signedIn({ "rpc.child_family_contacts": { data: null, error: { message: "down" } } });
    const res = await GET(get(), at());
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ ok: false, error: "Couldn't load right now. Try again in a moment." });
  });

  it("says it couldn't load when Rajesh's own record at the school cannot be read", async () => {
    signedIn({ "guardians.select": { data: null, error: { message: "down" } } });
    const res = await GET(get(), at());
    expect(res.status).toBe(502);
  });
});

describe("Sunita adds Aarav's grandfather to the family's list, and takes a name off", () => {
  it("asks add_collect_person() for Aarav as Sunita, with the words as typed, and answers the list as it now stands", async () => {
    const { supabase } = signedIn();
    const res = await POST(post({ kind: "add", who: SUNITA, name: "Ramesh Kumar", relation: "grandfather", phone: "98111 11111" }), at());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ ok: true, collect: { people: [{ id: RAMESH }] } });
    expect(rpcs(supabase, "add_collect_person")).toEqual([{ p_student: AARAV, p_name: "Ramesh Kumar", p_relation: "grandfather", p_phone: "98111 11111", p_who: SUNITA }]);
  });

  it("asks remove_collect_person() for a person on Aarav's own list, as Sunita", async () => {
    // The read that finds the person is checked on its own, apart from the reads that answer afterwards.
    const looked: unknown[][] = [];
    const list = responses()["early_collection_people.select"] as (chain: CallRecord[]) => MockResult;
    const { supabase } = signedIn({
      "early_collection_people.select": (chain) => {
        if (chain.some((c) => c.method === "maybeSingle")) looked.push(...chain.filter((c) => c.method === "eq").map((c) => c.args));
        return list(chain);
      },
    });
    const res = await POST(post({ kind: "remove", who: SUNITA, personId: RAMESH }), at());
    expect(res.status).toBe(200);
    expect(rpcs(supabase, "remove_collect_person")).toEqual([{ p_person: RAMESH, p_who: SUNITA }]);
    expect(looked).toEqual([["id", RAMESH], ["student_id", AARAV]]);
  });

  it("says Ramesh is already off the list when Rajesh took him off since Sunita's page was read, shows the list without him, and asks remove_collect_person() nothing", async () => {
    const off = { id: RAMESH, full_name: "Ramesh Kumar", removed_at: "2026-12-22T06:00:00Z" };
    const list = responses()["early_collection_people.select"] as (chain: CallRecord[]) => MockResult;
    const { supabase } = signedIn({
      "early_collection_people.select": (chain) => {
        if (chain.some((c) => c.method === "maybeSingle")) return { data: off };
        const now = list(chain).data as Record<string, unknown>[];
        return { data: now.map((p) => ({ ...p, removed_at: off.removed_at, removed_by_name: "Rajesh Kumar" })) };
      },
    });
    const res = await POST(post({ kind: "remove", who: SUNITA, personId: RAMESH }), at());
    expect(res.status).toBe(409);
    // The list as it now stands comes with the words, so Sunita's older page stops offering him (#1631).
    expect(await res.json()).toEqual({
      ok: false,
      error: "Ramesh Kumar is already off the list.",
      present: expect.objectContaining({ people: [expect.objectContaining({ id: RAMESH, removedBy: "Rajesh Kumar" })] }),
    });
    expect(supabase.callsFor("rpc.remove_collect_person")).toHaveLength(0);
  });

  it("refuses a change before asking the database when nobody says who they are, or a name is far too long", async () => {
    const { supabase } = signedIn();
    expect(await (await POST(post({ kind: "add", name: "Ramesh", relation: "grandfather", phone: "9811111111" }), at())).json()).toEqual({
      ok: false,
      error: "Pick who is making this change.",
      field: "who",
    });
    expect(await (await POST(post({ kind: "add", who: SUNITA, name: "R".repeat(201), relation: "grandfather", phone: "9811111111" }), at())).json()).toEqual({
      ok: false,
      error: "Write the person's name, at most 80 letters.",
      field: "name",
    });
    expect(supabase.callsFor("rpc.add_collect_person")).toHaveLength(0);
  });

  it("answers a stranger's child with a 404 and changes nothing", async () => {
    const { supabase } = signedIn();
    const res = await POST(post({ kind: "add", who: SUNITA, name: "Ramesh", relation: "grandfather", phone: "9811111111" }), at(STRANGER));
    expect(res.status).toBe(404);
    expect(supabase.callsFor("rpc.add_collect_person")).toHaveLength(0);
  });

  it("refuses a person who is not on Aarav's list without asking", async () => {
    const { supabase } = signedIn({ "early_collection_people.select": { data: null } });
    const res = await POST(post({ kind: "remove", who: SUNITA, personId: RAMESH }), at());
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ ok: false, error: "You can't change this list: the school chose who keeps it." });
    expect(supabase.callsFor("rpc.remove_collect_person")).toHaveLength(0);
  });

  it("puts the database's refusals into words: the school's rule, who, a mobile number, a full list", async () => {
    // The school's rule and a full list changed since the page read them: those two come with the list as it now stands (#1631).
    const NOW_READ = expect.objectContaining({ rule: "family_list", people: [expect.objectContaining({ id: RAMESH })] });
    signedIn({ "rpc.add_collect_person": { data: null, error: { code: "42501", message: "setting" } } });
    const add = post({ kind: "add", who: SUNITA, name: "Ramesh", relation: "grandfather", phone: "9811111111" });
    expect(await (await POST(add, at())).json()).toEqual({ ok: false, error: "You can't change this list: the school chose who keeps it.", present: NOW_READ });
    signedIn({ "rpc.add_collect_person": { data: null, error: { code: "22023", hint: "who" } } });
    expect(await (await POST(post({ kind: "add", who: OTHER, name: "Ramesh", relation: "grandfather", phone: "9811111111" }), at())).json()).toEqual({
      ok: false,
      error: "Pick who is making this change.",
      field: "who",
    });
    signedIn({ "rpc.add_collect_person": { data: null, error: { code: "22023", hint: "phone" } } });
    expect(await (await POST(post({ kind: "add", who: SUNITA, name: "Ramesh", relation: "grandfather", phone: "98" }), at())).json()).toEqual({
      ok: false,
      error: "Write the person's mobile number, ten digits.",
      field: "phone",
    });
    signedIn({ "rpc.add_collect_person": { data: null, error: { code: "23514", hint: "full" } } });
    expect(await (await POST(post({ kind: "add", who: SUNITA, name: "Ramesh", relation: "grandfather", phone: "9811111111" }), at())).json()).toEqual({
      ok: false,
      error: "A list holds at most ten people. Take someone off first.",
      field: "full",
      present: NOW_READ,
    });
  });
});
