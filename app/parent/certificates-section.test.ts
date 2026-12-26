// @vitest-environment happy-dom
//
// "Ask for a certificate" on the family's page (should-have b50), drawn and
// pressed as the page is: one asking for one form however often it is sent, a
// new one once it is changed, Take back only until the school answers and
// never on one press, the newest reading on a slow line, and what the family
// of a child who has left reads (part 60's review of #1829).

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FAMILY_CERTIFICATE_WORDS as W, type FamilyCertificateRequest } from "@/lib/documents/family-certificates";

const { askForCertificate, fetchChildCertificates, takeBackCertificate } = vi.hoisted(() => ({ askForCertificate: vi.fn(), fetchChildCertificates: vi.fn(), takeBackCertificate: vi.fn() }));
vi.mock("./parent-api", () => ({ askForCertificate, fetchChildCertificates, takeBackCertificate }));

import CertificatesSection from "./CertificatesSection";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Mr Khan (Zoya's father) asked on Friday 4 December. */
const request = (certificate: string, over: Partial<FamilyCertificateRequest> = {}): FamilyCertificateRequest => ({
  id: certificate, certificate, purpose: "her passport", askedByName: "Imran Khan", askedAt: "2026-12-04T05:00:00Z",
  beingMade: false, takenBackAt: null, closedAt: null, outcome: null, reply: null, issuedNumber: null, ...over,
});
const answer = (...requests: FamilyCertificateRequest[]) => ({ ok: true, value: { certificates: ["Bonafide certificate", "Character certificate"], requests } });
const NOT_REACHED = { ok: false, error: "Rahat couldn't be reached.", field: null, stale: false };

let root: Root;
let page: HTMLElement;
const draw = (left = false) => act(async () => root.render(createElement(CertificatesSection, { studentId: "stu-zoya", childName: "Zoya", left })));
beforeEach(() => {
  vi.resetAllMocks();
  fetchChildCertificates.mockResolvedValue(answer());
  page = document.body.appendChild(document.createElement("div"));
  root = createRoot(page);
});
afterEach(async () => {
  await act(async () => root.unmount());
  page.remove();
});

const button = (words: string) => [...page.querySelectorAll("button")].find((b) => b.textContent === words);
const press = (words: string) => act(async () => button(words)!.click());
const takeBackOf = (certificate: string) => page.querySelector<HTMLButtonElement>(`button[aria-label="${W.takeBackAria(certificate)}"]`);
/** The box's own Take back, not the one beside a request. */
const confirmTakeBack = () => act(async () => [...page.querySelectorAll<HTMLButtonElement>("button:not([aria-label])")].find((b) => b.textContent === W.takeBack)!.click());
const send = () => act(async () => void page.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
const fill = (id: string, value: string) =>
  act(async () => {
    const box = page.querySelector<HTMLInputElement | HTMLSelectElement>(`#${id}`)!;
    const kind = box instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement;
    Object.getOwnPropertyDescriptor(kind.prototype, "value")!.set!.call(box, value);
    box.dispatchEvent(new Event(box instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
async function writeBonafide() {
  await press(W.ask);
  await fill("certificate-choice", "Bonafide certificate");
  await fill("certificate-purpose", "her passport");
}
const keysSent = () => askForCertificate.mock.calls.map((c) => (c[1] as { requestKey: string }).requestKey);

describe("Mr Khan asks for Zoya's bonafide certificate", () => {
  it("sends the same request when he presses again after an answer that never arrived", async () => {
    askForCertificate.mockResolvedValue(NOT_REACHED);
    await draw();
    await writeBonafide();
    await send();
    await send();
    expect(askForCertificate).toHaveBeenLastCalledWith("stu-zoya", expect.objectContaining({ certificate: "Bonafide certificate", purpose: "her passport" }));
    expect(keysSent()).toHaveLength(2);
    expect(new Set(keysSent()).size).toBe(1);
  });

  it("sends a new request once he changes what it is for, or which certificate", async () => {
    askForCertificate.mockResolvedValue(NOT_REACHED);
    await draw();
    await writeBonafide();
    await send();
    await fill("certificate-purpose", "a bank account");
    await send();
    await fill("certificate-choice", "Character certificate");
    await send();
    expect(new Set(keysSent()).size).toBe(3);
  });

  it("shows Mrs Khan's request when she asked for the same one first", async () => {
    askForCertificate.mockResolvedValue({ ok: false, error: W.errors.open, field: null, stale: true });
    await draw();
    await writeBonafide();
    fetchChildCertificates.mockResolvedValue(answer(request("Bonafide certificate", { askedByName: "Sana Khan" })));
    await send();
    expect(page.textContent).toContain(W.errors.open);
    expect(page.textContent).toContain("Asked by Sana Khan on 4 December 2026.");
  });
});

describe("Take back on a certificate the family asked for", () => {
  it("shows only while the school has still to answer", async () => {
    fetchChildCertificates.mockResolvedValue(
      answer(
        request("Bonafide certificate"),
        request("Character certificate", { closedAt: "2026-12-07T05:00:00Z", outcome: "declined", reply: "Please come to the office." }),
        request("Sports certificate", { closedAt: "2026-12-07T05:00:00Z", outcome: "issued", issuedNumber: "DPS/CT/2026-27/0001" }),
        request("Study certificate", { takenBackAt: "2026-12-05T05:00:00Z" }),
      ),
    );
    await draw();
    expect([...page.querySelectorAll("li")]).toHaveLength(4);
    expect([...page.querySelectorAll("button[aria-label]")].map((b) => b.getAttribute("aria-label"))).toEqual([W.takeBackAria("Bonafide certificate")]);
  });

  it("asks first, and takes it back only on the second press", async () => {
    takeBackCertificate.mockResolvedValue({ ok: true, value: null });
    fetchChildCertificates.mockResolvedValue(answer(request("Bonafide certificate")));
    await draw();
    await act(async () => takeBackOf("Bonafide certificate")!.click());
    expect(takeBackCertificate).not.toHaveBeenCalled();
    expect(page.textContent).toContain(W.takeBackSure("Bonafide certificate"));
    await confirmTakeBack();
    expect(takeBackCertificate.mock.calls).toEqual([["stu-zoya", "Bonafide certificate"]]);
  });

  it("keeps the second request taken back when the reading after the first one answers last", async () => {
    const back = { takenBackAt: "2026-12-05T05:00:00Z" };
    takeBackCertificate.mockResolvedValue({ ok: true, value: null });
    fetchChildCertificates.mockResolvedValue(answer(request("Bonafide certificate"), request("Character certificate")));
    await draw();
    const answers: ((value: unknown) => void)[] = [];
    fetchChildCertificates.mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
    for (const certificate of ["Bonafide certificate", "Character certificate"]) {
      await act(async () => takeBackOf(certificate)!.click());
      await confirmTakeBack();
    }
    await act(async () => answers[1]!(answer(request("Bonafide certificate", back), request("Character certificate", back))));
    await act(async () => answers[0]!(answer(request("Bonafide certificate", back), request("Character certificate"))));
    expect(page.textContent).not.toContain(W.state.asked);
    expect(takeBackOf("Character certificate")).toBeNull();
  });
});

describe("A transfer certificate written as the name", () => {
  async function writeTransfer() {
    await press(W.ask);
    await act(async () => {
      const choice = page.querySelector<HTMLSelectElement>("#certificate-choice")!;
      choice.value = [...choice.options].at(-1)!.value;
      choice.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await fill("certificate-name", "Transfer certificate");
    await fill("certificate-purpose", "her new school");
    await send();
  }

  it("sends the family of Zoya, who has left, to the school office, since their page has no Leaving the school", async () => {
    await draw(true);
    await writeTransfer();
    expect(page.textContent).toContain(W.errors.transferLeft);
    expect(page.textContent).not.toContain("Leaving the school");
    expect(askForCertificate).not.toHaveBeenCalled();
  });

  it("sends the family of a child still at the school to Leaving the school", async () => {
    askForCertificate.mockResolvedValue({ ok: false, error: W.errors.transfer, field: "certificate", stale: false });
    await draw();
    await writeTransfer();
    expect(page.textContent).toContain(W.errors.transfer);
  });
});
