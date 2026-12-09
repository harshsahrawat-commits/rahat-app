import { describe, expect, it } from "vitest";

/**
 * A reply as the case keeps it (reply-reader.ts): the person's own words with
 * the email they replied to, the signature and the phone's last line taken
 * off, a reply written between the quoted questions kept with them, and stop
 * read only when it is unmistakable.
 */

import { MAX_REPLY_CHARS, readReply } from "./reply-reader";

describe("the person's own words", () => {
  it("takes off the email replied to below a Gmail line, the signature and the phone's last line", () => {
    const body = [
      "Hello Rahat,",
      "",
      "The rota is on the staffroom wall but nobody follows it.",
      "",
      "Sent from my iPhone",
      "",
      "On Mon, 24 Nov 2026 at 09:12, Rahat <questions@ask.userahat.com> wrote:",
      "> Dear Mrs Sunita Sharma,",
      "> 1. Is the lunch-duty rota followed today?",
    ].join("\r\n");
    expect(readReply(body)).toEqual({ text: "Hello Rahat,\n\nThe rota is on the staffroom wall but nobody follows it.", stop: false, cutShort: false });

    const signed = "Half-day leave is signed by me.\n\n-- \nAnita Kapoor\nVice principal\n\nOn Tue, 25 Nov 2026, Rahat\n<questions@ask.userahat.com> wrote:\n> Who signs?";
    expect(readReply(signed).text).toBe("Half-day leave is signed by me.");
  });

  it("takes off an Outlook reply's original, a Hindi Gmail line, and a quoted block with no line above it", () => {
    const outlook = "Payslips are printed on the 1st.\n\n________________________________\nFrom: Rahat <questions@ask.userahat.com>\nSent: Monday, 24 November 2026 9:12 AM\nSubject: A few questions";
    expect(readReply(outlook).text).toBe("Payslips are printed on the 1st.");
    const bare = "Payslips are printed on the 1st.\n\nFrom: Rahat <questions@ask.userahat.com>\nDate: 24 November 2026\nSubject: A few questions\n\nDear Mr Verma,";
    expect(readReply(bare).text).toBe("Payslips are printed on the 1st.");
    const hindi = "हाँ, रोस्टर का पालन होता है।\n\nसोम, 24 नव॰ 2026 को 9:12 am बजे Rahat <questions@ask.userahat.com> ने लिखा:\n> Is the rota followed?";
    expect(readReply(hindi).text).toBe("हाँ, रोस्टर का पालन होता है।");
    expect(readReply("Yes, every day.\n\n> Is the rota followed?\n> Thank you").text).toBe("Yes, every day.");
  });

  it("takes off a Hindi Gmail line wrapped over two lines, with the line above it", () => {
    const wrapped = "हाँ, रजिस्टर में लिखा जाता है।\n\nसोम, 24 नव॰ 2026 को 9:12 am बजे Rahat <questions@reply.userahat.com>\nने लिखा:\n> प्रश्न";
    expect(readReply(wrapped).text).toBe("हाँ, रजिस्टर में लिखा जाता है।");
  });

  it("keeps a line of the person's own that says someone wrote something, and a divider they typed", () => {
    const quoting = 'Yes we use the register.\n\nOn the leave form, the principal wrote:\n"Apply two days ahead."\nThat is the rule.';
    expect(readReply(quoting).text).toBe(quoting);
    const hindi = "हाँ।\nप्रधानाचार्य ने लिखा:\nदो दिन पहले आवेदन करें।";
    expect(readReply(hindi).text).toBe(hindi);
    expect(readReply("Timings\n--\n8:00 assembly\n9:00 first period").text).toBe("Timings\n--\n8:00 assembly\n9:00 first period");
  });

  it("keeps such a line when it holds a date or a Class number, and still takes off a Thunderbird line that names only the time", () => {
    const dated = 'We follow it.\n\nOn 15 August 2025 the principal wrote:\n"Apply two days ahead."\nThat is the rule.';
    expect(readReply(dated).text).toBe(dated);
    const hindi = "हाँ।\nकक्षा 8 की कक्षाध्यापिका ने लिखा:\nदो दिन पहले आवेदन करें।";
    expect(readReply(hindi).text).toBe(hindi);
    expect(readReply("Yes, daily.\n\nOn 24/11/26 9:12 am, Rahat wrote:\nDear Mrs Sharma,\nIs the rota followed?").text).toBe("Yes, daily.");
  });

  it("takes off the email replied to when the person wrote above it and their mail adds a footer under it", () => {
    const quote = "On Mon, 24 Nov 2026 at 09:12, Rahat <q@x.com> wrote:\n> Dear Anita,\n> 1. Is the rota followed?";
    const footer = "This email and any attachments are confidential and intended for the addressee only.";
    expect(readReply(`The register is kept by the office.\n\n${quote}\n\n${footer}`).text).toBe("The register is kept by the office.");
    expect(readReply(`My answers are below.\n\nSent from my iPhone\n\n${quote}\n\nNo, not since March.\n\n> Thank you,\n> Rahat`).text).toBe(
      "My answers are below.\n\nSent from my iPhone\n\n> Dear Anita,\n> 1. Is the rota followed?\n\nNo, not since March.",
    );
    expect(readReply(`Sent from my iPhone\n\n${quote}\n\nNo, not since March.`).text).toBe("Sent from my iPhone\n\n> Dear Anita,\n> 1. Is the rota followed?\n\nNo, not since March.");
  });

  it("keeps an answer typed under the quoted email when only a greeting or a sign-off stands above it", () => {
    const quote = "On Mon, 24 Nov 2026 at 09:12, Rahat <q@x.com> wrote:\n> Dear Anita,\n> 1. Is the rota followed?";
    expect(readReply(`Hi Rahat,\n\n${quote}\n\nNo, not since March.`).text).toBe("Hi Rahat,\n\n> Dear Anita,\n> 1. Is the rota followed?\n\nNo, not since March.");
    const outlook = `Regards,\nAnita Kapoor\nPGT Mathematics\n\n${quote}\n\nNo, not since March.`;
    expect(readReply(outlook).text).toContain("No, not since March.");
  });

  it("keeps a reply written between the quoted questions, with the questions beside each answer", () => {
    const between = [
      "On Mon, 24 Nov 2026 at 09:12, Rahat <questions@ask.userahat.com> wrote:",
      "> 1. Is the lunch-duty rota followed today?",
      "",
      "No, not since the new building.",
      "",
      "> 2. Who signs a half-day leave?",
      "",
      "The vice principal.",
      "",
      "> Thank you,",
      "> Rahat",
    ].join("\n");
    expect(readReply(between).text).toBe(
      "> 1. Is the lunch-duty rota followed today?\n\nNo, not since the new building.\n\n> 2. Who signs a half-day leave?\n\nThe vice principal.",
    );
  });

  it("keeps a reply that is only attachments as no words, and cuts one longer than a case keeps", () => {
    expect(readReply("\n\nOn Mon, 24 Nov 2026, Rahat <q@x.com> wrote:\n> Hi")).toEqual({ text: "", stop: false, cutShort: false });
    const long = readReply("a".repeat(MAX_REPLY_CHARS + 10));
    expect(long.text).toHaveLength(MAX_REPLY_CHARS);
    expect(long.cutShort).toBe(true);
  });

  it("keeps an answer line that only looks like a phone's or a header", () => {
    expect(readReply("Sent from my desk in the office, the registers go to the principal.").text).toBe(
      "Sent from my desk in the office, the registers go to the principal.",
    );
    expect(readReply("On Mondays the bus leaves at 7.\nFrom: the gate, every day.").text).toBe("On Mondays the bus leaves at 7.\nFrom: the gate, every day.");
  });
});

