import { createHash } from "node:crypto";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { arriving, hasPlace, photoStore, placedPhoto } from "@/lib/test-utils/placed-photo";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * One test for each place a photo comes into Rahat (#1916): a photo with the
 * place it was taken goes in, and the one the other person opens has none.
 */

const { mockStaffForAction, mockGateAdmin, mockAdmin, mockReadPlanner } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockGateAdmin: vi.fn(),
  mockAdmin: vi.fn(),
  mockReadPlanner: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("@/app/[school]/admin/action-gate", () => ({ gateAdmin: mockGateAdmin }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: mockAdmin }));
vi.mock("@/lib/events", () => ({ recordEvent: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/calendar/planner-reader", () => ({ readPlannerPages: mockReadPlanner }));

import { POST as recordAdmissionPapers } from "@/app/api/apply/[school]/documents/route";
import { recordFamilyFile } from "@/lib/documents/signing/family-files";
import { saveFamilyPhoto } from "@/lib/documents/signing/family-photo";
import { recordSlidePicture, recordWorkspaceUploads } from "./documents";
import { recordPaperForm } from "./paper-forms";
import { readPlanner } from "./setup-calendar";
import { recordBookList } from "./setup-welcome-guide";
import { saveSignaturePhoto } from "./signing";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const USER = id(2);
const FILE = id(5);
const CLASS = id(6);
const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const UPLOADS = `workspace-files/${SCHOOL}/uploads/${USER}`;

let store: ReturnType<typeof photoStore>;
let server: ReturnType<typeof createMockSupabase>;

function signedIn(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: USER }, responses });
  const actor = { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: id(9), role: "teacher" };
  mockStaffForAction.mockResolvedValue({ ok: true, actor });
  mockGateAdmin.mockResolvedValue({ ok: true, actor });
  return supabase;
}

/** Puts a photo with a place at an address, as the phone's upload does. */
async function sent(address: string, format: "jpeg" | "png" | "webp" = "jpeg") {
  const photo = await placedPhoto(format);
  expect(await hasPlace(photo)).toBe(true);
  store.files.set(arriving(address), photo);
}
const opened = (address: string) => store.files.get(address)!;
const fingerprint = (db: ReturnType<typeof signedIn>, rpc: string) => (db.callsFor(rpc)[0]!.args[0] as { p_sha256: string }).p_sha256;

/** The database's word on where an application's files are, and its record of them. */
function applicationFolder() {
  server = createMockSupabase({
    responses: {
      "rpc.admission_upload_target": { data: { school_id: SCHOOL, application_id: id(11) } },
      "rpc.record_application_documents": { data: [{ kind: "photo", n: 1 }] },
    },
  });
}
const recordPapers = () =>
  recordAdmissionPapers(
    new NextRequest("http://localhost/api/apply/sunrise/documents", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ reference: "ADM-0A1B-2C3D" }),
    }),
    { params: Promise.resolve({ school: "sunrise" }) },
  );

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  store = photoStore();
  server = createMockSupabase({});
  mockAdmin.mockImplementation(() => ({ storage: { from: store.from }, rpc: server.rpc.bind(server) }));
});

