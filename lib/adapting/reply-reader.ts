/**
 * A reply to Rahat's questions as the case keeps it (docs/adapting-plan.md,
 * section 5.4): the person's own words, with the email they replied to, the
 * signature and the phone's "Sent from" line taken off, and whether they said
 * stop. This is the reading of the plan's A10 with no webhook and no
 * database, built ahead of the database slot like N1 to N8: A10 receives the
 * reply, matches it to its case and person by the address it came to, keeps
 * these words as the source's body, and on stop marks the person stopped
 * before anything else is sent.
 *
 * Stop is read by code and only when it is unmistakable: the whole reply, or
 * its subject, is a short way of saying stop ("Stop", "Please unsubscribe me",
 * "बंद करें"). A longer reply that mentions stopping ("Stop the bus at the
 * gate") is an answer like any other, and the night reads it; one that only
 * hints at wanting no more email reaches the owner in the morning's brief.
 *
 * Pure: no Supabase, no React.
 */

/** The longest body a case source keeps (A1's case_sources.body). */
export const MAX_REPLY_CHARS = 100_000;

export type ReadReply = {
  /** The person's own words, "" when the reply held only attachments or quoted text. */
  text: string;
  /** True when the reply says stop, unmistakably. */
  stop: boolean;
  /** True when the words were longer than a case keeps and were cut. */
  cutShort: boolean;
};

/** A line that opens the email being replied to, in the mail apps staff use. */
const REPLY_HEADERS = [
  // Gmail and Apple Mail: "On Mon, 24 Nov 2026 at 09:12, Rahat <questions@…> wrote:", sometimes over two lines.
  /^on\b.{0,300}\bwrote:\s*$/i,
  // Gmail in Hindi: "सोम, 24 नव॰ 2026 को 9:12 am बजे Rahat <…> ने लिखा:".
  /ने लिखा:\s*$/,
  // Outlook and Yahoo.
  /^-{2,}\s*original message\s*-{2,}$/i,
  /^-{2,}\s*forwarded message\s*-{2,}$/i,
  /^_{10,}$/,
];

/**
 * Whether the words around a "wrote:" line are a mail app's header and not
 * the person's own sentence ("On the leave form, the principal wrote:"): a
 * header names the sender's address or the date and time, or quoted lines
 * follow it.
 */
function looksLikeHeader(words: string, following: readonly string[]): boolean {
  if (/@|\d/.test(words)) return true;
  const next = following.find((l) => l.trim() !== "");
  return next !== undefined && next.trimStart().startsWith(">");
}

/** The signature's opening line, "-- " with its space, as a mail app writes it; a "--" a person types is a divider. */
const SIGNATURE = "\u0000signature";

/** A line Outlook starts the email being replied to with, when the next lines say who sent it and when. */
const FROM_LINE = /^\*?from:\*?\s/i;
const SENT_LINE = /^\*?(sent|date):\*?\s/i;

/** A phone's or a mail app's own last line, which is not the person's words. */
const SENT_FROM = [
  /^sent from my (iphone|ipad|android|samsung|galaxy|mobile|phone|smartphone|oneplus|redmi|mi|vivo|oppo|realme|huawei|honor|motorola|nokia|blackberry)\b.*$/i,
  /^sent from (yahoo mail|outlook|mail|gmail) for (ios|android|iphone|ipad|windows)\b.*$/i,
  /^get outlook for (ios|android)\b.*$/i,
];

/** The ways a short reply says stop, without punctuation, case or extra spaces. */
const STOP_WORDS = new Set([
  "stop",
  "stop please",
  "please stop",
  "stop it",
  "stop emailing me",
  "please stop emailing me",
  "stop sending me emails",
  "stop sending emails",
  "stop these emails",
  "please stop these emails",
  "no more emails",
  "no more questions",
  "no more emails please",
  "unsubscribe",
  "unsubscribe me",
  "please unsubscribe me",
  "please unsubscribe",
  "remove me",
  "please remove me",
  "do not email me",
  "dont email me",
  "please do not email me",
  "please dont email me",
  "बंद करें",
  "बंद करो",
  "कृपया बंद करें",
  "मत भेजें",
  "ईमेल मत भेजें",
  "कृपया ईमेल मत भेजें",
]);

