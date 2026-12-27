import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession } = vi.hoisted(() => ({
  mockResolveApiSession: vi.fn(),
}));
vi.mock("@/lib/supabase/api-session", () => ({
  resolveApiSession: mockResolveApiSession,
}));

import { GET } from "./route";
import { bellCount } from "@/lib/waiting/items";

const RIYA = "11111111-2222-3333-4444-555555555555";
const ARJUN = "99999999-8888-7777-6666-555555555555";
const SCHOOL_A = "aaaaaaaa-0000-4000-8000-000000000001";
const SCHOOL_B = "bbbbbbbb-0000-4000-8000-000000000002";

// Thursday 29 October 2026, 2 pm in India.
const NOW = new Date("2026-10-29T08:30:00Z");
const TODAY = "2026-10-29";

function mark(day: string, status: string, over: Record<string, unknown> = {}) {
  return {
    day,
    status,
    class_label: "4-A",
    section: "A",
    subject: null,
    grade: 4,
    academic_year: "2026-27",
    marked_at: `${day}T03:40:00Z`,
    ...over,
  };
}

/** The register of whichever child the call names. */
const registers = (byChild: Record<string, unknown[]>) => (chain: CallRecord[]) => {
  const stu = (chain[0]?.args[0] as { stu: string }).stu;
  return { data: byChild[stu] ?? [] };
};

function signedIn(responses: MockResponses = {}, userId = `p-${Math.random()}`) {
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}

const req = () => new Request("http://localhost/api/parent/waiting");

const family = {
  "rpc.parent_children_display": {
    data: [
      { student_id: RIYA, school_id: SCHOOL_A, school_name: "Dev School", class_label: "4-A" },
      { student_id: ARJUN, school_id: SCHOOL_B, school_name: "Other School", class_label: "8-B" },
    ],
  },
  "rpc.my_own_children": {
    data: [
      { student_id: RIYA, school_id: SCHOOL_A, on_parent_side: true },
      { student_id: ARJUN, school_id: SCHOOL_B, on_parent_side: true },
    ],
  },
  "students.select": {
    data: [
      { id: ARJUN, full_name: "Arjun Sharma", school_id: SCHOOL_B },
      { id: RIYA, full_name: "Riya Sharma", school_id: SCHOOL_A },
    ],
  },
};

