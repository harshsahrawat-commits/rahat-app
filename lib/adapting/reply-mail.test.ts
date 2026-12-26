import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { hasPlace, placedPhoto } from "@/lib/test-utils/placed-photo";
import { attachmentFileId, bareAddress, plainWords, receiveReply, replyTokenIn, signatureIsValid, type ReplyDeps } from "./reply-mail";

// A reply to an email of questions coming back into its case (A10), with the database and Resend stood in.

const SECRET = `whsec_${Buffer.from("a test secret of some length").toString("base64")}`;
const sign = (id: string, ts: string, body: string) =>
  `v1,${createHmac("sha256", Buffer.from(SECRET.slice(6), "base64")).update(`${id}.${ts}.${body}`).digest("base64")}`;

describe("the signature", () => {
  const body = '{"type":"email.received"}';
  const now = 1_800_000_000;
  const ok = { secret: SECRET, id: "msg_1", timestamp: String(now), body, nowS: now };
  it("takes a v1 signature of the id, moment and body made with the secret, among several", () => {
    expect(signatureIsValid({ ...ok, signature: sign("msg_1", String(now), body) })).toBe(true);
    expect(signatureIsValid({ ...ok, signature: `v1,AAAA ${sign("msg_1", String(now), body)}` })).toBe(true);
  });
  it("refuses another body, another id, an old or future moment, a missing header and another secret", () => {
    const sig = sign("msg_1", String(now), body);
    expect(signatureIsValid({ ...ok, body: body + " ", signature: sig })).toBe(false);
    expect(signatureIsValid({ ...ok, id: "msg_2", signature: sig })).toBe(false);
    expect(signatureIsValid({ ...ok, nowS: now + 301, signature: sig })).toBe(false);
    expect(signatureIsValid({ ...ok, nowS: now - 301, signature: sig })).toBe(false);
    expect(signatureIsValid({ ...ok, signature: null })).toBe(false);
    expect(signatureIsValid({ ...ok, signature: sig.replace("v1,", "v2,") })).toBe(false);
    expect(signatureIsValid({ ...ok, secret: `whsec_${Buffer.from("another").toString("base64")}`, signature: sig })).toBe(false);
  });
});

