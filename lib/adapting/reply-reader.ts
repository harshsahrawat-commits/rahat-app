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
 * Stop is read by code and only when it is unmistakable: the person's own
 * lines (not the quoted ones), less a greeting and a sign-off ("Thanks",
 * "Regards, Anita Kapoor"), are a short way of saying stop ("Stop", "Please
 * unsubscribe me", "बंद करें"), or an empty reply's subject is. A longer reply
 * that mentions stopping ("Stop the bus at the gate") is an answer like any
 * other, and the night reads it.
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
 * header names the sender's address (Gmail, in English or Hindi, and Apple
 * Mail always do) or a clock time (Thunderbird's "On 24/11/26 9:12 am, Rahat
 * wrote:"), or quoted lines follow it. A date or a Class number alone is not
 * enough, since a person's own sentence often holds one ("On 15 August 2025
 * the principal wrote:", "कक्षा 8 की कक्षाध्यापिका ने लिखा:").
 */
function looksLikeHeader(words: string, following: readonly string[]): boolean {
  if (/@/.test(words) || /\b\d{1,2}:\d{2}\b/.test(words)) return true;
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

/** The ways a short reply says stop, without punctuation, case or extra spaces; isStop also reads each with "please" or "kindly". */
const STOP_WORDS = new Set([
  "stop",
  "stop please",
  "please stop",
  "stop it",
  "stop emailing",
  "stop emailing me",
  "please stop emailing me",
  "stop sending these emails",
  "stop sending me these emails",
  "stop sending these",
  "stop these questions",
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

/** A line that is only a greeting, above the words: "Hi Rahat,", "Dear Sir", "नमस्ते". */
const GREETING = /^(hi|hello|hey|dear|respected|good (morning|afternoon|evening)|namaste|नमस्ते|नमस्कार)( (rahat|rahat team|team|all|sir|madam|maam|mam|sir madam|sir or madam))?$/;

/** A line that is only a sign-off, above the person's name: "Thanks", "Kind regards", "Thanking you", "धन्यवाद". */
const CLOSING =
  /^(thanks?( you)?( so much| a lot)?|thanking you|thanks( and)? regards|thank you and regards|many thanks|regards|kind regards|best regards|warm regards|with regards|with best regards|with warm regards|best|sincerely|yours sincerely|yours faithfully|yours truly|cheers|dhanyavaad|dhanyawad|धन्यवाद|सादर|शुक्रिया)( (sir|madam|maam|mam))?$/;

/** The most lines a typed signature has under its sign-off: name, post, school and phone. */
const SIGNED_LINES = 4;

/**
 * The person's own words, one entry a line as STOP_WORDS holds them: the
 * phone's last line left out, a greeting line taken off the top ("Hi Rahat,",
 * "Respected Sir"), and a sign-off taken off the bottom (its line and, under
 * it, up to four short lines of name, post, school and phone, as a typed
 * signature with no "-- " has them). Both the reading of stop and the test of
 * whether the person wrote above the quoted email use it, so that lines that
 * are only courtesy count as the person's words in neither.
 */
function ownWords(own: readonly string[]): string[] {
  let words = own
    .filter((l) => !SENT_FROM.some((re) => re.test(l.trim())))
    .map(stopForm)
    .filter((l) => l !== "");
  if (words.length > 0 && GREETING.test(words[0]!)) words = words.slice(1);
  for (let c = Math.max(0, words.length - 1 - SIGNED_LINES); c < words.length; c++) {
    if (CLOSING.test(words[c]!) && words.slice(c + 1).every((l) => l.split(" ").length <= 6)) {
      words = words.slice(0, c);
      break;
    }
  }
  return words;
}

/** The person's own words as one STOP_WORDS entry, with a sign-off said on the same line taken off too ("Please stop, thank you"). */
function stopWords(own: readonly string[]): string {
  return ownWords(own)
    .join(" ")
    .replace(/( (thanks?( you)?( so much| a lot)?|thanking you|regards|धन्यवाद|शुक्रिया)( (sir|madam|maam|mam))?)+$/, "")
    .trim();
}

/** Whether a line is quoted from the email replied to. */
const isQuoted = (line: string) => line.trimStart().startsWith(">");

/** Whether a line holds words of the person's own: not blank, not quoted, not the signature's mark. */
const isOwn = (line: string) => line.trim() !== "" && !isQuoted(line) && line !== SIGNATURE;

/** The person's lines above the email replied to, leaving out their signature ("-- " and under it). */
function ownLines(above: readonly string[]): string[] {
  const sigAt = above.indexOf(SIGNATURE);
  return (sigAt >= 0 ? above.slice(0, sigAt) : above).filter(isOwn);
}

/** Whether words in STOP_WORDS' form say stop, also with courtesy words before or after, any number ("Kindly please stop sending these emails", "Stop emailing me kindly"). */
function isStop(words: string): boolean {
  return STOP_WORDS.has(words) || STOP_WORDS.has(words.replace(/^((please|kindly|pls|plz|कृपया) )+/, "").replace(/( (please|kindly|pls|plz|कृपया))+$/, ""));
}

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
    // When the person wrote above the email too, a line of theirs counts as written between only when quoted lines
    // stand on both sides of it, so a footer or a disclaimer their mail adds under the quote does not keep Rahat's email.
    const after = lines.slice(i + 1);
    const ownAbove = ownWords(ownLines(lines.slice(0, i))).length > 0;
    const writtenBetween = after.some(
      (l, j) => isOwn(l) && after.slice(0, j).some(isQuoted) && (!ownAbove || after.slice(j + 1).some(isQuoted)),
    );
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

  // Stop: the person's own lines say it, less a greeting and a sign-off, or they wrote nothing and the subject says it.
  const own = kept.filter((l) => l.trim() !== "" && !isQuoted(l));
  const words = stopWords(own);
  const stop = isStop(words) || (own.length === 0 && isStop(stopForm(subject.replace(/^\s*((re|fw|fwd|aw)\s*:\s*)+/i, ""))));
  return { text, stop, cutShort };
}
