import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

// The welcome guide for a parent (docs/admissions.md, step 11). Which children
// a parent gets is parent_welcome_guides()'s rule, proven in the isolation
// suite; here: the auth gate, the grouping, the links and the refusals.
const { mockResolveApiSession, mockCreateAdminClient, mockSign } = vi.hoisted(() => ({
  mockResolveApiSession: vi.fn(),
  mockCreateAdminClient: vi.fn(),
  mockSign: vi.fn(),
}));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: mockCreateAdminClient }));

import { GET } from "./route";

const S1 = "school-1";
const S2 = "school-2";
const PATH = (n: number) => `${S1}/book-lists/class-4/list-1-${n}.jpg`;

function row(over: Record<string, unknown> = {}) {
  return {
    student_id: "stu-1",
    student_name: "Meera Iyer",
    school_id: S1,
    school_name: "Sunrise Public School",
    class_label: "4-A",
    class_name: "Class IV",
    class_teacher: "Kavita Rao",
    timings: "7:45 am to 2 pm.",
    first_day: "",
    uniform: "Shah Uniforms, Main Market.",
    contacts: "",
    guide_updated_at: "2026-10-06T07:00:00Z",
    book_list: [
      { n: 1, path: PATH(1), type: "image/jpeg" },
      { n: 2, path: PATH(2), type: "image/jpeg" },
    ],
    book_list_uploaded_at: "2026-10-06T07:30:00Z",
    ...over,
  };
}

function signedIn(responses: MockResponses = {}) {
  const userId = `p-${Math.random()}`;
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}

const req = () => new Request("http://localhost/api/parent/guide");

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockSign.mockImplementation(async (paths: string[], seconds: number) => ({
    data: paths.map((p) => ({ path: p, signedUrl: `https://files.test/${p}?for=${seconds}` })),
    error: null,
  }));
  mockCreateAdminClient.mockReturnValue({ storage: { from: () => ({ createSignedUrls: mockSign }) } });
});

describe("GET /api/parent/guide", () => {
  it("401s when signed out and never touches the database", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    const res = await GET(req());
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ ok: false, error: "Sign in again." });
  });

  it("gives each school's guide once, with each child's Class teacher and book list as ten-minute links", async () => {
    const supabase = signedIn({
      "rpc.parent_welcome_guides": {
        data: [
          row({ student_id: "stu-2", student_name: "Arjun Iyer", class_label: null, class_teacher: null, book_list: null, book_list_uploaded_at: null }),
          row(),
          // Another school that hasn't written a guide or uploaded a list.
          row({
            student_id: "stu-3",
            student_name: "Diya Iyer",
            school_id: S2,
            school_name: "Gyan Bharti Vidyalaya",
            timings: null,
            first_day: null,
            uniform: null,
            contacts: null,
            guide_updated_at: null,
            book_list: null,
            book_list_uploaded_at: null,
          }),
        ],
      },
    });
    const res = await GET(req());
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    const body = await res.json();
    expect(supabase.callsFor("rpc.parent_welcome_guides")).toHaveLength(1);
    expect(body).toEqual({
      ok: true,
      linkMinutes: 10,
      schools: [
        {
          schoolId: S2,
          schoolName: "Gyan Bharti Vidyalaya",
          guide: null,
          children: [{ id: "stu-3", fullName: "Diya Iyer", classLabel: "4-A", className: "Class IV", classTeacher: "Kavita Rao", bookList: null }],
        },
        {
          schoolId: S1,
          schoolName: "Sunrise Public School",
          guide: { timings: "7:45 am to 2 pm.", firstDay: "", uniform: "Shah Uniforms, Main Market.", contacts: "", updatedAt: "2026-10-06T07:00:00Z" },
          children: [
            { id: "stu-2", fullName: "Arjun Iyer", classLabel: null, className: "Class IV", classTeacher: null, bookList: null },
            {
              id: "stu-1",
              fullName: "Meera Iyer",
              classLabel: "4-A",
              className: "Class IV",
              classTeacher: "Kavita Rao",
              bookList: {
                uploadedAt: "2026-10-06T07:30:00Z",
                pages: [
                  { n: 1, type: "image/jpeg", url: `https://files.test/${PATH(1)}?for=600` },
                  { n: 2, type: "image/jpeg", url: `https://files.test/${PATH(2)}?for=600` },
                ],
              },
            },
          ],
        },
      ],
    });
    // The bucket's paths stay on the server.
    expect(JSON.stringify(body).includes(`"${PATH(1)}"`)).toBe(false);
    expect(mockSign).toHaveBeenCalledTimes(1);
  });

  it("still answers when the links can't be made, with each page's link left empty", async () => {
    signedIn({ "rpc.parent_welcome_guides": { data: [row()] } });
    mockSign.mockResolvedValue({ data: null, error: { message: "storage down" } });
    const body = await (await GET(req())).json();
    expect(body.schools[0].children[0].bookList.pages).toEqual([
      { n: 1, type: "image/jpeg", url: null },
      { n: 2, type: "image/jpeg", url: null },
    ]);
  });

  it("signs nothing when there is no book list, and gives a parent with no confirmed child an empty list", async () => {
    signedIn({ "rpc.parent_welcome_guides": { data: [] } });
    expect(await (await GET(req())).json()).toEqual({ ok: true, linkMinutes: 10, schools: [] });
    expect(mockCreateAdminClient).not.toHaveBeenCalled();
  });

  it("says plainly when the read fails, never an empty guide", async () => {
    signedIn({ "rpc.parent_welcome_guides": { error: { code: "08006", message: "down" } } });
    const res = await GET(req());
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ ok: false, error: "Couldn't load right now. Try again in a moment." });
  });
});
