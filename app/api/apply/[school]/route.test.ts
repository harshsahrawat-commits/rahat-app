import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { accessCodeHash } from "@/lib/admissions/access-code";
import { emptyDraft, toApplication, type Draft, type PublicClass } from "@/lib/admissions/application";
import { sendApplicationReceived } from "@/lib/email/application-received";
import { passesRobotCheck } from "@/lib/robot-check";
import { createAdminClient } from "@/lib/supabase/admin";
import { POST } from "./route";

// The service-role client and the email are mocked: the database function's
// own checks are proven in the tenant-isolation suite, the email's words in
// lib/email/application-received.test.ts. Here: what the route lets through,
// what it asks the database, and how it answers.
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/email/application-received", () => ({ sendApplicationReceived: vi.fn() }));
// The check itself is tested in lib/robot-check.test.ts; here, what the route does with its answer.
vi.mock("@/lib/robot-check", () => ({ passesRobotCheck: vi.fn() }));

const mockedAdmin = vi.mocked(createAdminClient);
const mockedEmail = vi.mocked(sendApplicationReceived);
const mockedRobotCheck = vi.mocked(passesRobotCheck);

const SESSION = "00000000-0000-4000-8000-000000000001";
const CLASS = "00000000-0000-4000-8000-000000000002";
const klass: PublicClass = { id: CLASS, name: "Class VIII", level: 8, form: "application", reason: null, transfer_only: false, streams: null, age: null };

function application() {
  const d: Draft = {
    ...emptyDraft(),
    sessionId: SESSION,
    classId: CLASS,
    firstName: "Aarav",
    lastName: "Sharma",
    dateOfBirth: "2013-05-14",
    gender: "boy",
    main: "father",
    signIn: "mother",
    address: "12 Park Street",
    pincode: "110034",
    firstTime: "yes",
    declared: true,
    consent: true,
  };
  d.people = {
    father: { name: "Rohit Sharma", guardianRelation: "", phone: "9876543210", email: "" },
    mother: { name: "Neha Sharma", guardianRelation: "", phone: "", email: "neha@example.test" },
    guardian: { name: "", guardianRelation: "", phone: "", email: "" },
  };
  return toApplication(d, klass);
}

const SAVED = {
  reference: "ADM-7F3A-91C2",
  duplicate: false,
  kind: "application",
  reason: null,
  school_name: "Sunrise School",
  class_name: "Class VIII",
  session_name: "2026-27",
  age_outside_rule: false,
};

const TARGET = { school_id: "school-1", application_id: "app-1" };

function wire(
  result: { data?: unknown; error?: unknown } = { data: SAVED, error: null },
  {
    target = { data: TARGET, error: null } as { data: unknown; error: unknown },
    linkError = null as unknown,
    code = { data: { set: true }, error: null } as { data: unknown; error: unknown },
  } = {},
) {
  // The arguments are read from rpc.mock.calls by the tests that check them.
  const rpc = vi.fn(async (fn: string, args?: unknown) => {
    void args;
    return fn === "admission_upload_target" ? target : fn === "set_admission_code" ? code : { data: null, error: null, ...result };
  });
  const createSignedUploadUrl = vi.fn(async (path: string) =>
    linkError ? { data: null, error: linkError } : { data: { path, token: `token-for-${path}`, signedUrl: "x" }, error: null },
  );
  const storage = { from: vi.fn(() => ({ createSignedUploadUrl })) };
  mockedAdmin.mockReturnValue({ rpc, storage } as unknown as ReturnType<typeof createAdminClient>);
  return Object.assign(rpc, { createSignedUploadUrl, storage });
}