/** The same family, saying which of the children are still at their school. */
const stillThere = (ids: string[]) => ({
  "rpc.parent_children_display": { data: family["rpc.parent_children_display"].data.map((row) => ({ ...row, at_school: ids.includes(row.student_id) })) },
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("GET /api/parent/waiting", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    const res = await GET(req());
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ ok: false, error: "Sign in again." });
  });

  it("answers empty lists for a parent with no confirmed child", async () => {
    signedIn({ "rpc.parent_children_display": { data: [] } });
    const res = await GET(req());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, today: TODAY, children: [], waiting: [], information: [], meetingsToday: { readAt: expect.any(String), slots: [] } });
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("gives every child's absence today, earlier absences, today's marks, and no New start (no parent's visit is recorded)", async () => {
    signedIn({
      ...family,
      "rpc.parent_child_attendance": registers({
        [RIYA]: [mark(TODAY, "absent"), mark("2026-10-27", "absent"), mark("2026-09-01", "absent")],
        [ARJUN]: [mark(TODAY, "present", { class_label: "8-B" })],
      }),
    });

    const res = await GET(req());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.today).toBe(TODAY);
    expect(body.children).toEqual([
      { studentId: ARJUN, schoolId: SCHOOL_B, today: { kind: "marked", status: "present", time: "9:10 am", classLabel: "8-B" } },
      { studentId: RIYA, schoolId: SCHOOL_A, today: { kind: "marked", status: "absent", time: "9:10 am", classLabel: "4-A" } },
    ]);
    expect(body.waiting).toEqual([
      expect.objectContaining({
        key: `absent:${RIYA}:${TODAY}`,
        what: "Riya Sharma was marked absent today.",
        urgent: true,
        clears: true,
        studentId: RIYA,
        schoolId: SCHOOL_A,
      }),
    ]);
    // 1 September is more than 30 days ago.
    expect(body.information.map((i: { key: string }) => i.key)).toEqual([`absent-on:${RIYA}:2026-10-27`]);
    expect(body).not.toHaveProperty("newSince");
  });

  it("marks each absence the family may still explain with its day, and drops today's once the family told the school (R7)", async () => {
    const register = registers({ [RIYA]: [mark(TODAY, "absent"), mark("2026-10-27", "absent"), mark("2026-10-20", "absent")] });
    signedIn({ ...family, "rpc.parent_child_attendance": register });
    const body = await (await GET(req())).json();
    expect(body.waiting.map((i: { key: string; absence?: unknown }) => [i.key, i.absence])).toEqual([[`absent:${RIYA}:${TODAY}`, { day: TODAY, childName: "Riya Sharma" }]]);
    // 20 October's register locked on 26 October: still news, nothing to explain.
    expect(body.information.map((i: { key: string; absence?: unknown }) => [i.key, i.absence])).toEqual([
      [`absent-on:${RIYA}:2026-10-27`, { day: "2026-10-27", childName: "Riya Sharma" }],
      [`absent-on:${RIYA}:2026-10-20`, undefined],
    ]);

    const told = (aboutOn: string, neededBy: string | null) => ({
      id: `r-${aboutOn}`,
      school_id: SCHOOL_A,
      kind: "question",
      title: "Riya was unwell",
      state: neededBy ? "open" : "done",
      asker_kind: "family",
      asker_name: "Priya Sharma",
      asker_staff_id: null,
      asker_student_id: RIYA,
      about_student_id: RIYA,
      about_section_id: null,
      about_on: aboutOn,
      needed_by: neededBy,
      sent_at: `${TODAY}T05:00:00Z`,
      sent_on: TODAY,
      last_message_at: `${TODAY}T05:00:00Z`,
      last_message_side: "asker",
      expires_on: "2026-11-05",
      closed_at: neededBy ? null : `${TODAY}T05:00:00Z`,
      closed_side: neededBy ? null : "asker",
      decline_reason: null,
      decline_words: null,
    });
    signedIn({ ...family, "rpc.parent_child_attendance": register, "requests.select": { data: [told(TODAY, null), told("2026-10-27", "2026-11-02")] } });
    const after = await (await GET(req())).json();
    expect(after.waiting.filter((i: { key: string }) => i.key.startsWith("absent"))).toEqual([]);
    expect(after.information.filter((i: { key: string }) => i.key.startsWith("absent")).map((i: { key: string; absence?: unknown }) => [i.key, i.absence])).toEqual([
      [`absent-on:${RIYA}:2026-10-27`, undefined],
      [`absent-on:${RIYA}:2026-10-20`, undefined],
    ]);
  });

  it("Kabir's record was taken back as entered in error: what his mother asked the office about him never waits on her as if the school had asked it (#1593)", async () => {
    const KABIR = "00000000-0000-4000-8000-0000000000e9";
    const asked = {
      id: "r-kabir",
      school_id: SCHOOL_A,
      kind: "question",
      title: "Kabir's bus pass",
      state: "open",
      asker_kind: "family",
      asker_name: "Priya Sharma",
      asker_staff_id: null,
      asker_student_id: KABIR,
      about_student_id: KABIR,
      about_section_id: null,
      about_on: null,
      needed_by: null,
      sent_at: `${TODAY}T05:00:00Z`,
      sent_on: TODAY,
      last_message_at: `${TODAY}T05:00:00Z`,
      last_message_side: "asker",
      expires_on: "2026-11-05",
      closed_at: null,
      closed_side: null,
      decline_reason: null,
      decline_words: null,
    };
    const withKabir = (own: unknown[]) => signedIn({ ...family, "requests.select": { data: [asked] }, "rpc.my_own_children": { data: own } });
    const waits = async () => (await (await GET(req())).json()).waiting.map((i: { key: string }) => i.key).filter((k: string) => k.includes("r-kabir"));
    withKabir(family["rpc.my_own_children"].data);
    expect(await waits(), "someone else's child: the school's side, as the read alone would say").toHaveLength(1);
    withKabir([...family["rpc.my_own_children"].data, { student_id: KABIR, school_id: SCHOOL_A, on_parent_side: false }]);
    expect(await waits()).toEqual([]);
  });

  it("Kabir was her only child at that school: the office's answer about him still waits on her, and what she cleared there is read (#1593)", async () => {
    const KABIR = "00000000-0000-4000-8000-0000000000e9";
    const SCHOOL_C = "00000000-0000-4000-8000-00000000000c";
    const answered = {
      id: "r-kabir",
      school_id: SCHOOL_C,
      kind: "question",
      title: "Kabir's bus pass",
      state: "open",
      asker_kind: "family",
      asker_name: "Priya Sharma",
      asker_staff_id: null,
      asker_student_id: KABIR,
      about_student_id: KABIR,
      about_section_id: null,
      about_on: null,
      needed_by: null,
      sent_at: `${TODAY}T05:00:00Z`,
      sent_on: TODAY,
      last_message_at: `${TODAY}T06:00:00Z`,
      last_message_side: "recipient",
      expires_on: "2026-11-05",
      closed_at: null,
      closed_side: null,
      decline_reason: null,
      decline_words: null,
    };
    const supabase = signedIn({
      ...family,
      "rpc.my_own_children": { data: [...family["rpc.my_own_children"].data, { student_id: KABIR, school_id: SCHOOL_C, on_parent_side: false }] },
      "requests.select": (chain: CallRecord[]) => ({
        data: (chain.find((c) => c.method === "in" && c.args[0] === "school_id")?.args[1] as string[] | undefined)?.includes(SCHOOL_C)
          ? [answered, { ...answered, id: "r-done", state: "done", closed_at: `${TODAY}T06:00:00Z`, closed_side: "recipient" }]
          : [],
      }),
    });
    const waits = (await (await GET(req())).json()).waiting.map((i: { key: string }) => i.key).filter((k: string) => k.includes("r-kabir"));
    expect(waits).toHaveLength(1);
    expect(supabase.callsFor("cleared_items").some((c) => c.args[0] === "school_id" && c.args[1] === SCHOOL_C)).toBe(true);
  });

  it("records no visit at any school (F-076), and reads each child's register through the gated function", async () => {
    const supabase = signedIn({ ...family, "rpc.parent_child_attendance": registers({}) });
    await GET(req());
    expect(supabase.callsFor("rpc.note_visit")).toEqual([]);
    expect(supabase.callsFor("person_state")).toEqual([]);
    expect(supabase.callsFor("rpc.parent_child_attendance").map((c) => c.args[0])).toEqual([{ stu: ARJUN }, { stu: RIYA }]);
    // Only children who are not archived.
    expect(supabase.callsFor("students")).toContainEqual(expect.objectContaining({ method: "is", args: ["archived_at", null] }));
  });

  it("leaves out what the parent cleared, at that school", async () => {
    const supabase = signedIn({
      ...family,
      "rpc.parent_child_attendance": registers({ [RIYA]: [mark(TODAY, "absent"), mark("2026-10-27", "absent")] }),
      "cleared_items.select": { data: [{ item_key: `absent:${RIYA}:${TODAY}` }, { item_key: `absent-on:${RIYA}:2026-10-27` }] },
    });
    const body = await (await GET(req())).json();
    expect(body.waiting).toEqual([]);
    expect(body.information).toEqual([]);
    expect(supabase.callsFor("cleared_items")).toContainEqual(
      expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL_A] }),
    );
  });

  it("gives one item for a notice that reached two of the children, and leaves out a notice the parent cleared", async () => {
    const notice = (over: Record<string, unknown>) => ({
      notice_id: "dddddddd-0000-4000-8000-000000000001",
      school_id: SCHOOL_A,
      student_id: RIYA,
      audience_label: "Parents of the whole school",
      sender_name: "Priya Principal",
      title: "Sports day on Saturday",
      body: "Sports uniform.",
      sent_at: "2026-10-28T04:30:00Z",
      due_on: "2026-10-31",
      lead_days: null,
      level: "waiting",
      asks_reply: false,
      replies_close_on: null,
      withdrawn_at: null,
      done_at: null,
      reply_text: null,
      replied_at: null,
      ...over,
    });
    // Brother and sister at one school.
    const supabase = signedIn({
      ...family,
      "rpc.parent_children_display": {
        data: [
          { student_id: RIYA, school_id: SCHOOL_A, school_name: "Dev School", class_label: "4-A" },
          { student_id: ARJUN, school_id: SCHOOL_A, school_name: "Dev School", class_label: "8-B" },
        ],
      },
      "students.select": {
        data: [
          { id: ARJUN, full_name: "Arjun Sharma", school_id: SCHOOL_A },
          { id: RIYA, full_name: "Riya Sharma", school_id: SCHOOL_A },
        ],
      },
      "rpc.parent_child_attendance": registers({}),
      "rpc.parent_notices": {
        data: [
          notice({}),
          notice({ student_id: ARJUN }),
          notice({ notice_id: "dddddddd-0000-4000-8000-000000000002", level: "information", title: "Results are out" }),
        ],
      },
      "cleared_items.select": { data: [{ item_key: "notice:dddddddd-0000-4000-8000-000000000002" }] },
    });
    const body = await (await GET(req())).json();
    expect(body.waiting).toEqual([
      expect.objectContaining({
        key: "notice:dddddddd-0000-4000-8000-000000000001",
        what: "Sports day on Saturday",
        detail: "From Priya Principal · For Arjun Sharma and Riya Sharma",
        href: "/parent/notices/dddddddd-0000-4000-8000-000000000001",
        studentIds: [ARJUN, RIYA],
        schoolId: SCHOOL_A,
      }),
    ]);
    expect(body.information).toEqual([]);
    expect(supabase.callsFor("cleared_items")).toContainEqual(
      expect.objectContaining({ method: "in", args: ["item_key", expect.arrayContaining(["notice:dddddddd-0000-4000-8000-000000000002"])] }),
    );
  });

  it("tells the family a result was shared, for that child, through the gated function, and leaves out one they cleared", async () => {
    const result = (over: Record<string, unknown>) => ({
      test_id: "t1",
      test_name: "Unit test 1",
      subject: "Mathematics",
      component: null,
      conducted_on: "2026-10-26",
      max_marks: "25.00",
      obtained_marks: "21.00",
      status: "submitted",
      class_average: "17.4",
      first_shared_at: "2026-10-28T06:00:00+00:00",
      corrected_at: null,
      session_name: "2026-27",
      term_name: null,
      ...over,
    });
    const supabase = signedIn({
      ...family,
      "rpc.parent_child_attendance": registers({}),
      "rpc.parent_child_results": registers({
        [RIYA]: [result({}), result({ test_id: "t2", test_name: "Unit test 2" })],
        // Shared 40 days ago: past the 30 days of "For your information".
        [ARJUN]: [result({ test_id: "t3", first_shared_at: "2026-09-19T06:00:00+00:00" })],
      }),
      "cleared_items.select": (chain: CallRecord[]) => {
        const school = chain.find((c) => c.method === "eq" && c.args[0] === "school_id")?.args[1];
        return { data: school === SCHOOL_A ? [{ item_key: "result:t2:shared" }] : [] };
      },
    });
    const body = await (await GET(req())).json();
    expect(supabase.callsFor("rpc.parent_child_results").map((c) => c.args[0])).toEqual([{ stu: ARJUN }, { stu: RIYA }]);
    expect(body.information).toEqual([
      expect.objectContaining({
        key: "result:t1:shared",
        what: "Riya Sharma's Mathematics result: Unit test 1",
        detail: "21 out of 25 (84%) · Class average 17.4 out of 25",
        href: `/parent/children/${RIYA}#results`,
        studentId: RIYA,
        schoolId: SCHOOL_A,
      }),
    ]);
    expect(body.waiting).toEqual([]);
  });

  it("tells the family their child's remarks were shared, one item a meeting, through the gated function, and leaves out one they cleared", async () => {
    const remark = (over: Record<string, unknown>) => ({
      remark_id: "r1",
      written_by: "Priya Teacher",
      subject: null,
      body: "Settles quickly.",
      written_at: "2026-10-20T05:30:00+00:00",
      shared_at: "2026-10-28T06:00:00+00:00",
      ...over,
    });
    const supabase = signedIn({
      ...family,
      "rpc.parent_child_attendance": registers({}),
      "rpc.parent_child_remarks": registers({
        [RIYA]: [remark({}), remark({ remark_id: "r2", subject: "Mathematics" }), remark({ remark_id: "r3", shared_at: "2026-10-20T06:00:00+00:00" })],
        // Shared 40 days ago: past the 30 days of "For your information".
        [ARJUN]: [remark({ remark_id: "r4", shared_at: "2026-09-19T06:00:00+00:00" })],
      }),
      "cleared_items.select": (chain: CallRecord[]) => {
        const school = chain.find((c) => c.method === "eq" && c.args[0] === "school_id")?.args[1];
        return { data: school === SCHOOL_A ? [{ item_key: `remarks:${RIYA}:2026-10-20T06:00:00+00:00` }] : [] };
      },
    });
    const body = await (await GET(req())).json();
    expect(supabase.callsFor("rpc.parent_child_remarks").map((c) => c.args[0])).toEqual([{ stu: ARJUN }, { stu: RIYA }]);
    expect(body.information).toEqual([
      expect.objectContaining({
        key: `remarks:${RIYA}:2026-10-28T06:00:00+00:00`,
        what: "Riya Sharma's remarks from the parent-teacher meeting",
        detail: "2 remarks · Shared 28 Oct 2026",
        href: `/parent/children/${RIYA}#remarks`,
        studentId: RIYA,
        schoolId: SCHOOL_A,
      }),
    ]);
    expect(body.waiting).toEqual([]);
  });

  it("says the school is closed today by the child's calendar, and tells the family about a calendar change once for both children", async () => {
    const place = { place_from: "2026-04-01", place_to: null, session_starts: "2026-04-01", session_ends: "2027-03-31" };
    const row = (over: Record<string, unknown>) => ({
      ...place,
      kind: "place",
      name: null,
      starts_on: null,
      ends_on: null,
      saturdays: null,
      day_id: null,
      whole_school: null,
      created_at: null,
      ...over,
    });
    const rain = row({
      kind: "closed",
      name: "Heavy rain",
      starts_on: TODAY,
      ends_on: TODAY,
      day_id: "cccccccc-0000-4000-8000-000000000001",
      whole_school: true,
      created_at: "2026-10-28T12:00:00Z",
    });
    const news = (stu: string) => ({ announcement_id: "eeeeeeee-0000-4000-8000-000000000001", what: "School is closed on Thu, 29 Oct 2026: Heavy rain", created_at: "2026-10-28T12:05:00Z", stu });
    const supabase = signedIn({
      ...family,
      "rpc.parent_children_display": {
        data: [
          { student_id: RIYA, school_id: SCHOOL_A, school_name: "Dev School", class_label: "4-A" },
          { student_id: ARJUN, school_id: SCHOOL_A, school_name: "Dev School", class_label: "8-B" },
        ],
      },
      "students.select": {
        data: [
          { id: ARJUN, full_name: "Arjun Sharma", school_id: SCHOOL_A },
          { id: RIYA, full_name: "Riya Sharma", school_id: SCHOOL_A },
        ],
      },
      "rpc.parent_child_attendance": registers({ [ARJUN]: [mark(TODAY, "present", { class_label: "8-B" })] }),
      // Both children's Classes are closed today; Arjun's class came in all the same.
      "rpc.parent_child_calendar": registers({
        [RIYA]: [row({}), row({ kind: "week", saturdays: "all" }), rain],
        [ARJUN]: [row({}), row({ kind: "week", saturdays: "all" }), rain],
      }),
      "rpc.parent_child_calendar_news": registers({ [RIYA]: [news(RIYA)], [ARJUN]: [news(ARJUN)] }),
    });
    const body = await (await GET(req())).json();
    expect(supabase.callsFor("rpc.parent_child_calendar").map((c) => c.args[0])).toEqual([{ stu: ARJUN }, { stu: RIYA }]);
    expect(supabase.callsFor("rpc.parent_child_calendar_news").map((c) => c.args[0])).toEqual([{ stu: ARJUN }, { stu: RIYA }]);
    expect(body.children).toEqual([
      { studentId: ARJUN, schoolId: SCHOOL_A, today: { kind: "marked", status: "present", time: "9:10 am", classLabel: "8-B" } },
      { studentId: RIYA, schoolId: SCHOOL_A, today: { kind: "closed", why: "Heavy rain" } },
    ]);
    expect(body.information).toEqual([
      {
        key: "calendar-news:eeeeeeee-0000-4000-8000-000000000001",
        what: "School is closed on Thu, 29 Oct 2026: Heavy rain",
        detail: "School calendar · For Arjun Sharma and Riya Sharma",
        arrivedAt: "2026-10-28T12:05:00Z",
        href: "/parent/calendar?tab=school",
        action: "See calendar",
        studentId: ARJUN,
        studentIds: [ARJUN, RIYA],
        schoolId: SCHOOL_A,
      },
    ]);
    expect(supabase.callsFor("cleared_items")).toContainEqual(
      expect.objectContaining({ method: "in", args: ["item_key", ["calendar-news:eeeeeeee-0000-4000-8000-000000000001"]] }),
    );
  });

  it("tells the family a child moved Section, and that a Section has a new Class teacher, leaving out what they cleared", async () => {
    const change = (over: Record<string, unknown>) => ({
      kind: "moved",
      ref_id: "dddddddd-0000-4000-8000-000000000001",
      on_day: "2026-10-26",
      section_label: "4-B",
      from_label: "4-A",
      class_teacher: "Kavita Rao",
      arrived_at: "2026-10-25T18:30:00.000Z",
      ...over,
    });
    const supabase = signedIn({
      ...family,
      "rpc.parent_child_attendance": registers({}),
      "rpc.parent_child_changes": registers({
        [RIYA]: [change({})],
        [ARJUN]: [
          change({ kind: "class_teacher", ref_id: "dddddddd-0000-4000-8000-000000000002", on_day: "2026-10-28", section_label: "8-B", from_label: null, class_teacher: "Mohan Das", arrived_at: "2026-10-28T05:00:00.000Z" }),
          change({ kind: "class_teacher", ref_id: "dddddddd-0000-4000-8000-000000000003", on_day: "2026-10-20", section_label: "8-B", from_label: null, class_teacher: "Old News", arrived_at: "2026-10-20T05:00:00.000Z" }),
        ],
      }),
      "cleared_items.select": (chain: CallRecord[]) => {
        const school = chain.find((c) => c.method === "eq" && c.args[0] === "school_id")?.args[1];
        return { data: school === SCHOOL_B ? [{ item_key: `class-teacher:${ARJUN}:dddddddd-0000-4000-8000-000000000003` }] : [] };
      },
    });
    const body = await (await GET(req())).json();
    expect(supabase.callsFor("rpc.parent_child_changes").map((c) => c.args[0])).toEqual([{ stu: ARJUN }, { stu: RIYA }]);
    expect(body.information).toEqual([
      expect.objectContaining({
        key: `class-teacher:${ARJUN}:dddddddd-0000-4000-8000-000000000002`,
        what: "Mohan Das is Arjun Sharma's Class teacher",
        detail: "8-B, from 28 Oct 2026",
        href: "/parent/guide",
        studentId: ARJUN,
        schoolId: SCHOOL_B,
      }),
      expect.objectContaining({
        key: `moved:${RIYA}:dddddddd-0000-4000-8000-000000000001`,
        what: "Riya Sharma moved to 4-B",
        detail: "From 4-A on 26 Oct 2026 · Class teacher: Kavita Rao",
        href: "/parent/guide",
        studentId: RIYA,
        schoolId: SCHOOL_A,
      }),
    ]);
  });

  it("Riya's and Arjun's mother reads each school's new update in Rahat under For your information, read for the parent side of each school, and leaves out the one she cleared (F-285)", async () => {
    const update = (id: string, title: string, released_at: string, release = "full") => ({ id, title, words: `${title}.`, release, released_at });
    const supabase = signedIn({
      ...family,
      ...stillThere([RIYA, ARJUN]),
      "rpc.parent_child_attendance": registers({}),
      "rpc.my_rahat_updates": (chain: CallRecord[]) => {
        const school = (chain[0]?.args[0] as { p_school: string }).p_school;
        return {
          data:
            school === SCHOOL_A
              ? [update("eeeeeeee-0000-4000-8000-00000000000a", "Fees by UPI", "2026-10-28T06:00:00Z", "beta")]
              : [update("eeeeeeee-0000-4000-8000-00000000000b", "Cleared one", "2026-10-27T06:00:00Z")],
        };
      },
      "cleared_items.select": (chain: CallRecord[]) => {
        const school = chain.find((c) => c.method === "eq" && c.args[0] === "school_id")?.args[1];
        return { data: school === SCHOOL_B ? [{ item_key: "rahat-update:eeeeeeee-0000-4000-8000-00000000000b" }] : [] };
      },
    });
    const body = await (await GET(req())).json();
    expect(supabase.callsFor("rpc.my_rahat_updates").map((c) => c.args[0])).toEqual([
      { p_school: SCHOOL_B, p_side: "parent" },
      { p_school: SCHOOL_A, p_side: "parent" },
    ]);
    expect(body.information).toEqual([
      {
        key: "rahat-update:eeeeeeee-0000-4000-8000-00000000000a",
        what: "New in Rahat: Fees by UPI",
        detail: "New updates in Rahat · Beta",
        arrivedAt: "2026-10-28T06:00:00Z",
        href: "/parent/updates",
        action: "See updates",
        studentId: RIYA,
        studentIds: [RIYA],
        schoolId: SCHOOL_A,
      },
    ]);
    // A new update never adds to the bell's count, as nothing else under For your information does.
    expect(bellCount(body.waiting, TODAY)).toBe(0);
  });

  it("Arjun has left Other School: neither his school's updates nor a thank-you there is asked for, and no update is put on his page, though his mother still reads his own pages (F-285)", async () => {
    const supabase = signedIn({
      ...family,
      ...stillThere([RIYA]),
      "rpc.parent_child_attendance": registers({}),
      "rpc.my_rahat_updates": { data: [{ id: "eeeeeeee-0000-4000-8000-00000000000c", title: "Fees by UPI", words: "Pay by UPI.", release: "full", released_at: "2026-10-28T06:00:00Z" }] },
    });
    const body = await (await GET(req())).json();
    expect(supabase.callsFor("rpc.my_rahat_updates").map((c) => c.args[0])).toEqual([{ p_school: SCHOOL_A, p_side: "parent" }]);
    expect(supabase.callsFor("rpc.my_rahat_update_thanks").map((c) => c.args[0])).toEqual([{ p_school: SCHOOL_A, p_side: "parent" }]);
    expect(body.information.map((i: { studentIds: string[] }) => i.studentIds)).toEqual([[RIYA]]);
  });

  it("Riya is still at Dev School and her brother Kabir has left it: the school's updates are asked for once, for her, and stand on her page alone, not on his (F-285)", async () => {
    const KABIR = "77777777-6666-5555-4444-333333333333";
    const supabase = signedIn({
      "rpc.parent_children_display": {
        data: [
          { student_id: KABIR, school_id: SCHOOL_A, school_name: "Dev School", class_label: "8-B", at_school: false },
          { student_id: RIYA, school_id: SCHOOL_A, school_name: "Dev School", class_label: "4-A", at_school: true },
        ],
      },
      "students.select": {
        data: [
          { id: KABIR, full_name: "Kabir Sharma", school_id: SCHOOL_A },
          { id: RIYA, full_name: "Riya Sharma", school_id: SCHOOL_A },
        ],
      },
      "rpc.parent_child_attendance": registers({}),
      "rpc.my_rahat_updates": { data: [{ id: "eeeeeeee-0000-4000-8000-00000000000d", title: "Fees by UPI", words: "Pay by UPI.", release: "full", released_at: "2026-10-28T06:00:00Z" }] },
    });
    const body = await (await GET(req())).json();
    expect(body.children.map((c: { studentId: string }) => c.studentId)).toEqual([KABIR, RIYA]);
    expect(supabase.callsFor("rpc.my_rahat_updates").map((c) => c.args[0])).toEqual([{ p_school: SCHOOL_A, p_side: "parent" }]);
    expect(supabase.callsFor("rpc.my_rahat_update_thanks").map((c) => c.args[0])).toEqual([{ p_school: SCHOOL_A, p_side: "parent" }]);
    expect(body.information.map((i: { key: string; studentId: string; studentIds: string[] }) => [i.key, i.studentId, i.studentIds])).toEqual([
      ["rahat-update:eeeeeeee-0000-4000-8000-00000000000d", RIYA, [RIYA]],
    ]);
  });

  it("Riya's mother, whose own feedback at Riya's school asked for its update, reads that on its item and not on the school's other update, read for the parent side of each school (b68)", async () => {
    const UPDATE = "eeeeeeee-0000-4000-8000-00000000000c";
    const OTHER = "eeeeeeee-0000-4000-8000-00000000000e";
    const supabase = signedIn({
      ...family,
      ...stillThere([RIYA, ARJUN]),
      "rpc.parent_child_attendance": registers({}),
      "rpc.my_rahat_updates": (chain: CallRecord[]) => {
        const school = (chain[0]?.args[0] as { p_school: string }).p_school;
        return { data: school === SCHOOL_A ? [{ id: UPDATE, title: "Missed lessons", words: "See each missed lesson.", release: "full", released_at: "2026-10-28T06:00:00Z" }, { id: OTHER, title: "Fees by UPI", words: "Pay by UPI.", release: "full", released_at: "2026-10-27T06:00:00Z" }] : [] };
      },
      "rpc.my_rahat_update_thanks": (chain: CallRecord[]) => {
        const school = (chain[0]?.args[0] as { p_school: string }).p_school;
        return { data: school === SCHOOL_A ? [{ id: UPDATE }] : [] };
      },
    });
    const body = await (await GET(req())).json();
    expect(supabase.callsFor("rpc.my_rahat_update_thanks").map((c) => c.args[0])).toEqual([
      { p_school: SCHOOL_B, p_side: "parent" },
      { p_school: SCHOOL_A, p_side: "parent" },
    ]);
    expect(body.information).toEqual([
      expect.objectContaining({ key: `rahat-update:${UPDATE}`, detail: "New updates in Rahat · Your feedback asked for this", schoolId: SCHOOL_A }),
      expect.objectContaining({ key: `rahat-update:${OTHER}`, detail: "New updates in Rahat", schoolId: SCHOOL_A }),
    ]);
  });

  it("a failed read of a school's updates, or of its thank-you, fails the lists, never shows them empty", async () => {
    signedIn({ ...family, ...stillThere([RIYA, ARJUN]), "rpc.parent_child_attendance": registers({}), "rpc.my_rahat_updates": { data: null, error: { message: "boom" } } });
    const res = await GET(req());
    expect(res.status).toBe(502);
    signedIn({ ...family, ...stillThere([RIYA, ARJUN]), "rpc.parent_child_attendance": registers({}), "rpc.my_rahat_update_thanks": { data: null, error: { message: "boom" } } });
    expect((await GET(req())).status).toBe(502);
  });

  it("Riya's mother reads today's substitution in 4-A under For your information, through the gated function, and her bell's count does not go up (C-4, audit F-281)", async () => {
    const sub = (over: Record<string, unknown>) => ({
      ref_id: "cccccccc-0000-4000-8000-000000000001",
      on_day: TODAY,
      section_label: "4-A",
      subject: "Maths",
      period: "Period 2",
      starts_at: "08:40:00",
      kind: "substitute",
      substitute: "Mr Arun",
      arrived_at: "2026-10-28T18:30:00.000Z",
      ...over,
    });
    const supabase = signedIn({
      ...family,
      "rpc.parent_child_attendance": registers({}),
      "rpc.parent_child_substitutions": registers({ [RIYA]: [sub({})] }),
    });
    const body = await (await GET(req())).json();
    expect(supabase.callsFor("rpc.parent_child_substitutions").map((c) => c.args[0])).toEqual([{ stu: ARJUN }, { stu: RIYA }]);
    expect(body.information).toEqual([
      expect.objectContaining({
        key: `substitution:${RIYA}:cccccccc-0000-4000-8000-000000000001`,
        what: "Maths, Period 2: taken today by Mr Arun as substitute",
        detail: "Riya Sharma, 4-A",
        studentId: RIYA,
        schoolId: SCHOOL_A,
      }),
    ]);
    // The bell counts what waits for her (app/parent/ParentLists.tsx): nothing.
    expect(body.waiting).toEqual([]);
    expect(bellCount(body.waiting, body.today)).toBe(0);
    // Cleared, it stays cleared.
    expect(supabase.callsFor("cleared_items")).toContainEqual(
      expect.objectContaining({ method: "in", args: ["item_key", [`substitution:${RIYA}:cccccccc-0000-4000-8000-000000000001`]] }),
    );
  });

  it("gives Riya's mother one notification for each piece of homework, and Clear on the Hindi one leaves the Maths one (Harsh, 22 December 2026)", async () => {
    const HINDI = "11111111-0000-4000-8000-000000000001";
    const MATHS = "22222222-0000-4000-8000-000000000002";
    const piece = (over: Record<string, unknown>) => ({
      homework_id: HINDI,
      teaching_group_id: "33333333-0000-4000-8000-000000000003",
      subject: "Hindi",
      body: "Write page 12 again",
      due_on: "2026-11-02",
      set_by_name: "Mrs Rao",
      set_at: "2026-10-29T06:00:00Z",
      changed_at: null,
      files: [],
      ...over,
    });
    const rows = { [RIYA]: [piece({}), piece({ homework_id: MATHS, subject: "Maths", body: "The sum sheet", set_by_name: "Mr Khan" })] };
    const responses = { ...family, "rpc.parent_child_attendance": registers({}), "rpc.parent_child_homework": registers(rows) };
    const supabase = signedIn(responses);
    const body = await (await GET(req())).json();
    expect(supabase.callsFor("rpc.parent_child_homework").map((c) => c.args[0])).toEqual([{ stu: ARJUN }, { stu: RIYA }]);
    expect(body.waiting).toEqual([
      expect.objectContaining({ key: `homework:${RIYA}:${HINDI}`, what: "Hindi homework for Riya Sharma", dueOn: "2026-11-02", studentId: RIYA, schoolId: SCHOOL_A }),
      expect.objectContaining({ key: `homework:${RIYA}:${MATHS}`, what: "Maths homework for Riya Sharma", dueOn: "2026-11-02", studentId: RIYA, schoolId: SCHOOL_A }),
    ]);
    expect(bellCount(body.waiting, body.today)).toBe(2);
    expect(body.information).toEqual([]);

    // She clears the Hindi one: it was asked for by its key, and stays away.
    const later = signedIn({
      ...responses,
      "cleared_items.select": (chain: CallRecord[]) => {
        const keys = chain.find((c) => c.method === "in")?.args[1] as string[];
        return { data: keys.filter((k) => k === `homework:${RIYA}:${HINDI}`).map((item_key) => ({ item_key })) };
      },
    });
    const next = await (await GET(req())).json();
    expect(later.callsFor("cleared_items").length).toBeGreaterThan(0);
    expect(next.waiting.map((i: { key: string }) => i.key)).toEqual([`homework:${RIYA}:${MATHS}`]);

    // Or she hands the Hindi one in through Rahat, and it leaves by itself.
    const handedIn = (homework_id: string, at: string | null) => ({ homework_id, can_hand_in: true, handed_in_at: at, changed_at: null, files: [] });
    signedIn({ ...responses, "rpc.parent_child_handed_in": registers({ [RIYA]: [handedIn(HINDI, "2026-10-30T09:00:00Z"), handedIn(MATHS, null)] }) });
    const after = await (await GET(req())).json();
    expect(after.waiting.map((i: { key: string }) => i.key)).toEqual([`homework:${RIYA}:${MATHS}`]);
  });

  it("Riya's mother reads that Riya went to the medical room, through the gated function, for each child and not once she cleared it", async () => {
    const visit = {
      id: "dddddddd-0000-4000-8000-000000000001",
      came_at: `${TODAY}T05:10:00+00:00`,
      reason: "headache",
      details: null,
      given: "Water and rest",
      outcome: "back_to_class",
      left_at: `${TODAY}T05:25:00+00:00`,
      written_by_name: "Ms Joseph",
      reason_kept_back: false,
      in_error_at: null,
    };
    const key = `family-medical-visit:${visit.id}:back_to_class`;
    const answers = {
      ...family,
      "rpc.parent_child_attendance": registers({}),
      "rpc.family_medical_visits": (chain: CallRecord[]) => ({ data: (chain[0]?.args[0] as { p_student: string }).p_student === RIYA ? [visit] : [] }),
    };
    const supabase = signedIn(answers);
    const body = await (await GET(req())).json();
    expect(supabase.callsFor("rpc.family_medical_visits").map((c) => c.args[0])).toEqual([{ p_student: ARJUN }, { p_student: RIYA }]);
    expect(body.information).toEqual([
      expect.objectContaining({ key, what: "Riya Sharma went to the medical room", studentId: RIYA, schoolId: SCHOOL_A, href: `/parent/children/${RIYA}?visit=${visit.id}#medical-room` }),
    ]);
    signedIn({ ...answers, "cleared_items.select": { data: [{ item_key: key }] } });
    expect((await (await GET(req())).json()).information).toEqual([]);
  });

  it("tells the family a document reached them or was corrected, through the gated function, never where its file is kept, and leaves out one they cleared", async () => {
    const doc = (over: Record<string, unknown>) => ({
      id: "ffffffff-0000-4000-8000-000000000001",
      kind: "certificate",
      number: "DPS/CT/2026-27/0001",
      title: "Bonafide certificate",
      issued_on: "2026-10-28",
      storage_path: "s/issued/f1.pdf",
      shown_at: "2026-10-28T06:00:00+00:00",
      replaces: null,
      replaced_by: null,
      ...over,
    });
    const byChild: Record<string, unknown[]> = {
      [RIYA]: [
        doc({ id: "ffffffff-0000-4000-8000-000000000002", number: "DPS/CT/2026-27/0002", replaces: "DPS/CT/2026-27/0001", shown_at: "2026-10-29T06:00:00+00:00" }),
        doc({ replaced_by: "DPS/CT/2026-27/0002" }),
      ],
      [ARJUN]: [doc({ id: "ffffffff-0000-4000-8000-000000000003", kind: "letter", title: "Letter about the trip", number: "DPS/LT/2026-27/0001" })],
    };
    const supabase = signedIn({
      ...family,
      "rpc.parent_child_attendance": registers({}),
      "rpc.parent_child_documents": (chain: CallRecord[]) => ({ data: byChild[(chain[0]?.args[0] as { p_student: string }).p_student] ?? [] }),
      "cleared_items.select": (chain: CallRecord[]) => {
        const school = chain.find((c) => c.method === "eq" && c.args[0] === "school_id")?.args[1];
        return { data: school === SCHOOL_B ? [{ item_key: "document:ffffffff-0000-4000-8000-000000000003" }] : [] };
      },
    });
    const body = await (await GET(req())).json();
    expect(supabase.callsFor("rpc.parent_child_documents").map((c) => c.args[0])).toEqual([{ p_student: ARJUN }, { p_student: RIYA }]);
    expect(body.information).toEqual([
      expect.objectContaining({
        key: "document:ffffffff-0000-4000-8000-000000000002",
        what: "A corrected document for Riya Sharma: Bonafide certificate",
        detail: "DPS/CT/2026-27/0002 replaces DPS/CT/2026-27/0001",
        href: `/parent/children/${RIYA}#documents`,
        studentId: RIYA,
        schoolId: SCHOOL_A,
      }),
      expect.objectContaining({
        key: "document:ffffffff-0000-4000-8000-000000000001",
        what: "A document for Riya Sharma: Bonafide certificate",
        detail: "DPS/CT/2026-27/0001 · Issued 28 Oct 2026",
      }),
    ]);
    expect(JSON.stringify(body)).not.toContain("issued/");
    expect(body.waiting).toEqual([]);
  });

  it("puts today's meeting in Waiting for you until it ends, and hands it on for the bar, with the read's moment", async () => {
    const meeting = {
      school_id: SCHOOL_A,
      student_id: RIYA,
      meeting_id: "cccccccc-0000-4000-8000-000000000001",
      title: "Olympiad Maths class",
      note: "",
      link: "https://meet.google.com/abc-defg-hij",
      place: null,
      starts_on: TODAY,
      starts_at: "16:00:00",
      minutes: 60,
      weekdays: [],
      until_on: null,
      organiser_name: "Mrs Sharma",
      organiser_left_on: null,
      invited_at: "2026-10-28T10:00:00Z",
      changed_at: null,
      cancelled_at: null,
      days_off: [],
      family_cant_come: [],
    };
    signedIn({ ...family, "rpc.parent_child_attendance": registers({}), "rpc.parent_meetings": { data: [meeting] } });
    const body = await (await GET(req())).json();
    expect(body.waiting).toEqual([
      expect.objectContaining({
        key: "meeting-today:cccccccc-0000-4000-8000-000000000001:2026-10-29",
        what: "Olympiad Maths class",
        detail: "Today, 4 pm to 5 pm · For Riya Sharma",
        dueOn: TODAY,
        href: "/parent/calendar?on=2026-10-29",
        studentId: RIYA,
        studentIds: [RIYA],
        schoolId: SCHOOL_A,
      }),
    ]);
    expect(body.meetingsToday).toEqual({
      readAt: NOW.toISOString(),
      slots: [expect.objectContaining({ title: "Olympiad Maths class", join: "Join Meet", startsAt: "2026-10-29T10:30:00.000Z", whose: "For Riya Sharma" })],
    });
    signedIn({ ...family, "rpc.parent_child_attendance": registers({}), "rpc.parent_meetings": { data: [{ ...meeting, family_cant_come: [TODAY] }] } });
    const cant = await (await GET(req())).json();
    expect(cant.waiting).toEqual([]);
    expect(cant.meetingsToday.slots).toEqual([]);
  });

  it("check 7: tells the family the school didn't receive a payment it said it made, with the school's note, for that child only", async () => {
    const supabase = signedIn({
      ...family,
      "rpc.parent_child_attendance": registers({}),
      "fee_pay_claims.select": {
        data: [
          { id: "c1", student_id: RIYA, amount: "7000.00", reference: "412345678901", status_note: "Not in our statement", status_at: `${TODAY}T06:00:00+00:00` },
        ],
      },
    });
    const body = await (await GET(req())).json();
    expect(supabase.callsFor("fee_pay_claims")).toContainEqual(expect.objectContaining({ method: "eq", args: ["status", "not_received"] }));
    expect(body.information).toEqual([
      expect.objectContaining({
        key: "fee-claim:c1:not-received",
        what: "The school didn't receive your payment of ₹7,000 for Riya Sharma",
        detail: "Reference 412345678901 · The school's note: Not in our statement",
        href: "/parent/fees",
        studentId: RIYA,
        schoolId: SCHOOL_A,
      }),
    ]);
  });

  it("Riya's mother finds 'Check Riya's details' in Waiting for you while they are Unconfirmed, with the school's ask to check the address; Arjun, who has left, is not asked (the families plan, P5; checks 6 and 7)", async () => {
    const supabase = signedIn({
      ...family,
      "rpc.parent_children_display": {
        data: [
          { student_id: RIYA, school_id: SCHOOL_A, school_name: "Dev School", class_label: "4-A", at_school: true },
          { student_id: ARJUN, school_id: SCHOOL_B, school_name: "Other School", class_label: "8-B", at_school: false },
        ],
      },
      "rpc.child_details_confirmation": {
        data: [{ needed_since: "2026-03-31T18:30:00Z", reason: null, confirmed_at: null, confirmed_by_name: null, confirmed_by_relation: null }],
      },
      "rpc.child_detail_checks": {
        data: [{ id: "k1", field: "address", note: "The pin code looks wrong", asked_by_name: "Mrs Gupta", asked_at: "2026-10-27T05:00:00Z" }],
      },
    });
    const body = await (await GET(req())).json();
    const items = body.waiting.filter((w: { key: string }) => w.key.startsWith("child-details-check:"));
    expect(items).toEqual([
      expect.objectContaining({
        key: `child-details-check:${RIYA}`,
        what: "Check Riya's details",
        detail: "To check: Address",
        arrivedOn: "2026-10-27",
        href: `/parent/children/${RIYA}#details`,
        action: "Check",
        studentId: RIYA,
      }),
    ]);
    expect(supabase.callsFor("rpc.child_details_confirmation").map((c) => c.args[0])).toEqual([{ p_student: RIYA }]);
    expect(supabase.callsFor("rpc.child_detail_checks").map((c) => c.args[0])).toEqual([{ p_student: RIYA }]);
  });

  it("tells Riya's mother her grandfather collected Riya early, with the ID the office checked, and a wrong entry in its place (docs/early-collection.md)", async () => {
    const supabase = signedIn({
      ...family,
      "rpc.parent_child_attendance": registers({}),
      "early_collections.select": {
        data: [
          {
            id: "e1",
            student_id: RIYA,
            collected_at: `${TODAY}T06:12:00+00:00`,
            collector_name: "Ramesh Sharma",
            collector_relation: "Grandfather",
            id_checked: "photo_id",
            recorded_by_name: "Mrs Kapoor",
            in_error_at: null,
          },
          {
            id: "e0",
            student_id: RIYA,
            collected_at: "2026-10-27T05:00:00+00:00",
            collector_name: "Meena Sharma",
            collector_relation: null,
            id_checked: "parent_card",
            recorded_by_name: "Mrs Kapoor",
            in_error_at: "2026-10-27T05:20:00+00:00",
          },
        ],
      },
    });
    const body = await (await GET(req())).json();
    expect(supabase.callsFor("early_collections")).toContainEqual(expect.objectContaining({ method: "gte", args: ["collected_on", "2026-09-30"] }));
    expect(body.information).toEqual([
      expect.objectContaining({
        key: "early-collection:e1",
        what: "Ramesh Sharma (grandfather) collected Riya at 11:42 am",
        detail: "Another photo ID checked at reception by Mrs Kapoor.",
        href: `/parent/children/${RIYA}#early-collection`,
        studentId: RIYA,
        schoolId: SCHOOL_A,
      }),
      expect.objectContaining({
        key: "early-collection:e0:wrong-entry",
        what: "The school's record that Riya was collected at 10:30 am was a wrong entry",
        detail: "The office marked it a wrong entry.",
      }),
    ]);
    expect(body.waiting).toEqual([]);
  });

  it("a collection Riya's mother cleared stays cleared, and the office's wrong entry of it still reaches her (docs/early-collection.md)", async () => {
    const row = {
      id: "e1",
      student_id: RIYA,
      collected_at: `${TODAY}T06:12:00+00:00`,
      collector_name: "Ramesh Sharma",
      collector_relation: "Grandfather",
      id_checked: "photo_id",
      recorded_by_name: "Mrs Kapoor",
      in_error_at: null as string | null,
    };
    /** cleared_items answers only for the keys the route asks about, as the database does. */
    const clearedFirst = (chain: CallRecord[]) => {
      const asked = (chain.find((c) => c.method === "in")?.args[1] ?? []) as string[];
      return { data: asked.filter((k) => k === "early-collection:e1").map((item_key) => ({ item_key })) };
    };
    const asCleared = signedIn({ ...family, "rpc.parent_child_attendance": registers({}), "early_collections.select": { data: [row] }, "cleared_items.select": clearedFirst });
    const before = await (await GET(req())).json();
    expect(asCleared.callsFor("cleared_items")).toContainEqual(expect.objectContaining({ method: "in", args: ["item_key", expect.arrayContaining(["early-collection:e1"])] }));
    expect(before.information).toEqual([]);

    const marked = signedIn({
      ...family,
      "rpc.parent_child_attendance": registers({}),
      "early_collections.select": { data: [{ ...row, in_error_at: `${TODAY}T06:20:00+00:00` }] },
      "cleared_items.select": clearedFirst,
    });
    const after = await (await GET(req())).json();
    expect(marked.callsFor("cleared_items").length).toBeGreaterThan(0);
    expect(after.information).toEqual([
      expect.objectContaining({ key: "early-collection:e1:wrong-entry", what: "The school's record that Riya was collected at 11:42 am was a wrong entry" }),
    ]);
  });

  it("check 12: tells the family their child's bus stop is at another time for some days, with the reason, for that child only, and leaves out one they cleared", async () => {
    const saved = "2026-10-28T04:30:00+00:00";
    const change = (student_id: string) => ({
      student_id,
      changed_at: saved,
      reason: "The road to Sector 21 is dug up",
      trip: "to_school",
      valid_from: "2026-11-02",
      valid_to: "2026-11-06",
      was_bus: "Bus 4",
      was_stop: "Sector 21 market",
      was_at: "07:05:00",
      bus: "Bus 4",
      stop: "Sector 21 market",
      at: "06:55:00",
    });
    // A mother who also keeps the school's transport may read every child's change; her family's lists hold only her own child's.
    const bus = (chain: CallRecord[]) => ({
      data: (chain[0]?.args[0] as { p_school: string }).p_school === SCHOOL_A ? [change(RIYA), change("some-other-child")] : [],
    });
    const supabase = signedIn({ ...family, "rpc.parent_child_attendance": registers({}), "rpc.bus_rides_changed": bus });
    const body = await (await GET(req())).json();
    expect(body.waiting).toEqual([]);
    expect(body.information).toEqual([
      {
        key: `bus-change:${RIYA}:${Date.parse(saved)}`,
        what: "Change to Riya Sharma's school bus",
        detail: null,
        lines: ["To school, 2 November 2026 to 6 November 2026: Bus 4, Sector 21 market at 6:55 am instead of 7:05 am", "Reason: The road to Sector 21 is dug up"],
        arrivedAt: saved,
        href: `/parent/children/${RIYA}#bus`,
        action: "See bus",
        studentId: RIYA,
        schoolId: SCHOOL_A,
      },
    ]);
    // Each school is asked for the 30 days the list holds, and for the family's own children there.
    const asked = supabase.callsFor("rpc.bus_rides_changed");
    expect(asked.filter((c) => c.method === "rpc").map((c) => c.args[0])).toEqual([
      { p_school: SCHOOL_B, p_since: "2026-09-30T00:00:00+05:30" },
      { p_school: SCHOOL_A, p_since: "2026-09-30T00:00:00+05:30" },
    ]);
    expect(asked.filter((c) => c.method === "in").map((c) => c.args)).toEqual([
      ["student_id", [ARJUN]],
      ["student_id", [RIYA]],
    ]);

    signedIn({
      ...family,
      "rpc.parent_child_attendance": registers({}),
      "rpc.bus_rides_changed": bus,
      "cleared_items.select": { data: [{ item_key: `bus-change:${RIYA}:${Date.parse(saved)}` }] },
    });
    expect((await (await GET(req())).json()).information).toEqual([]);
  });

  it("is a 502, never empty lists, when any read fails", async () => {
    for (const broken of [
      "rpc.parent_children_display",
      "rpc.my_own_children",
      "students.select",
      "rpc.parent_child_attendance",
      "rpc.parent_notices",
      "rpc.parent_child_results",
      "rpc.parent_child_remarks",
      "rpc.parent_child_calendar",
      "rpc.parent_child_calendar_news",
      "rpc.parent_child_changes",
      "rpc.parent_child_substitutions",
      "rpc.parent_child_documents",
      "rpc.parent_child_certificate_requests",
      "rpc.parent_child_homework",
      "rpc.parent_child_handed_in",
      "fee_pay_claims.select",
      "early_collections.select",
      "rpc.bus_rides_changed",
      "rpc.family_medical_visits",
      "cleared_items.select",
      "rpc.child_details_confirmation",
      "rpc.child_detail_checks",
    ]) {
      signedIn({
        ...family,
        // Riya is at the school, so her confirmation and open checks are read too.
        "rpc.parent_children_display": { data: family["rpc.parent_children_display"].data.map((row) => ({ ...row, at_school: true })) },
        "rpc.parent_child_attendance": registers({ [RIYA]: [mark(TODAY, "absent")] }),
        [broken]: { error: { message: "boom" } },
      });
      const res = await GET(req());
      expect(res.status, broken).toBe(502);
      expect(await res.json()).toEqual({ ok: false, error: "Couldn't load right now. Try again in a moment." });
    }
  });

  it("tells the family a certificate they asked for was declined, with the school's reason, until they clear it", async () => {
    const row = {
      id: "ffffffff-0000-4000-8000-0000000000c1", certificate: "Bonafide certificate", purpose: "her passport", asked_by_name: "Sunil Sharma", asked_at: "2026-10-27T06:00:00+00:00",
      being_made: false, taken_back_at: null, closed_at: "2026-10-28T06:00:00+00:00", outcome: "declined", reply: "Please bring her birth certificate first.", issued_number: null,
    };
    const answers = {
      ...family,
      "rpc.parent_child_attendance": registers({}),
      "rpc.parent_child_certificate_requests": (chain: CallRecord[]) => ({ data: (chain[0]?.args[0] as { stu: string }).stu === RIYA ? [row] : [] }),
    };
    signedIn(answers);
    expect((await (await GET(req())).json()).information).toEqual([
      expect.objectContaining({ key: `certificate-answer:${row.id}`, detail: "Reason: Please bring her birth certificate first.", href: `/parent/children/${RIYA}#certificates`, studentId: RIYA, schoolId: SCHOOL_A }),
    ]);
    signedIn({ ...answers, "cleared_items.select": { data: [{ item_key: `certificate-answer:${row.id}` }] } });
    expect((await (await GET(req())).json()).information).toEqual([]);
  });

  it("never hands on the teacher's note, even if the function were widened", async () => {
    signedIn({
      ...family,
      "rpc.parent_child_attendance": registers({ [RIYA]: [mark(TODAY, "absent", { notes: "STAFF-ONLY-NOTE" })] }),
    });
    const text = await (await GET(req())).text();
    expect(text).not.toContain("STAFF-ONLY-NOTE");
  });

  it("tells the family to choose clubs for the child the school asks about, until they have, and later which club the child got, through the gated functions, and leaves out what they cleared", async () => {
    const club = (group_id: string, name: string, more: object = {}) => ({
      round_id: "round-1", last_day: "2026-11-30", group_id, name, note: null, about: "a", learns: "b", places: null, in_charge: [], is_new: false,
      choice: null, answered: false, chosen_at: null, chosen_by_name: null, chosen_by_relation: null, places_by: "draw", take_turns: false, ...more,
    });
    const asked = { [RIYA]: [club("chess", "Chess Club"), club("music", "Music"), club("robotics", "Robotics", { is_new: true })] };
    const placed = { [ARJUN]: [{ round_id: "round-0", placed_at: "2026-10-28T09:00:00Z", group_id: "music", name: "Music", note: null, choice: 2 }] };
    const supabase = signedIn({ ...family, "rpc.parent_club_choices": registers(asked), "rpc.parent_club_places": registers(placed) });
    const body = await (await GET(req())).json();
    expect(body.waiting).toEqual([
      expect.objectContaining({ key: `club-choice:round-1:${RIYA}`, what: "Choose Riya's clubs", detail: "A first, a second and a third choice · New: Robotics", dueOn: "2026-11-30", studentId: RIYA, schoolId: SCHOOL_A, href: `/parent/children/${RIYA}/clubs` }),
    ]);
    expect(bellCount(body.waiting, TODAY)).toBe(1);
    expect(body.information).toEqual([
      expect.objectContaining({ key: `club-place:round-0:${ARJUN}`, what: "Arjun Sharma is in Music", detail: "Your second choice", studentId: ARJUN, schoolId: SCHOOL_B }),
    ]);
    for (const fn of ["parent_club_choices", "parent_club_places"]) {
      expect(supabase.callsFor(`rpc.${fn}`).map((c) => (c.args[0] as { stu: string }).stu).sort(), fn).toEqual([RIYA, ARJUN].sort());
    }

    const said = { answered: true, chosen_at: "2026-10-29T06:00:00Z", chosen_by_name: "Pooja Sharma" };
    signedIn({
      ...family,
      "rpc.parent_club_choices": registers({ [RIYA]: asked[RIYA]!.map((c, i) => ({ ...c, ...said, choice: i + 1 })) }),
      "rpc.parent_club_places": registers(placed),
      "cleared_items.select": { data: [{ item_key: `club-place:round-0:${ARJUN}` }] },
    });
    expect(await (await GET(req())).json()).toMatchObject({ waiting: [], information: [] });

    for (const fn of ["parent_club_choices", "parent_club_places"]) {
      signedIn({ ...family, [`rpc.${fn}`]: { error: { message: "down" } } });
      expect((await GET(req())).status, fn).toBe(502);
    }
  });
});
