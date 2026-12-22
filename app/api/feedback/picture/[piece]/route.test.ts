import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * Opening the picture that went with a piece of feedback, with the session and
 * the storage stood in for. Who may open which one, and until when, is
 * feedback_pictures_to_open()'s answer (proven in
 * supabase/rls.integration.test.ts); here: that the route asks it as the
 * person, sends only what it names, and tells everyone else the same thing.
 */

const { mockResolveApiSession, mockAdmin } = vi.hoisted(() => ({ mockResolveApiSession: vi.fn(), mockAdmin: vi.fn() }));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: mockAdmin }));

import { FEEDBACK_PICTURE_WORDS } from "@/lib/feedback/words";
import { GET } from "./route";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const PIECE = id(9);
const PATH = `${id(1)}/${PIECE}/${id(7)}.jpg`;
const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]);

const download = vi.fn();
const from = vi.fn(() => ({ download }));

function signedIn(responses: MockResponses) {
  const userId = `p-${Math.random()}`;
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}

const open = (piece = PIECE) => GET(new Request(`http://localhost/api/feedback/picture/${piece}`), { params: Promise.resolve({ piece }) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockAdmin.mockReturnValue({ storage: { from } });
  download.mockResolvedValue({ data: new Blob([JPEG]), error: null });
});

describe("GET /api/feedback/picture/<piece>", () => {
  it("sends the picture itself, kept by no browser or server on the way", async () => {
    const supabase = signedIn({ "rpc.feedback_pictures_to_open": { data: [{ feedback_id: PIECE, storage_path: PATH, last_day: "2027-03-21" }] } });
    const res = await open();
    expect(res.status).toBe(200);
    expect(supabase.callsFor("rpc.feedback_pictures_to_open")[0]!.args[0]).toEqual({ p_pieces: [PIECE] });
    expect(from).toHaveBeenCalledWith("feedback-pictures");
    expect(download).toHaveBeenCalledWith(PATH);
    expect(res.headers.get("Content-Type")).toBe("image/jpeg");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect([...new Uint8Array(await res.arrayBuffer())]).toEqual([...JPEG]);
  });

  it("tells the admin, the principal, a colleague and a parent at the school that there is no picture, and reads none", async () => {
    signedIn({ "rpc.feedback_pictures_to_open": { data: [] } });
    const res = await open();
    expect(res.status).toBe(404);
    expect(await res.text()).toBe(FEEDBACK_PICTURE_WORDS.errors.notThere);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(download).not.toHaveBeenCalled();
    expect((await open("nope")).status).toBe(404);
  });

  it("asks a signed-out person to sign in", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    const res = await open();
    expect(res.status).toBe(401);
    expect(download).not.toHaveBeenCalled();
  });

  it("a failed read is a failure, never \"no picture\"; a picture the clock has just erased is", async () => {
    signedIn({ "rpc.feedback_pictures_to_open": { data: null, error: { code: "08006", message: "down" } } });
    expect((await open()).status).toBe(502);
    signedIn({ "rpc.feedback_pictures_to_open": { data: [{ feedback_id: PIECE, storage_path: PATH, last_day: "2027-03-21" }] } });
    download.mockResolvedValueOnce({ data: null, error: { status: 500, message: "down" } });
    expect((await open()).status).toBe(502);
    download.mockResolvedValueOnce({ data: null, error: { status: 404, message: "Object not found" } });
    expect((await open()).status).toBe(404);
  });
});
