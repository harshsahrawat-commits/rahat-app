import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FAMILY_READ,
  UNREACHABLE,
  fetchChildLeaves,
  giveChildLeaveReason,
  takeBackChildLeave,
  tellChildLeave,
  clearListItem,
  clearListItems,
  confirmChild,
  denyInvitation,
  fetchChild,
  fetchChildren,
  fetchGuide,
  fetchPending,
  fetchNotice,
  fetchNotices,
  fetchWaiting,
  markNoticeDone,
  replyToNotice,
  askSigningCode,
  changeChildDetail,
  fetchDocuments,
  fetchNoticePage,
  finishForm,
  noticeDocumentHref,
  signForm,
  signedCopyHref,
  askFileLink,
  sendFileBytes,
  giveFile,
  familyUploadHref,
  fetchSignaturePhotos,
  askPhotoLink,
  keepSignaturePhoto,
} from "./parent-api";

/**
 * The parent screens' only data path. Every rule proven here is a rule the
 * screens themselves are not allowed to re-decide:
 *
 *   - the endpoint each action talks to, and the body it sends;
 *   - cookies on every request, and a cached answer on none — one family's
 *     register must never be served from a stale response;
 *   - the endpoint's own microcopy reaching the parent unrewritten. Those
 *     messages were written once, on the routes, and a second copy here would
 *     be free to drift from the one that actually ships.
 */

const originalFetch = globalThis.fetch;
let calls: Array<{ url: string; init: RequestInit }>;

/** Answer every request with one JSON body and status. */
function respond(body: unknown, status = 200) {
  const fake = vi.fn((url: string, init: RequestInit = {}) => {
    calls.push({ url, init });
    return Promise.resolve(
      new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
      }),
    );
  });
  globalThis.fetch = fake as unknown as typeof fetch;
  return fake;
}

function lastInit(): RequestInit {
  return calls.at(-1)!.init;
}

