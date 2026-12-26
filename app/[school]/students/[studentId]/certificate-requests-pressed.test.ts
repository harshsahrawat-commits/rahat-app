// @vitest-environment happy-dom
//
// "Certificates asked for" on Zoya's record (should-have b50), pressed as the
// page draws it: Given and Decline close nothing before they have asked,
// Decline sends the reason the family reads, and a certificate a colleague
// already started is named before a new one takes its place (part 60's review
// of #1822).

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CERTIFICATE_REQUEST_WORDS as w, type OfficeCertificateRequest } from "@/lib/documents/certificate-requests";

const { answerCertificateRequest, makeRequestedCertificate } = vi.hoisted(() => ({ answerCertificateRequest: vi.fn(), makeRequestedCertificate: vi.fn() }));
vi.mock("@/app/actions/certificate-requests", () => ({ answerCertificateRequest }));
vi.mock("@/app/actions/documents", () => ({ makeRequestedCertificate }));

import CertificateRequests from "./CertificateRequests";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
/** Mr Khan (Zoya's father) asked for her bonafide certificate on Friday 4 December. */
const asked: OfficeCertificateRequest = {
  id: id(1), studentId: id(11), childName: "Zoya Khan", certificate: "Bonafide certificate", purpose: "her passport",
  askedByName: "Mr Khan", askedAt: "2026-12-04T09:00:00Z", documentId: null, documentState: "none", documentOpens: false,
  madeByName: null, takenBackAt: null, closedAt: null, closedByName: null, outcome: null, reply: null,
};
/** The same request once Mrs Iyer (office) has started its certificate. */
const startedByMrsIyer: OfficeCertificateRequest = { ...asked, documentId: id(40), documentState: "making", madeByName: "Mrs Iyer" };

let root: Root;
let page: HTMLElement;
const draw = (request: OfficeCertificateRequest) =>
  act(async () => root.render(createElement(CertificateRequests, { school: "sunrise", first: "Zoya", requests: [request], formats: [], terms: [], firstTerm: null })));
beforeEach(() => {
  vi.clearAllMocks();
  // Refused, so the page stays as it is instead of reloading.
  answerCertificateRequest.mockResolvedValue({ ok: false, error: "not now" });
  makeRequestedCertificate.mockResolvedValue({ ok: false, error: "not now" });
  page = document.body.appendChild(document.createElement("div"));
  root = createRoot(page);
});
afterEach(async () => {
  await act(async () => root.unmount());
  page.remove();
});

const button = (words: string) => [...page.querySelectorAll("button")].find((b) => b.textContent === words);
const press = (words: string) => act(async () => button(words)!.click());
async function write(reason: string) {
  const box = page.querySelector("textarea")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(box, reason);
    box.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("The office answers a certificate Zoya's family asked for", () => {
  it("Given asks first, and only Confirm closes the request as given on paper", async () => {
    await draw(asked);
    await press(w.given);
    expect(answerCertificateRequest).not.toHaveBeenCalled();
    expect(page.textContent).toContain(w.givenSure("Zoya"));
    await press(w.confirmGiven);
    expect(answerCertificateRequest.mock.calls).toEqual([["sunrise", { requestId: asked.id, outcome: "given", reply: null }]]);
  });

  it("Decline asks for the reason first, and sends it to the family as declined", async () => {
    await draw(asked);
    await press(w.decline);
    expect(button(w.confirmDecline)!.disabled).toBe(true);
    expect(answerCertificateRequest).not.toHaveBeenCalled();
    await write("Please bring the birth certificate first.");
    await press(w.confirmDecline);
    expect(answerCertificateRequest.mock.calls).toEqual([["sunrise", { requestId: asked.id, outcome: "declined", reply: "Please bring the birth certificate first." }]]);
  });

  it("says Mrs Iyer has started it, and makes a new one in its place only after Start again", async () => {
    await draw(startedByMrsIyer);
    expect(page.textContent).toContain(w.state.making("Mrs Iyer"));
    expect(button(w.make)).toBeUndefined();
    await press(w.makeAgain);
    expect(page.textContent).toContain(w.startsAgain);
    await press(w.make);
    expect(makeRequestedCertificate).toHaveBeenCalledWith("sunrise", expect.objectContaining({ requestId: asked.id, insteadOf: id(40) }));
  });

  it("names no earlier certificate when the page showed none, so one a colleague started meanwhile is not replaced", async () => {
    await draw(asked);
    await press(w.make);
    expect(makeRequestedCertificate).toHaveBeenCalledWith("sunrise", expect.objectContaining({ requestId: asked.id, insteadOf: null }));
  });
});
