import { describe, expect, it } from "vitest";
import { signingItem } from "./signing-items";

// Signing in Waiting for you (the signing tail's S2b).
describe("a signing waiting for the person", () => {
  const base = {
    signingId: "s1",
    title: "Transfer certificate, Aarav Kumar",
    role: "Checked by",
    sentByName: "Meera Principal",
    sentAt: "2026-11-10T20:00:00Z",
  };

  it("asks a signer to sign as their role, opening the signing's page, counted from the day it was sent in India", () => {
    expect(signingItem("dev-school", { ...base, waitingFor: "sign" })).toEqual({
      key: "signing:s1:sign",
      what: "Sign: Transfer certificate, Aarav Kumar",
      detail: "As Checked by · Sent by Meera Principal",
      dueOn: null,
      arrivedOn: "2026-11-11",
      arrived: "Sent",
      urgent: false,
      href: "/dev-school/signing/s1",
      action: "Open and sign",
    });
  });

  it("asks the issuer to complete it once everyone has signed", () => {
    expect(signingItem("dev-school", { ...base, role: null, waitingFor: "complete" })).toMatchObject({
      key: "signing:s1:complete",
      what: "Complete: Transfer certificate, Aarav Kumar",
      detail: "Everyone has signed",
      action: "Open and complete",
    });
  });

  it("tells the issuer when a signer's last day has passed and her post's next holder signs in her place", () => {
    expect(signingItem("dev-school", { ...base, role: "Class teacher", waitingFor: "passed" })).toMatchObject({
      key: "signing:s1:passed",
      what: "A signer has left: Transfer certificate, Aarav Kumar",
      detail: "Whoever holds their post now signs as Class teacher, or the admin",
      action: "Open the signing",
    });
  });
});