describe("addresses and words", () => {
  it("reads a bare address and the token of Rahat's reply address at its own domain only", () => {
    expect(bareAddress("Anita Kapoor <Anita@School.in>")).toBe("anita@school.in");
    expect(bareAddress("not an address")).toBeNull();
    const T = "0123456789abcdef0123456789abcdef";
    expect(replyTokenIn(["x@y.in", `Rahat <reply+${T}@reply.userahat.com>`], "reply.userahat.com")).toEqual({ token: T, address: `reply+${T}@reply.userahat.com` });
    expect(replyTokenIn([`reply+${T}@elsewhere.com`], "reply.userahat.com")).toBeNull();
    expect(replyTokenIn([`reply+short@reply.userahat.com`], "reply.userahat.com")).toBeNull();
  });
  it("makes one file id from the same ids, a uuid", () => {
    expect(attachmentFileId("em_1", "a1")).toBe(attachmentFileId("em_1", "a1"));
    expect(attachmentFileId("em_1", "a1")).not.toBe(attachmentFileId("em_1", "a2"));
    expect(attachmentFileId("em_1", "a1")).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
  it("takes the text part, or the HTML with its tags out", () => {
    expect(plainWords({ text: "Hello", html: "<p>x</p>" })).toBe("Hello");
    expect(plainWords({ html: "<p>Leave &amp; forms</p><div>go<br>here</div><style>p{}</style>" })).toBe("Leave & forms\ngo\nhere\n");
  });
});

const T = "0123456789abcdef0123456789abcdef";
const TARGET = { email_id: "e-1", case_id: "c-1", school_id: "s-1", to_address: "sharma@school.test", person_removed: false };
const event = (over: Record<string, unknown> = {}) => ({
  type: "email.received",
  created_at: "2026-11-28T05:00:01Z",
  data: { email_id: "em_1", created_at: "2026-11-28T05:00:00Z", from: "Sharma <Sharma@School.test>", to: [`reply+${T}@reply.userahat.com`], subject: "Re: one question", ...over },
});
const PDF = new TextEncoder().encode("%PDF-1.7 a register");

function deps(over: { target?: unknown; taken?: unknown; answer?: { data?: unknown; error?: { message: string; hint?: string } }; attachments?: unknown[] } = {}) {
  const rpc = vi.fn(async (fn: string, args: Record<string, unknown>): Promise<{ data: unknown; error: { message: string; hint?: string } | null }> => {
    if (fn === "case_mail_reply_to") return { data: over.target === undefined ? TARGET : over.target, error: null };
    if (fn === "case_mail_take") return { data: over.taken ?? { id: "r-1", state: args.p_email ? "matched" : "unknown", email_id: args.p_email, source_id: null }, error: null };
    if (fn === "case_mail_answer") return { data: over.answer?.data ?? "src-1", error: over.answer?.error ?? null };
    return { data: null, error: null };
  });
  const resend = vi.fn(async (path: string) => ({
    ok: true,
    status: 200,
    json: async () => (path.endsWith("?limit=100") ? { data: over.attachments ?? [] } : { text: "The office keeps it.\n\nOn Mon, Rahat <reply@x> wrote:\n> Who keeps it?" }),
  }));
  const download = vi.fn(async () => PDF);
  const store = vi.fn(async () => true);
  return { rpc, resend, download, store } satisfies ReplyDeps & Record<string, unknown>;
}

describe("receiveReply", () => {
  it("keeps a reply from the address the email went to, reads its own words and saves them with its attachments", async () => {
    const d = deps({ attachments: [
      { id: "a1", filename: "register.pdf", size: PDF.length, content_type: "application/pdf", download_url: "https://inbound-cdn.resend.com/x" },
      { id: "a2", filename: "virus.exe", size: 10, content_type: "application/x-msdownload", download_url: "https://inbound-cdn.resend.com/y" },
    ] });
    expect(await receiveReply(event(), "reply.userahat.com", d)).toEqual({ kept: "saved", files: 1, filesLeft: 1 });
    expect(d.rpc).toHaveBeenCalledWith("case_mail_take", { p_provider_email_id: "em_1", p_from: "sharma@school.test", p_to: `reply+${T}@reply.userahat.com`, p_subject: "Re: one question", p_received_at: "2026-11-28T05:00:00Z", p_email: "e-1" });
    expect(d.rpc).toHaveBeenCalledWith("case_mail_answer", { p_received: "r-1", p_body: "The office keeps it.", p_stop: false });
    const fid = attachmentFileId("em_1", "a1");
    expect(d.store).toHaveBeenCalledWith(`s-1/case/c-1/${fid}.pdf`, PDF, "application/pdf");
    expect(d.rpc).toHaveBeenCalledWith("case_mail_file", expect.objectContaining({ p_source: "src-1", p_file_id: fid, p_part: 1, p_content_type: "application/pdf", p_name: "register.pdf" }));
  });

  it("keeps a photo emailed back without the place it was taken (#1916)", async () => {
    const photo = await placedPhoto();
    const d = deps({ attachments: [{ id: "a1", filename: "register.jpg", size: photo.length, content_type: "image/jpeg", download_url: "https://inbound-cdn.resend.com/x" }] });
    d.download.mockResolvedValueOnce(photo);
    expect(await receiveReply(event(), "reply.userahat.com", d)).toEqual({ kept: "saved", files: 1, filesLeft: 0 });
    const kept = (d.store.mock.calls[0] as unknown as [string, Uint8Array])[1];
    expect(await hasPlace(kept)).toBe(false);
    expect(d.rpc).toHaveBeenCalledWith("case_mail_file", expect.objectContaining({ p_size: kept.length }));
  });

  it("numbers photos of one paper in the order the email holds them, not by Resend's ids, and the same on a second delivery", async () => {
    const photo = (id: string, name: string) => ({ id, filename: name, size: PDF.length, content_type: "application/pdf", download_url: `https://inbound-cdn.resend.com/${id}` });
    const listed = [photo("2a", "p2.pdf"), photo("7f", "p3.pdf"), photo("c9", "p1.pdf"), photo("zz", "extra.pdf")];
    const signed = event({ attachments: [{ id: "c9" }, { id: "2a" }, { id: "7f" }] });
    const parts = async () => {
      const d = deps({ attachments: [...listed] });
      await receiveReply(signed, "reply.userahat.com", d);
      return d.rpc.mock.calls.filter(([fn]) => fn === "case_mail_file").map(([, a]) => [a.p_name, a.p_part]);
    };
    // One the signed event does not name goes last.
    const first = await parts();
    expect(first).toEqual([["p1.pdf", 1], ["p2.pdf", 2], ["p3.pdf", 3], ["extra.pdf", 4]]);
    expect(await parts()).toEqual(first);
  });

  it("keeps apart a reply from another address, or to no email Rahat sent, and fetches nothing of it", async () => {
    for (const [ev, target] of [[event({ from: "someone@else.test" }), TARGET], [event(), null], [event({ to: ["hello@reply.userahat.com"] }), TARGET]] as const) {
      const d = deps({ target });
      expect(await receiveReply(ev, "reply.userahat.com", d)).toEqual({ kept: "unknown" });
      expect(d.rpc).toHaveBeenCalledWith("case_mail_take", expect.objectContaining({ p_email: null }));
      expect(d.resend).not.toHaveBeenCalled();
    }
  });

  it("saves a stop, leaves a reply from someone taken off the case, and asks for another try when something fails", async () => {
    const stop = deps();
    stop.resend.mockImplementation(async (path: string) => ({ ok: true, status: 200, json: async () => (path.includes("attachments") ? { data: [] } : { text: "Stop" }) }));
    await receiveReply(event(), "reply.userahat.com", stop);
    expect(stop.rpc).toHaveBeenCalledWith("case_mail_answer", expect.objectContaining({ p_stop: true }));

    const removed = deps({ answer: { error: { message: "x", hint: "case_mail_person_removed" } } });
    expect(await receiveReply(event(), "reply.userahat.com", removed)).toEqual({ kept: "not_saved", why: "person_removed" });

    const down = deps();
    down.resend.mockResolvedValue({ ok: false, status: 503, json: async () => ({ data: [] }) });
    expect(await receiveReply(event(), "reply.userahat.com", down)).toEqual({ kept: "retry", where: "reading the email (503)" });
  });

  it("does not read again a reply already saved, and ignores other events", async () => {
    const d = deps({ taken: { id: "r-1", state: "matched", email_id: "e-1", source_id: "src-1" } });
    expect(await receiveReply(event(), "reply.userahat.com", d)).toEqual({ kept: "saved", files: 0, filesLeft: 0 });
    expect(d.rpc).not.toHaveBeenCalledWith("case_mail_answer", expect.anything());
    expect(await receiveReply({ type: "email.sent", data: {} }, "reply.userahat.com", deps())).toEqual({ kept: "ignored" });
  });
});