describe("A photo taken with the place switched on, wherever it goes into Rahat", () => {
  it("Mrs Sharma's photo of Aarav's signed consent slip is kept without the place, and fingerprinted so", async () => {
    const address = `${UPLOADS}/${FILE}.jpg`;
    await sent(address);
    const db = signedIn({ "rpc.record_upload": { data: FILE }, "rpc.record_signed_on_paper": { data: id(7) } });
    expect(await recordPaperForm("sunrise", { noticeId: id(3), studentId: id(4), fileId: FILE, type: "image/jpeg", answer: "consent" })).toEqual({ ok: true });
    expect(await hasPlace(opened(address))).toBe(false);
    expect(fingerprint(db, "rpc.record_upload")).toBe(sha256(opened(address)));
  });

  it("the pages of Class 5's book list are kept without the place before families can open them", async () => {
    const folder = `school-guides/${SCHOOL}/book-lists/${CLASS}`;
    await sent(`${folder}/${FILE}-1.jpg`);
    await sent(`${folder}/${FILE}-2.png`, "png");
    signedIn({ "rpc.record_book_list": { data: 2 } });
    expect(await recordBookList("sunrise", { classLevelId: CLASS, listId: FILE })).toEqual({ ok: true });
    expect(await hasPlace(opened(`${folder}/${FILE}-1.jpg`))).toBe(false);
    expect(await hasPlace(opened(`${folder}/${FILE}-2.png`))).toBe(false);
  });

  it("a page of the year planner is kept without the place", async () => {
    const address = `school-guides/${SCHOOL}/calendars/${CLASS}/${FILE}-1.jpg`;
    await sent(address);
    signedIn({ "rpc.record_calendar_file": { data: 1 } });
    await readPlanner("sunrise", { sessionId: CLASS, fileId: FILE });
    expect(await hasPlace(opened(address))).toBe(false);
  });

  it("a photo Mrs Sharma uploads to Documents is kept without the place, whichever of the three kinds it is", async () => {
    for (const [type, ending, format] of [["image/jpeg", "jpg", "jpeg"], ["image/png", "png", "png"], ["image/webp", "webp", "webp"]] as const) {
      const address = `${UPLOADS}/${FILE}.${ending}`;
      await sent(address, format);
      const db = signedIn({ "rpc.record_upload": { data: FILE }, "rpc.create_document": { data: id(8) } });
      await recordWorkspaceUploads("sunrise", { files: [{ fileId: FILE, type, name: `board.${ending}` }] });
      expect(await hasPlace(opened(address)), format).toBe(false);
      expect(fingerprint(db, "rpc.record_upload"), format).toBe(sha256(opened(address)));
    }
  });

  it("the photo of Mrs Sharma's signature is kept without the place", async () => {
    const address = `${UPLOADS}/${FILE}.jpg`;
    await sent(address);
    const db = signedIn({ "rpc.record_upload": { data: FILE }, "rpc.save_signature_image": { data: null } });
    expect(await saveSignaturePhoto("sunrise", { fileId: FILE, type: "image/jpeg" })).toEqual({ ok: true });
    expect(await hasPlace(opened(address))).toBe(false);
    expect(fingerprint(db, "rpc.record_upload")).toBe(sha256(opened(address)));
  });

  it("the photo of a parent's signature is kept without the place", async () => {
    const address = `${UPLOADS}/${FILE}.jpg`;
    await sent(address);
    const db = createMockSupabase({ user: { id: USER }, responses: { "rpc.record_family_upload": { data: FILE }, "rpc.save_signature_image": { data: null } } });
    expect(await saveFamilyPhoto(db as never, { schoolId: SCHOOL, userId: USER, fileId: FILE, type: "image/jpeg" }, "Couldn't.")).toEqual({ ok: true });
    expect(await hasPlace(opened(address))).toBe(false);
    expect(fingerprint(db, "rpc.record_family_upload")).toBe(sha256(opened(address)));
  });

  it("a photo a parent hands in for Aarav's homework, or gives to a notice, is kept without the place", async () => {
    const address = `${UPLOADS}/${FILE}.jpg`;
    await sent(address);
    const db = createMockSupabase({ user: { id: USER }, responses: { "rpc.record_family_upload": { data: FILE } } });
    expect(await recordFamilyFile(db as never, { schoolId: SCHOOL, userId: USER, fileId: FILE, type: "image/jpeg", name: "hindi-homework.jpg" })).toMatchObject({ ok: true });
    expect(await hasPlace(opened(address))).toBe(false);
    expect(fingerprint(db, "rpc.record_family_upload")).toBe(sha256(opened(address)));
  });

  it("the photos sent with an admission form are kept without the place before the office can open them", async () => {
    const folder = `admission-documents/${SCHOOL}/${id(11)}`;
    await sent(`${folder}/photo-1.jpg`);
    await sent(`${folder}/birth_certificate-1.png`, "png");
    applicationFolder();
    const res = await recordPapers();
    expect(res.status).toBe(200);
    expect(await hasPlace(opened(`${folder}/photo-1.jpg`))).toBe(false);
    expect(await hasPlace(opened(`${folder}/birth_certificate-1.png`))).toBe(false);
  });

  it("a phone's JPEG named .png is made clean and stays the kind its name says, so it is still recorded", async () => {
    const folder = `admission-documents/${SCHOOL}/${id(11)}`;
    await sent(`${folder}/birth_certificate-1.png`, "jpeg");
    applicationFolder();
    await recordPapers();
    expect(await hasPlace(opened(`${folder}/birth_certificate-1.png`))).toBe(false);
    expect(store.types.get(`${folder}/birth_certificate-1.png`)).toBe("image/png");
  });

  it("one broken photo with an admission form is left out, and the rest are still recorded", async () => {
    const folder = `admission-documents/${SCHOOL}/${id(11)}`;
    await sent(`${folder}/photo-1.jpg`);
    store.files.set(arriving(`${folder}/report_card-1.png`), (await placedPhoto("png")).slice(0, 60));
    applicationFolder();
    expect((await recordPapers()).status).toBe(200);
    expect(server.callsFor("rpc.record_application_documents")).toHaveLength(1);
    expect(store.files.has(`${folder}/report_card-1.png`)).toBe(false);
    expect(store.files.has(arriving(`${folder}/report_card-1.png`))).toBe(false);
    expect(await hasPlace(opened(`${folder}/photo-1.jpg`))).toBe(false);
  });

  it("a picture Mrs Sharma puts on a slide is kept without the place", async () => {
    const address = `${UPLOADS}/${FILE}.jpg`;
    await sent(address);
    const db = signedIn({ "rpc.record_upload": { data: FILE } });
    expect((await recordSlidePicture("sunrise", { fileId: FILE, type: "image/jpeg", name: "board.jpg" })).ok).toBe(true);
    expect(await hasPlace(opened(address))).toBe(false);
    expect(fingerprint(db, "rpc.record_upload")).toBe(sha256(opened(address)));
    expect(store.files.has(arriving(address))).toBe(false);
  });

  it("an admission form's papers are still recorded after the upload links have ended, and only those already made clean", async () => {
    server = createMockSupabase({
      responses: { "rpc.admission_upload_target": { data: null }, "rpc.record_application_documents": { data: [{ kind: "photo", n: 1 }] } },
    });
    expect((await recordPapers()).status).toBe(200);
    expect(server.callsFor("rpc.record_application_documents")).toHaveLength(1);
  });

  it("a slide picture that can't be read says so in words and is not recorded", async () => {
    store.files.set(arriving(`${UPLOADS}/${FILE}.jpg`), new Uint8Array([0xff, 0xd8, 0xff, 0x00]));
    const db = signedIn({ "rpc.record_upload": { data: FILE } });
    expect(await recordSlidePicture("sunrise", { fileId: FILE, type: "image/jpeg", name: "board.jpg" })).toEqual({ ok: false, error: "Couldn't read that photo. Save or take it again." });
    expect(db.callsFor("rpc.record_upload")).toHaveLength(0);
  });

  it("an admission form sent again with another photo keeps the first one and still records the other papers", async () => {
    const folder = `admission-documents/${SCHOOL}/${id(11)}`;
    const first = new Uint8Array([1, 2, 3]);
    store.files.set(`${folder}/photo-1.jpg`, first);
    await sent(`${folder}/photo-1.jpg`);
    await sent(`${folder}/report_card-1.jpg`);
    applicationFolder();
    expect((await recordPapers()).status).toBe(200);
    expect(opened(`${folder}/photo-1.jpg`)).toEqual(first);
    expect(store.files.has(arriving(`${folder}/photo-1.jpg`))).toBe(false);
    expect(await hasPlace(opened(`${folder}/report_card-1.jpg`))).toBe(false);
  });

  it("one admission paper Rahat can't put away just now does not stop the others being recorded", async () => {
    const folder = `admission-documents/${SCHOOL}/${id(11)}`;
    await sent(`${folder}/photo-1.jpg`);
    await sent(`${folder}/report_card-1.jpg`);
    const real = store.from;
    mockAdmin.mockImplementation(() => ({
      storage: {
        from: (bucket: string) => {
          const b = real(bucket);
          return { ...b, upload: async (path: string, bytes: Uint8Array) => (path.endsWith("photo-1.jpg") ? { data: null, error: { message: "down" } } : b.upload(path, bytes)) };
        },
      },
      rpc: server.rpc.bind(server),
    }));
    applicationFolder();
    expect((await recordPapers()).status).toBe(200);
    expect(server.callsFor("rpc.record_application_documents")).toHaveLength(1);
    expect(store.files.has(`${folder}/report_card-1.jpg`)).toBe(true);
  });

  it("an iPhone's HEIC photo named .jpg, which Rahat can't take the place out of, is not kept, in Documents or with an admission form", async () => {
    const heic = new Uint8Array(Buffer.from("\0\0\0\x18ftypheic\0\0\0\0mif1heic +28.6139+077.2090/", "latin1"));
    store.files.set(arriving(`${UPLOADS}/${FILE}.jpg`), heic);
    const db = signedIn({ "rpc.record_upload": { data: FILE } });
    expect((await recordSlidePicture("sunrise", { fileId: FILE, type: "image/jpeg", name: "board.jpg" })).ok).toBe(false);
    expect(db.callsFor("rpc.record_upload")).toHaveLength(0);
    expect(store.files.size).toBe(0);
    const folder = `admission-documents/${SCHOOL}/${id(11)}`;
    store.files.set(arriving(`${folder}/birth_certificate-1.jpg`), heic);
    await sent(`${folder}/photo-1.jpg`);
    applicationFolder();
    expect((await recordPapers()).status).toBe(200);
    expect([...store.files.keys()]).toEqual([`${folder}/photo-1.jpg`]);
  });

  it("a book list page or planner page that can't be read says so, not that it did not arrive", async () => {
    const words = "Couldn't read that photo. Save or take it again.";
    const broken = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00]);
    store.files.set(arriving(`school-guides/${SCHOOL}/book-lists/${CLASS}/${FILE}-1.jpg`), broken);
    store.files.set(arriving(`school-guides/${SCHOOL}/calendars/${CLASS}/${FILE}-1.jpg`), broken);
    signedIn({});
    expect(await recordBookList("sunrise", { classLevelId: CLASS, listId: FILE })).toEqual({ ok: false, error: words });
    expect(await readPlanner("sunrise", { sessionId: CLASS, fileId: FILE })).toEqual({ ok: false, error: words });
  });
});
