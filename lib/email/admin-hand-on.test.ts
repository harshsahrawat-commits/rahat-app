import { describe, expect, it } from "vitest";
import { buildHandedOnFrom, buildHandedOnTo } from "./admin-hand-on";

const NOTE = {
  school: "Sunrise Public School",
  by: "Meera Kapoor",
  previousName: "Anita Desai",
  nextName: "Kavita Rao",
  nextEmail: "kavita.rao@example.test",
  appUrl: "https://app.userahat.com",
};

describe("the two emails when the admin account is handed on", () => {
  it("tells Anita's address who handed it on and to whom, that the address no longer opens it, and that her diary and chats were erased", () => {
    const { subject, text } = buildHandedOnFrom({ ...NOTE, previousEmail: "anita@example.test" });
    expect(subject).toBe("Sunrise Public School's admin account has been handed on");
    expect(text).toMatch(/^Hi Anita,/);
    expect(text).toContain("Meera Kapoor has handed Sunrise Public School's admin account in Rahat on to Kavita Rao.");
    expect(text).toContain("this address (anita@example.test) no longer opens it");
    expect(text).toContain("signed out");
    expect(text).toContain("Your diary and your chats with Rahat on the account have been erased");
  });

  it("tells Kavita where to sign in with her own address, with no link to click", () => {
    const { subject, text } = buildHandedOnTo(NOTE);
    expect(subject).toBe("Sunrise Public School has handed you its admin account in Rahat");
    expect(text).toMatch(/^Hi Kavita,/);
    expect(text).toContain("open app.userahat.com in a browser, type this email address (kavita.rao@example.test)");
    expect(text).not.toMatch(/https?:\/\//);
  });
});