let ip = 0;
function post(body: unknown, { school = "sunrise", headers = {} as Record<string, string> } = {}) {
  ip += 1;
  const req = new NextRequest(`http://localhost/api/apply/${school}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-real-ip": `10.1.0.${ip}`, ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  return POST(req, { params: Promise.resolve({ school }) });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  wire();
  mockedEmail.mockResolvedValue({ ok: true });
  mockedRobotCheck.mockResolvedValue(true);
});

describe("POST /api/apply/<school>", () => {
  it("refuses an address that can't be a school's, a body that isn't JSON, and one too large", async () => {
    expect((await post({ application: application() }, { school: "Not A School" })).status).toBe(404);
    expect((await post("plain", { headers: { "content-type": "text/plain" } })).status).toBe(415);
    expect((await post({ application: application(), pad: "x".repeat(40_000) })).status).toBe(413);
    expect((await post("{not json")).status).toBe(400);
    // Only the JSON media type itself, not one that merely contains the words (#353).
    expect((await post({ application: application() }, { headers: { "content-type": "application/x-www-form-urlencoded; x=application/json" } })).status).toBe(415);
    for (const raw of ["null", "42", "[]"]) expect((await post(raw)).status, raw).toBe(400);
  });

  it("tells a bot that filled in the hidden field it worked, and saves nothing", async () => {
    const rpc = wire();
    const res = await post({ application: application(), website: "http://spam.example" });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, reference: expect.stringMatching(/^ADM-[0-9A-F]{4}-[0-9A-F]{4}$/) });
    expect(rpc).not.toHaveBeenCalled();
    expect(mockedEmail).not.toHaveBeenCalled();
  });

  it("refuses an application whose shape is wrong before asking the database", async () => {
    const rpc = wire();
    const res = await post({ application: { ...application(), declared: false } });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, error: "invalid" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("saves through the database function and emails the family's sign-in address", async () => {
    const rpc = wire();
    const sent = application();
    const res = await post({ application: sent, website: "" });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({
      ok: true,
      reference: "ADM-7F3A-91C2",
      kind: "application",
      reason: null,
      emailedTo: "neha@example.test",
      uploads: [],
      uploadsFailed: false,
      firstList: null,
      accessCode: expect.stringMatching(/^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/),
    });
    expect(rpc).toHaveBeenCalledWith("submit_admission_application", { p_slug: "sunrise", p_application: sent });
    // The database keeps only the hash of the reference and the code, never the code.
    expect(rpc).toHaveBeenCalledWith("set_admission_code", {
      p_slug: "sunrise",
      p_reference: "ADM-7F3A-91C2",
      p_code_hash: accessCodeHash("ADM-7F3A-91C2", body.accessCode),
      p_replace: false,
    });
    expect(JSON.stringify(rpc.mock.calls)).not.toContain(body.accessCode);
    expect(mockedEmail).toHaveBeenCalledWith({
      to: "neha@example.test",
      parentName: "Neha Sharma",
      childName: "Aarav Sharma",
      school: "Sunrise School",
      className: "Class VIII",
      sessionName: "2026-27",
      reference: "ADM-7F3A-91C2",
      kind: "application",
      reason: null,
      firstList: null,
      accessCode: body.accessCode,
    });
  });

  it("sends no second email or code for the same form sent again, and says when no email went", async () => {
    const rpc = wire({ data: { ...SAVED, duplicate: true } });
    expect(await (await post({ application: application() })).json()).toMatchObject({ ok: true, emailedTo: null, accessCode: null });
    expect(mockedEmail).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalledWith("set_admission_code", expect.anything());
    wire();
    mockedEmail.mockResolvedValue({ ok: false, skipped: true });
    expect(await (await post({ application: application() })).json()).toMatchObject({ ok: true, emailedTo: null });
  });

  it("puts the database's refusals into answers the page understands", async () => {
    wire({ error: { hint: "application_class_unavailable", code: "23514", message: "" } });
    expect((await post({ application: application() })).status).toBe(409);
    wire({ error: { hint: "application_school_unknown", code: "P0002", message: "" } });
    expect((await post({ application: application() })).status).toBe(404);
    wire({ error: { hint: "application_invalid", code: "23514", message: "" } });
    expect((await post({ application: application() })).status).toBe(400);
    wire({ error: { hint: null, code: "23514", message: "check" } });
    expect((await post({ application: application() })).status).toBe(400);
    wire({ error: { hint: null, code: "08006", message: "connection" } });
    expect(await (await post({ application: application() })).json()).toEqual({ ok: false, error: "save_failed" });
  });

  it("gives a one-time upload link for each file chosen, in the application's folder", async () => {
    const rpc = wire();
    const documents = [
      { kind: "photo", n: 1, type: "image/jpeg", size: 200_000 },
      { kind: "birth_certificate", n: 1, type: "application/pdf", size: 900_000 },
    ];
    const res = await post({ application: application(), documents });
    expect(await res.json()).toMatchObject({
      ok: true,
      uploadsFailed: false,
      uploads: [
        { kind: "photo", n: 1, path: "arriving/school-1/app-1/photo-1.jpg", token: "token-for-arriving/school-1/app-1/photo-1.jpg" },
        { kind: "birth_certificate", n: 1, path: "arriving/school-1/app-1/birth_certificate-1.pdf", token: "token-for-arriving/school-1/app-1/birth_certificate-1.pdf" },
      ],
    });
    expect(rpc).toHaveBeenCalledWith("admission_upload_target", { p_slug: "sunrise", p_reference: "ADM-7F3A-91C2" });
    expect(rpc.storage.from).toHaveBeenCalledWith("admission-documents");
  });

  it("refuses a file list the form can't have, and keeps the application when links can't be made", async () => {
    wire();
    // A first-timer has no report card.
    const res = await post({ application: application(), documents: [{ kind: "report_card", n: 1, type: "image/jpeg", size: 1000 }] });
    expect(res.status).toBe(400);
    wire(undefined, { linkError: { message: "storage down" } });
    const failed = await post({ application: application(), documents: [{ kind: "photo", n: 1, type: "image/jpeg", size: 1000 }] });
    expect(await failed.json()).toMatchObject({ ok: true, reference: "ADM-7F3A-91C2", uploads: [], uploadsFailed: true });
  });

  describe("an entry-level form (step 14)", () => {
    const LOCALITY = "00000000-0000-4000-8000-0000000000aa";
    const entryApplication = () => ({
      ...application(),
      entry: {
        group: "sibling",
        claims: [
          { kind: "distance", locality_id: LOCALITY },
          { kind: "sibling", details: { name: "Anika Sharma", section: "4-B" } },
        ],
      },
    });

    it("sends the group and claims to the database, and answers with the day of the first list", async () => {
      const rpc = wire({ data: { ...SAVED, class_name: "Nursery", first_list: "2027-01-23" }, error: null });
      const sent = entryApplication();
      const res = await post({ application: sent });
      expect(await res.json()).toMatchObject({ ok: true, firstList: "2027-01-23" });
      expect(rpc).toHaveBeenCalledWith("submit_admission_application", { p_slug: "sunrise", p_application: sent });
      expect(mockedEmail).toHaveBeenCalledWith(expect.objectContaining({ className: "Nursery", firstList: "2027-01-23" }));
    });

    it("lets the phone upload the proof for a claim made, and no other", async () => {
      wire();
      const proof = { kind: "address_proof", n: 1, type: "application/pdf", size: 5000 };
      const ok = await post({ application: entryApplication(), documents: [proof] });
      expect(await ok.json()).toMatchObject({ ok: true, uploads: [{ kind: "address_proof", n: 1, path: "arriving/school-1/app-1/address_proof-1.pdf" }] });
      // No alumni claim, so no alumni proof; and no proofs at all without an entry part.
      expect((await post({ application: entryApplication(), documents: [{ ...proof, kind: "alumni_proof" }] })).status).toBe(400);
      expect((await post({ application: application(), documents: [proof] })).status).toBe(400);
    });

    it("refuses an entry part of the wrong shape, and says when forms aren't open", async () => {
      const rpc = wire();
      const bad = { ...entryApplication(), entry: { group: "management", claims: [] } };
      expect((await post({ application: bad })).status).toBe(400);
      const twice = { ...entryApplication(), entry: { group: "general", claims: [{ kind: "sibling" }, { kind: "sibling" }] } };
      expect((await post({ application: twice })).status).toBe(400);
      expect(rpc).not.toHaveBeenCalled();
      wire({ error: { hint: "application_entry_closed", code: "23514", message: "" } });
      const closed = await post({ application: entryApplication() });
      expect(closed.status).toBe(409);
      expect(await closed.json()).toEqual({ ok: false, error: "entry_closed" });
    });
  });

  it("refuses a form without the robot check's pass, before saving, emailing or spending the address's limit (#349)", async () => {
    const rpc = wire();
    mockedRobotCheck.mockResolvedValue(false);
    const same = { "x-real-ip": "10.8.8.8" };
    const res = await post({ application: application() }, { headers: same });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ ok: false, error: "robot_check" });
    expect(rpc).not.toHaveBeenCalled();
    expect(mockedEmail).not.toHaveBeenCalled();
    expect(mockedRobotCheck).toHaveBeenCalledWith(expect.anything(), "10.8.8.8");
    // The refused tries took none of the five.
    for (let i = 0; i < 5; i++) await post({ application: application() }, { headers: same });
    mockedRobotCheck.mockResolvedValue(true);
    expect((await post({ application: application() }, { headers: same })).status).toBe(200);
  });

  it("asks for the pass only after the hidden trap field and the shape are checked", async () => {
    mockedRobotCheck.mockResolvedValue(false);
    expect((await post({ application: application(), website: "http://spam.example" })).status).toBe(200);
    expect((await post({ application: { ...application(), declared: false } })).status).toBe(400);
    expect(mockedRobotCheck).not.toHaveBeenCalled();
  });

  it("takes five forms in ten minutes from one address", async () => {
    const same = { "x-real-ip": "10.9.9.9" };
    for (let i = 0; i < 5; i++) expect((await post({ application: application() }, { headers: same })).status).toBe(200);
    expect((await post({ application: application() }, { headers: same })).status).toBe(429);
  });
});

describe("the private code (step 18)", () => {
  it("keeps the application when the code can't be given, and sends no code in the email", async () => {
    wire(undefined, { code: { data: null, error: { code: "08006", message: "down" } } });
    expect(await (await post({ application: application() })).json()).toMatchObject({ ok: true, accessCode: null, emailedTo: "neha@example.test" });
    expect(mockedEmail).toHaveBeenCalledWith(expect.objectContaining({ accessCode: null }));
  });
});