describe("saying stop", () => {
  it("reads stop when the whole reply says it, in any case or with a full stop, in English or Hindi", () => {
    for (const said of ["Stop", "STOP.", "Please stop!", "Please unsubscribe me", "Don't email me", "no more emails please", "बंद करें", "कृपया ईमेल मत भेजें।"]) {
      expect(readReply(`${said}\n\nSent from my Android\n\nOn Mon, 24 Nov 2026, Rahat <q@x.com> wrote:\n> Hi`).stop).toBe(true);
    }
  });

  it("reads stop said with a greeting or a sign-off, above a footer, or typed under the quoted email", () => {
    const quote = "On Mon, 24 Nov 2026 at 09:12, Rahat <q@x.com> wrote:\n> Dear Anita,\n> 1. Is the rota followed?";
    for (const said of [
      "Stop\nThanks",
      "Stop.\n\nRegards,\nAnita Kapoor",
      "Please stop, thank you",
      "Hi Rahat,\nPlease stop.\nThanks & regards,\nAnita Kapoor\nVice principal",
      "बंद करें\nधन्यवाद",
      `Stop\n\n${quote}\n\nThis email and any attachments are confidential.`,
      `${quote}\n\nStop`,
      `Sent from my iPhone\n\n${quote}\n\nStop`,
      `Dear Sir,\n\n${quote}\n\nStop`,
      "Please stop\n\nRegards,\nAnita Kapoor\nPGT Mathematics\nDelhi Public School, Rohini",
      "Please stop\n\nRegards,\nAnita Kapoor\nPGT Mathematics\nDelhi Public School, Rohini\n9876543210",
      "Respected Sir,\nPlease stop.",
      "Stop\nThanking you\nAnita Kapoor",
      "Please stop sending these emails.",
      "Kindly stop sending me these emails, thank you",
      "Stop emailing please",
      "Kindly please stop sending these emails",
      "Please kindly stop emailing me",
      "Stop emailing me kindly",
      "कृपया बंद करो",
    ]) {
      expect(readReply(said).stop, said).toBe(true);
    }
  });

  it("reads stop from the subject only when the reply has no words of its own", () => {
    expect(readReply("", "Re: Unsubscribe").stop).toBe(true);
    expect(readReply("The rota is not followed.", "Stop").stop).toBe(false);
  });

  it("never reads stop in an answer that mentions stopping", () => {
    for (const said of [
      "Stop the bus at the gate.",
      "We stop taking attendance at 9.",
      "Please stop by the office on Monday.",
      "stop\nAlso, the rota is on the wall.",
      "Stop the bus at the gate.\nThanks",
      "Thanks",
      "Stop\nThanks\nAlso the rota is on the staffroom wall now.",
      "Stop the bus at the gate.\nThanks\nAnita Kapoor\nPGT\nDPS",
    ]) {
      expect(readReply(said).stop).toBe(false);
    }
  });
});