beforeEach(() => {
  calls = [];
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe("every request", () => {
  it("carries the session cookie and refuses a cached answer", async () => {
    respond({ ok: true, pending: [] });
    await fetchPending();

    expect(lastInit().credentials).toBe("same-origin");
    expect(lastInit().cache).toBe("no-store");
  });

  it("hands back the endpoint's own words on a refusal", async () => {
    respond({ ok: false, error: "Too many at once. Wait a moment." }, 429);
    expect(await fetchPending()).toEqual({
      ok: false,
      error: "Too many at once. Wait a moment.",
    });
  });

  it("marks only a 404 as not the family's, never a failure or a refusal of another kind", async () => {
    respond({ ok: false, error: "That child isn't on your list." }, 404);
    expect(await fetchChild("c1")).toEqual({ ok: false, error: "That child isn't on your list.", notYours: true });
    respond({ ok: false, error: "Couldn't load right now. Try again in a moment." }, 502);
    expect(await fetchChild("c1")).toEqual({ ok: false, error: "Couldn't load right now. Try again in a moment." });
  });

  it("stays calm when the network does not answer at all", async () => {
    globalThis.fetch = vi.fn(() => Promise.reject(new Error("offline"))) as never;
    expect(await fetchPending()).toEqual({ ok: false, error: UNREACHABLE });
  });

  it("stays calm when the answer is not JSON", async () => {
    globalThis.fetch = vi.fn(() =>
      Promise.resolve(new Response("<html>502</html>", { status: 502 })),
    ) as never;
    expect(await fetchPending()).toEqual({ ok: false, error: UNREACHABLE });
  });
});

describe("reading the family", () => {
  it("asks /api/parent/pending for what is waiting", async () => {
    const row = {
      schoolId: "s1",
      schoolName: "Sunrise Public School",
      studentId: "c1",
      studentFullName: "Aarav Sharma",
      classLabel: "Class 5 · A",
    };
    respond({ ok: true, pending: [row] });

    expect(await fetchPending()).toEqual({ ok: true, value: [row] });
    expect(calls[0]!.url).toBe("/api/parent/pending");
  });

  it("asks /api/parent/children for the family", async () => {
    respond({ ok: true, children: [] });
    expect(await fetchChildren()).toEqual({ ok: true, value: [], staff: false });
    expect(calls[0]!.url).toBe("/api/parent/children");
  });

  it("passes on whether the person is also on a school's staff (#202)", async () => {
    respond({ ok: true, staff: true, children: [] });
    expect(await fetchChildren()).toEqual({ ok: true, value: [], staff: true });
  });

  it("passes on the name the school recorded for the parent, and none when it is blank (#446)", async () => {
    respond({ ok: true, staff: false, name: " Sunita Sharma ", children: [] });
    expect(await fetchChildren()).toEqual({ ok: true, value: [], staff: false, name: "Sunita Sharma" });
    respond({ ok: true, staff: false, name: "  ", children: [] });
    expect((await fetchChildren()).name).toBeUndefined();
  });

  it("announces each read in the browser, so the side menu shows a child the moment a page knows them", async () => {
    const page = new EventTarget();
    vi.stubGlobal("window", page);
    const heard: unknown[] = [];
    page.addEventListener(FAMILY_READ, (e) => heard.push((e as CustomEvent).detail));
    try {
      const child = { id: "c1", fullName: "Aarav Sharma" };
      respond({ ok: true, staff: false, children: [child] });
      const read = await fetchChildren();
      expect(heard).toEqual([read]);
      expect(read).toEqual({ ok: true, value: [child], staff: false });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("asks /api/parent/children/<id> for one child's record", async () => {
    const child = { id: "c1", fullName: "Aarav Sharma" };
    respond({ ok: true, child });

    expect(await fetchChild("c1")).toEqual({ ok: true, value: child });
    expect(calls[0]!.url).toBe("/api/parent/children/c1");
  });

  it("escapes an id rather than pasting it into the path", async () => {
    respond({ ok: true, child: {} });
    await fetchChild("../pending");
    expect(calls[0]!.url).toBe("/api/parent/children/..%2Fpending");
  });

  it("asks /api/parent/guide for the school's welcome guide (step 11)", async () => {
    const schools = [{ schoolId: "s1", schoolName: "Sunrise Public School", guide: null, children: [] }];
    respond({ ok: true, linkMinutes: 10, schools });
    expect(await fetchGuide()).toEqual({ ok: true, value: schools });
    expect(calls[0]!.url).toBe("/api/parent/guide");
    expect(lastInit().cache).toBe("no-store");
  });
});

describe("the parent's yes", () => {
  it("posts the school and the child to the confirm endpoint", async () => {
    respond({ ok: true });

    expect(await confirmChild("s1", "c1")).toEqual({ ok: true, value: null });
    expect(calls[0]!.url).toBe("/api/parent/pending/confirm");
    expect(lastInit().method).toBe("POST");
    expect(JSON.parse(String(lastInit().body))).toEqual({
      schoolId: "s1",
      studentId: "c1",
    });
  });

  it("hands back the endpoint's refusal unchanged", async () => {
    respond({ ok: false, error: "That child isn't waiting for your confirmation." }, 404);
    expect(await confirmChild("s1", "c1")).toEqual({
      ok: false,
      error: "That child isn't waiting for your confirmation.",
      notYours: true, // the endpoint's 404, marked since #419
    });
  });
});

describe("the parent's no", () => {
  it("posts the school — a no kills the whole invitation there, not one child", async () => {
    const MESSAGE = "Done. Nothing about this family is visible to you. The school's office will see your answer and check the email they hold.";
    respond({ ok: true, message: MESSAGE });

    expect(await denyInvitation("s1")).toEqual({ ok: true, value: MESSAGE });
    expect(calls[0]!.url).toBe("/api/parent/pending/deny");
    expect(lastInit().method).toBe("POST");
    expect(JSON.parse(String(lastInit().body))).toEqual({ schoolId: "s1" });
  });

  it("names no child in the request — there is nothing per-child about a no", async () => {
    respond({ ok: true, message: "ok" });
    await denyInvitation("s1");
    expect(JSON.parse(String(lastInit().body))).not.toHaveProperty("studentId");
  });

  it("does not claim the school was told when the write failed", async () => {
    // The one thing the deny endpoint is never quiet about. Reporting success
    // here would be a lie the parent acts on.
    respond({ ok: false, error: "Couldn't save that right now. Try again in a moment." }, 502);
    expect(await denyInvitation("s1")).toEqual({
      ok: false,
      error: "Couldn't save that right now. Try again in a moment.",
    });
  });
});

describe("the parent's two lists", () => {
  it("asks /api/parent/waiting, uncached, and hands on the lists, with no New start (no parent's visit is recorded)", async () => {
    const lists = {
      today: "2026-10-29",
      children: [{ studentId: "c1", schoolId: "s1", today: { kind: "not_marked" } }],
      waiting: [{ key: "absent:c1:2026-10-29", schoolId: "s1", studentId: "c1" }],
      information: [],
      meetingsToday: { readAt: "2026-10-29T04:00:00.000Z", slots: [] },
    };
    respond({ ok: true, ...lists });
    expect(await fetchWaiting()).toEqual({ ok: true, value: lists });
    expect(calls[0]!.url).toBe("/api/parent/waiting");
    expect(lastInit().cache).toBe("no-store");
  });

  it("hands back the endpoint's refusal unchanged, never empty lists", async () => {
    respond({ ok: false, error: "Couldn't load right now. Try again in a moment." }, 502);
    expect(await fetchWaiting()).toEqual({ ok: false, error: "Couldn't load right now. Try again in a moment." });
  });

  it("posts the item's school and key to clear it", async () => {
    respond({ ok: true });
    expect(await clearListItem("s1", "absent:c1:2026-10-29")).toEqual({ ok: true, value: null });
    expect(calls[0]!.url).toBe("/api/parent/cleared");
    expect(lastInit().method).toBe("POST");
    expect(JSON.parse(String(lastInit().body))).toEqual({ schoolId: "s1", key: "absent:c1:2026-10-29" });
  });

  it("posts each item's school and key, and nothing else about it, to clear them all", async () => {
    respond({ ok: true });
    const items = [
      { schoolId: "s1", key: "homework:c1:h1", what: "Hindi homework for Aarav Mehta" },
      { schoolId: "s2", key: "homework:c2:h2", what: "Maths homework for Diya Mehta" },
    ];
    expect(await clearListItems(items)).toEqual({ ok: true, value: null });
    expect(calls[0]!.url).toBe("/api/parent/cleared");
    expect(JSON.parse(String(lastInit().body))).toEqual({ items: [{ schoolId: "s1", key: "homework:c1:h1" }, { schoolId: "s2", key: "homework:c2:h2" }] });
  });
});

describe("the family's notices (#448)", () => {
  it("asks /api/parent/notices for the last year's, and an absent list is an empty one", async () => {
    const notice = { id: "n1", title: "Sports day", children: [{ id: "c1", name: "Riya Sharma" }] };
    respond({ ok: true, notices: [notice] });
    expect(await fetchNotices()).toEqual({ ok: true, value: [notice] });
    expect(calls[0]!.url).toBe("/api/parent/notices");
    respond({ ok: true });
    expect(await fetchNotices()).toEqual({ ok: true, value: [] });
  });
});

describe("a notice the school sent the family", () => {
  it("asks /api/parent/notices/<id> for it, escaping the id", async () => {
    const notice = { id: "n1", title: "Sports day", children: [{ id: "c1", name: "Riya Sharma" }] };
    respond({ ok: true, notice });
    expect(await fetchNotice("n1")).toEqual({ ok: true, value: notice });
    expect(calls[0]!.url).toBe("/api/parent/notices/n1");
    expect(lastInit().cache).toBe("no-store");
    await fetchNotice("../children");
    expect(calls[1]!.url).toBe("/api/parent/notices/..%2Fchildren");
  });

  // #419: the endpoint's 404 means the notice isn't the family's, so the page can say so instead of "Couldn't load".
  it("hands back the endpoint's refusal unchanged, marked as not the family's", async () => {
    respond({ ok: false, error: "That notice wasn't sent to your family." }, 404);
    expect(await fetchNotice("n1")).toEqual({ ok: false, error: "That notice wasn't sent to your family.", notYours: true });
  });

  it("posts the family's reply to the notice's own endpoint", async () => {
    respond({ ok: true });
    expect(await replyToNotice("n1", "We'll come.")).toEqual({ ok: true, value: null });
    expect(calls[0]!.url).toBe("/api/parent/notices/n1/reply");
    expect(lastInit().method).toBe("POST");
    expect(JSON.parse(String(lastInit().body))).toEqual({ text: "We'll come." });
  });

  it("posts Done to the notice's own endpoint, naming no child", async () => {
    respond({ ok: true });
    expect(await markNoticeDone("n1")).toEqual({ ok: true, value: null });
    expect(calls[0]!.url).toBe("/api/parent/notices/n1/done");
    expect(lastInit().method).toBe("POST");
    expect(JSON.parse(String(lastInit().body))).toEqual({});
  });
});

describe("a form the family signs (the signing tail's S4b)", () => {
  const STUDENT = "cccccccc-0000-4000-8000-0000000000a1";

  it("reads the notice with what it carries for each child, and an empty list when the endpoint sends none", async () => {
    const carry = { studentId: STUDENT, document: { issueId: "i1", number: "DPS/CF/2026-27/0001", title: "Trip consent" }, sign: null, asksFile: null, fileGivenAt: null };
    // The photos and PDFs its sender added come with it (Harsh, 22 December 2026).
    const file = { id: "f1", name: "Zoo trip form.pdf" };
    respond({ ok: true, notice: { id: "n1" }, carries: [carry], photo: true, files: [file] });
    expect(await fetchNoticePage("n1")).toEqual({ ok: true, value: { notice: { id: "n1" }, carries: [carry], photo: true, files: [file] } });
    expect(calls[0]!.url).toBe("/api/parent/notices/n1");
    respond({ ok: true, notice: { id: "n1" } });
    expect(await fetchNoticePage("n1")).toEqual({ ok: true, value: { notice: { id: "n1" }, carries: [], photo: false, files: [] } });
  });

  it("asks a code for one child's copy, and passes on the address it went to", async () => {
    respond({ ok: true, email: "parent@example.test" });
    expect(await askSigningCode("n1", STUDENT)).toEqual({ ok: true, value: { email: "parent@example.test" } });
    expect(calls[0]!.url).toBe("/api/parent/notices/n1/sign/code");
    expect(lastInit().method).toBe("POST");
    expect(JSON.parse(String(lastInit().body))).toEqual({ studentId: STUDENT });
  });

  it("posts the answer, the typed name and the code, and passes on whether the copy finished", async () => {
    respond({ ok: true, completed: false, warning: null });
    const input = { studentId: STUDENT, answer: "no_consent" as const, typedName: "Meera Sharma", code: "123456", useImage: false };
    expect(await signForm("n1", input)).toEqual({ ok: true, value: { completed: false, warning: null } });
    expect(calls[0]!.url).toBe("/api/parent/notices/n1/sign");
    expect(JSON.parse(String(lastInit().body))).toEqual(input);
  });

  it("hands back a refusal in the endpoint's own words", async () => {
    respond({ ok: false, error: "That code isn't right." }, 409);
    expect(await signForm("n1", { studentId: STUDENT, answer: "consent", typedName: "M", code: "1", useImage: false })).toEqual({
      ok: false,
      error: "That code isn't right.",
    });
  });

  it("asks Finish for one child's copy", async () => {
    respond({ ok: true });
    expect(await finishForm("n1", STUDENT)).toEqual({ ok: true, value: null });
    expect(calls[0]!.url).toBe("/api/parent/notices/n1/sign/finish");
    expect(JSON.parse(String(lastInit().body))).toEqual({ studentId: STUDENT });
  });

  it("points the downloads at their endpoints, ids escaped", () => {
    expect(noticeDocumentHref("n1", STUDENT)).toBe(`/api/parent/notices/n1/document?student=${STUDENT}`);
    expect(signedCopyHref(STUDENT, "c/1")).toBe(`/api/parent/children/${STUDENT}/signed/c%2F1/pdf`);
  });

  it("reads a child's signed forms beside their documents, and none when the endpoint sends none", async () => {
    respond({ ok: true, documents: [], signed: [{ id: "c1" }] });
    expect(await fetchDocuments(STUDENT)).toEqual({ ok: true, value: { documents: [], signed: [{ id: "c1" }] } });
    respond({ ok: true, documents: [] });
    expect(await fetchDocuments(STUDENT)).toEqual({ ok: true, value: { documents: [], signed: [] } });
  });
});

describe("a file the family uploads (the signing tail's S6)", () => {
  const STUDENT = "cccccccc-0000-4000-8000-0000000000a1";

  it("asks a one-time link for one child's file, with what it is and its size", async () => {
    respond({ ok: true, fileId: "f1", url: "https://store.test/up?token=t" });
    const input = { studentId: STUDENT, type: "image/png", size: 2048 };
    expect(await askFileLink("n1", input)).toEqual({ ok: true, value: { fileId: "f1", url: "https://store.test/up?token=t" } });
    expect(calls[0]!.url).toBe("/api/parent/notices/n1/file/link");
    expect(lastInit().method).toBe("POST");
    expect(JSON.parse(String(lastInit().body))).toEqual(input);
  });

  it("sends the bytes to the link with a plain PUT of their type, never replacing a file, and says when it didn't arrive", async () => {
    respond({});
    const file = new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" });
    expect(await sendFileBytes("https://store.test/up?token=t", file, "image/png")).toEqual({ ok: true, value: null });
    expect(calls[0]!.url).toBe("https://store.test/up?token=t");
    expect(lastInit().method).toBe("PUT");
    expect(lastInit().headers).toMatchObject({ "content-type": "image/png", "x-upsert": "false" });
    expect(lastInit().body).toBe(file);
    respond({}, 400);
    expect(await sendFileBytes("https://store.test/up?token=t", file, "image/png")).toEqual({ ok: false, error: UNREACHABLE });
  });

  it("gives the file to the notice for that child, and points its download at the endpoint", async () => {
    respond({ ok: true });
    const input = { studentId: STUDENT, fileId: "f1", type: "application/pdf", name: "scan.pdf" };
    expect(await giveFile("n1", input)).toEqual({ ok: true, value: null });
    expect(calls[0]!.url).toBe("/api/parent/notices/n1/file");
    expect(JSON.parse(String(lastInit().body))).toEqual(input);
    expect(familyUploadHref("n/1", STUDENT)).toBe(`/api/parent/notices/n%2F1/file?student=${STUDENT}`);
  });
});

describe("the parent's signature photo (the signing tail's S6)", () => {
  const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";

  it("reads the photo kept at each of the family's schools, and none when the endpoint sends none", async () => {
    respond({ ok: true, schools: [{ schoolId: SCHOOL, schoolName: "Sunrise School", url: null }] });
    expect(await fetchSignaturePhotos()).toEqual({ ok: true, value: [{ schoolId: SCHOOL, schoolName: "Sunrise School", url: null }] });
    expect(calls[0]!.url).toBe("/api/parent/signature");
    respond({ ok: true });
    expect(await fetchSignaturePhotos()).toEqual({ ok: true, value: [] });
  });

  it("asks a link for one school's photo, then keeps the photo sent with it", async () => {
    respond({ ok: true, fileId: "f1", url: "https://store.test/up?token=t" });
    expect(await askPhotoLink({ schoolId: SCHOOL, type: "image/jpeg", size: 4096 })).toEqual({ ok: true, value: { fileId: "f1", url: "https://store.test/up?token=t" } });
    expect(calls[0]!.url).toBe("/api/parent/signature/link");
    expect(JSON.parse(String(lastInit().body))).toEqual({ schoolId: SCHOOL, type: "image/jpeg", size: 4096 });
    respond({ ok: false, error: "That file isn't a PNG or JPEG photo." }, 409);
    expect(await keepSignaturePhoto({ schoolId: SCHOOL, fileId: "f1", type: "image/jpeg" })).toEqual({ ok: false, error: "That file isn't a PNG or JPEG photo." });
    expect(calls[1]!.url).toBe("/api/parent/signature");
    expect(lastInit().method).toBe("POST");
  });
});

describe("a child's leave (docs/children-leave.md)", () => {
  it("asks the child's leaves and hands on today with them", async () => {
    const leave = { id: "l1", startsOn: "2026-11-20", endsOn: "2026-11-22" };
    respond({ ok: true, today: "2026-11-19", leaves: [leave] });
    expect(await fetchChildLeaves("c 1")).toEqual({ ok: true, value: { today: "2026-11-19", leaves: [leave] } });
    expect(calls[0]!.url).toBe("/api/parent/children/c%201/leaves");
    expect(lastInit().cache).toBe("no-store");
  });

  it("posts a telling, uncached and with the cookie, and hands back a refusal with the field it is about", async () => {
    const telling = { requestKey: "k1", startsOn: "2026-11-20", endsOn: "2026-11-22", reason: "other", words: "" };
    respond({ ok: true, id: "l1" });
    expect(await tellChildLeave("c1", telling)).toEqual({ ok: true, id: "l1" });
    expect(calls[0]!.url).toBe("/api/parent/children/c1/leaves");
    expect(lastInit().method).toBe("POST");
    expect(lastInit().cache).toBe("no-store");
    expect(lastInit().credentials).toBe("same-origin");
    expect(JSON.parse(String(lastInit().body))).toEqual(telling);

    respond({ ok: false, error: "Say why, in up to 500 characters.", field: "words" }, 400);
    expect(await tellChildLeave("c1", telling)).toEqual({ ok: false, error: "Say why, in up to 500 characters.", field: "words" });
    globalThis.fetch = vi.fn(() => Promise.reject(new Error("offline"))) as never;
    expect(await tellChildLeave("c1", telling)).toEqual({ ok: false, error: UNREACHABLE, field: null });
  });

  it("posts a taking back, with the day the child is back from when there is one", async () => {
    respond({ ok: true });
    expect(await takeBackChildLeave("c1", "l1")).toEqual({ ok: true, value: null });
    expect(calls[0]!.url).toBe("/api/parent/children/c1/leaves/l1/back");
    expect(JSON.parse(String(lastInit().body))).toEqual({});
    await takeBackChildLeave("c1", "l1", "2026-11-22");
    expect(JSON.parse(String(lastInit().body))).toEqual({ backOn: "2026-11-22" });
  });

  it("posts a reason given later, and hands back a refusal with the field it is about", async () => {
    respond({ ok: true, id: "l1" });
    expect(await giveChildLeaveReason("c1", "l 1", { reason: "unwell", words: "Fever" })).toEqual({ ok: true, id: "l1" });
    expect(calls[0]!.url).toBe("/api/parent/children/c1/leaves/l%201/reason");
    expect(lastInit().method).toBe("POST");
    expect(JSON.parse(String(lastInit().body))).toEqual({ reason: "unwell", words: "Fever" });
    respond({ ok: false, error: "The school already has the reason for Aarav's leave.", field: null }, 409);
    expect(await giveChildLeaveReason("c1", "l1", { reason: "unwell", words: "" })).toEqual({ ok: false, error: "The school already has the reason for Aarav's leave.", field: null });
  });
});

describe("saving a change to a child's details", () => {
  it("hands the page the details the save answered with, so a reopened form holds them (#1767)", async () => {
    const details = { fullName: "Aarav Kumar", address: "14 Civil Lines, Jaipur" };
    globalThis.fetch = (async () => new Response(JSON.stringify({ ok: true, now: { today: "2026-12-23", signedIn: "u1", details } }))) as typeof fetch;
    expect(await changeChildDetail("stu-aarav", { kind: "detail", field: "address", value: details.address, who: "g-sunita" })).toEqual({
      ok: true,
      now: { today: "2026-12-23", signedIn: "u1", details, confirmation: null, checks: [] },
    });
    globalThis.fetch = originalFetch;
  });
});
