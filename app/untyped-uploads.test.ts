// @vitest-environment happy-dom
// A PDF or photo that a computer gives no type, or "application/x-pdf", is still taken by the admission form, the
// year planner upload and the book list upload, and reaches the storage under the type its ending names (#1739).

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import ApplyForm from "@/app/apply/[school]/ApplyForm";
import { calendarCopy } from "@/app/[school]/admin/calendar/copy";
import { PlannerUpload } from "@/app/[school]/admin/calendar/Planner";
import { welcomeGuideCopy } from "@/app/[school]/admin/guide/copy";
import WelcomeGuideManager from "@/app/[school]/admin/guide/WelcomeGuideManager";
import { emptyDraft, type PublicPage } from "@/lib/admissions/application";
import { EMPTY_GUIDE } from "@/lib/school/welcome-guide-rules";
import { DEFAULT_TERMS } from "@/lib/terms";

const sent: { type: string; contentType: string }[] = [];
const asked: { type: string }[][] = [];

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }) }));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    storage: {
      from: () => ({
        uploadToSignedUrl: async (_path: string, _token: string, file: File, options: { contentType: string }) => {
          sent.push({ type: file.type, contentType: options.contentType });
          return { error: null };
        },
      }),
    },
  }),
}));
const links = async (_school: string, input: { files: { type: string }[] }) => {
  asked.push(input.files.map((f) => ({ type: f.type })));
  return { ok: true, fileId: "f1", listId: "l1", links: input.files.map((_, i) => ({ path: `p${i}`, token: "t" })) };
};
vi.mock("@/app/actions/setup-calendar", () => ({
  plannerUploadLinks: (school: string, input: { files: { type: string }[] }) => links(school, input),
  readPlanner: async () => ({ ok: true, fileId: "f1", reading: { days: [] } }),
  savePlannerDays: async () => ({ ok: true }),
  announceCalendarChange: async () => ({ ok: true }),
}));
vi.mock("@/app/actions/setup-welcome-guide", () => ({
  bookListUploadLinks: (school: string, input: { files: { type: string }[] }) => links(school, input),
  recordBookList: async () => ({ ok: true }),
  saveWelcomeGuide: async () => ({ ok: true }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let done: (() => void)[] = [];
afterEach(() => {
  done.forEach((f) => f());
  done = [];
  sent.length = 0;
  asked.length = 0;
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 30)));

function show(element: React.ReactElement) {
  const page = document.createElement("div");
  document.body.append(page);
  const root = createRoot(page);
  act(() => root.render(element));
  done.push(() => {
    act(() => root.unmount());
    page.remove();
  });
  return page;
}

function button(page: HTMLElement, words: string) {
  const found = [...page.querySelectorAll("button")].filter((b) => b.textContent?.trim() === words).at(-1);
  if (!found) throw new Error(`no button "${words}" among ${[...page.querySelectorAll("button")].map((b) => b.textContent).join(" | ")}`);
  return found;
}
const press = async (page: HTMLElement, words: string) => {
  await act(async () => button(page, words).click());
  await settle();
};

async function choose(input: HTMLInputElement, ...files: File[]) {
  Object.defineProperty(input, "files", { configurable: true, value: files });
  Object.defineProperty(input, "value", { configurable: true, writable: true, value: "" });
  await act(async () => void input.dispatchEvent(new Event("change", { bubbles: true })));
}

const file = (name: string, type: string) => new File(["x"], name, { type });

describe("A PDF or photo the computer gives no type", () => {
  it("is taken by the admission form and sent as what its ending names", async () => {
    const SESSION = "00000000-0000-4000-8000-000000000001";
    const CLASS = "00000000-0000-4000-8000-000000000002";
    const school: PublicPage = {
      school: { name: "Sunrise", slug: "sunrise" },
      settings: [],
      sessions: [{ id: SESSION, name: "2027-28", taking: true, note: null, classes: [{ id: CLASS, name: "Class I", level: 1, form: "application", reason: null, transfer_only: false, streams: null, age: null }] }],
    };
    const person = { name: "", guardianRelation: "", phone: "", email: "" };
    window.localStorage.setItem(
      "rahat-apply:sunrise",
      JSON.stringify({
        ...emptyDraft(),
        sessionId: SESSION,
        classId: CLASS,
        firstName: "Asha",
        dateOfBirth: "2021-05-01",
        gender: "girl",
        people: { father: person, mother: { ...person, name: "Meena", phone: "9876543210", email: "meena@example.com" }, guardian: person },
        main: "mother",
        signIn: "mother",
        address: "12 Park Road",
        pincode: "110001",
        firstTime: "yes",
      }),
    );
    const bodies: { documents?: { type: string }[] }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: { body: string }) => {
      bodies.push(JSON.parse(init.body));
      const answer = url.endsWith("/documents")
        ? { ok: true, received: [] }
        : { ok: true, reference: "R1", kind: "application", reason: null, emailedTo: null, uploadsFailed: false, firstList: null, uploads: [{ kind: "photo", n: 1, path: "p", token: "t" }, { kind: "birth_certificate", n: 1, path: "q", token: "t" }] };
      return new Response(JSON.stringify(answer));
    });
    const page = show(createElement(ApplyForm, { page: school, terms: DEFAULT_TERMS, today: "2026-12-23", robotCheckSiteKey: null }));
    await settle();
    const next = () => act(async () => void page.querySelector("form")!.requestSubmit());
    for (let i = 0; i < 5; i++) await next();
    await settle();
    const inputs = () => [...page.querySelectorAll<HTMLInputElement>('input[type="file"]')];
    await choose(inputs()[0]!, file("asha.JPEG", ""));
    await choose(inputs()[0]!, file("birth.pdf", "application/x-pdf"));
    expect(page.querySelectorAll('[role="alert"]')).toHaveLength(0);
    await next();
    for (const tick of page.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')) await act(async () => tick.click());
    await next();
    await settle();
    await settle();
    expect(bodies[0]?.documents?.map((d) => d.type)).toEqual(["image/jpeg", "application/pdf"]);
    expect(sent).toEqual([
      { type: "image/jpeg", contentType: "image/jpeg" },
      { type: "application/pdf", contentType: "application/pdf" },
    ]);
  });

  it("is taken by the year planner upload and sent as what its ending names", async () => {
    const copy = calendarCopy(DEFAULT_TERMS);
    const view = { session: { id: "s1" }, planner: { current: null, earlier: [] } };
    const page = show(createElement(PlannerUpload, { school: "sunrise", view: view as never, copy, added: null, onRead: () => {} }));
    await press(page, copy.planner.upload);
    await choose(page.querySelector<HTMLInputElement>('input[type="file"]')!, file("planner.pdf", ""));
    await press(page, copy.planner.submit);
    await settle();
    expect(asked).toEqual([[{ type: "application/pdf" }]]);
    expect(sent).toEqual([{ type: "application/pdf", contentType: "application/pdf" }]);
  });

  it("is taken by the book list upload and sent as what its ending names", async () => {
    const copy = welcomeGuideCopy(DEFAULT_TERMS);
    const page = show(createElement(WelcomeGuideManager, { school: "sunrise", terms: DEFAULT_TERMS, guide: EMPTY_GUIDE, lastSaved: null, classes: [{ id: "c1", name: "Class I", current: null, earlier: [] }] } as never));
    await press(page, copy.upload);
    const input = page.querySelector<HTMLInputElement>('input[type="file"]')!;
    await choose(input, file("page 1.png", ""), file("page 2.jpg", "image/pjpeg"));
    await press(page, copy.upload);
    await settle();
    expect(asked).toEqual([[{ type: "image/png" }, { type: "image/jpeg" }]]);
    expect(sent.map((s) => s.contentType)).toEqual(["image/png", "image/jpeg"]);
  });
});