/** Text as STOP_WORDS holds it: small letters, no punctuation, one space between words. */
function stopForm(text: string): string {
  return text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** The person's words and whether they said stop, from a reply's plain text and its subject. Never throws. */
export function readReply(body: string, subject = ""): ReadReply {
  const lines = body
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => (l === "-- " ? SIGNATURE : l.replace(/\s+$/, "")));

  // Where the email being replied to begins: a header line, or Outlook's From line with Sent or Date just below it.
  let end = lines.length;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.trim();
    const twoLines = `${line} ${lines[i + 1]?.trim() ?? ""}`;
    const previous = lines[i - 1]?.trim() ?? "";
    // Gmail may wrap its header: "On … Rahat" above "<questions@…> wrote:", or "… Rahat <questions@…>" above "ने लिखा:".
    const wrapped =
      (/^on\b/i.test(line) && /\bwrote:\s*$/i.test(twoLines) && !/\bwrote:\s*$/i.test(line) && looksLikeHeader(twoLines, lines.slice(i + 2))) ||
      (/^ने लिखा:\s*$/.test(line) && previous !== "" && looksLikeHeader(previous, lines.slice(i + 1)));
    const header =
      wrapped ||
      (REPLY_HEADERS.some((re) => re.test(line)) && (!/wrote:\s*$|ने लिखा:\s*$/i.test(line) || looksLikeHeader(line, lines.slice(i + 1)))) ||
      (FROM_LINE.test(line) && lines.slice(i + 1, i + 4).some((l) => SENT_LINE.test(l.trim())));
    if (!header) continue;
    // A Hindi header wrapped over two lines starts on the line above "ने लिखा:".
    if (/^ने लिखा:\s*$/.test(line) && wrapped) i -= 1;
    // A reply written between the quoted lines answers them one by one: keep it, with the quoted questions beside it.
    const after = lines.slice(i + 1);
    const writtenBetween = after.some((l, j) => l.trim() !== "" && !l.trimStart().startsWith(">") && after.slice(0, j).some((q) => q.trimStart().startsWith(">")));
    const first = lines[i]!.trim();
    if (writtenBetween && /^on\b|ने लिखा:/i.test(`${first} ${lines[i + 1]?.trim() ?? ""}`)) {
      lines.splice(i, /\bwrote:\s*$/i.test(first) || /ने लिखा:\s*$/.test(first) ? 1 : 2);
      break;
    }
    end = i;
    break;
  }
  let kept = lines.slice(0, end);

  // The signature, from its last "-- " line; a "--" with no space after it is the person's own divider and stays.
  const sigAt = kept.lastIndexOf(SIGNATURE);
  if (sigAt > 0) kept = kept.slice(0, sigAt);
  kept = kept.map((l) => (l === SIGNATURE ? "--" : l));
  // At the end: a quoted block (the email replied to, quoted with no header line) and a phone's own last line.
  const last = () => kept[kept.length - 1]!.trim();
  while (kept.length > 0 && (last() === "" || last().startsWith(">") || SENT_FROM.some((re) => re.test(last())))) kept.pop();

  let text = kept
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const cutShort = text.length > MAX_REPLY_CHARS;
  if (cutShort) text = text.slice(0, MAX_REPLY_CHARS);

  // Stop: the whole reply says it, or the reply is empty and its subject says it.
  const words = stopForm(text);
  const stop = STOP_WORDS.has(words) || (words === "" && STOP_WORDS.has(stopForm(subject.replace(/^\s*((re|fw|fwd|aw)\s*:\s*)+/i, ""))));
  return { text, stop, cutShort };
}
