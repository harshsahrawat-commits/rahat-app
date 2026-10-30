// The place-in-class check for remarks (issue #96): a remark never tells a
// parent where their child stands among the other children, in step with
// CBSE's Holistic Progress Card, which describes progress rather than ranking
// it. Ordinary code, no model: a remark is the teacher's own words (the owner,
// 30 October 2026), and this only finds the words that rank a child so the
// teacher can reword them. It came from the retired remark drafter (PR #140),
// which ran it on its drafts.

// A class or Section, but not "class average", "class test" or "class teacher",
// which a remark may name freely.
const CLASS_NOUN = String.raw`(?:class|section)\b(?!\s+(?:average|avg|tests?|teachers?|work))`;
const WHOSE = String.raw`(?:the|his|her|their)\s+(?:whole\s+|entire\s+)?`;
// A place written out: "third", "twenty-first", "30th", "last", "top". Real
// ordinal words only, so "was both" or "is worth" never look like a place.
const PLACE = String.raw`(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth|eighteenth|nineteenth|twentieth|thirtieth|fortieth|fiftieth|(?:twenty|thirty|forty|fifty)[\s-]?(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)|\d+(?:st|nd|rd|th)|last|top|bottom)`;

/**
 * Phrases that tell a parent where their child stands among the other
 * children. Checked on whole words, case-insensitively. Written for the ways a
 * remark says it in English: the word itself ("ranked"), a place in the class
 * ("first in the class", "top of her Section"), a place among a group ("in
 * the top five", "came third"), a head count ("out of 36 students"), or a
 * comparison with most of the class ("ahead of most classmates"). The class
 * average stays allowed: it is the one comparison parents see.
 *
 * A false alarm costs the teacher a rewording, and the message names the
 * words it found. Letting a rank through is not safe.
 */
const RANK_PHRASES: RegExp[] = [
  /\b(?:rank|ranks|ranked|ranking|rankings|position)\b/i,
  new RegExp(
    String.raw`\b(?:top|bottom|head|first|second|third|last|highest|lowest|best|weakest|strongest|one)\b[^.;!?]{0,30}?\b(?:in|of|among)\s+${WHOSE}${CLASS_NOUN}`,
    "i",
  ),
  /\btop(?:ped|s)\b/i,
  /\b(?:in|among|near|at|within)\s+the\s+(?:top|bottom)\b/i,
  // "came third", "stood first", "was second": but not "was second term".
  new RegExp(
    String.raw`\b(?:came|stood|placed|finished|was|is)\s+${PLACE}\b(?!\s+(?:term|test|unit|assessment|exam|half|periodic|pt\d*)\b)`,
    "i",
  ),
  /\b(?:out\s+of|of\s+the)\s+(?:\d+|[a-z-]+)\s+(?:students|children|pupils|classmates|kids)\b/i,
  /\b(?:ahead\s+of|behind|better\s+than|worse\s+than|above|below)\s+(?:most|many|all|several|the\s+rest|half|nearly\s+all|almost\s+all)\b[^.;!?]{0,25}?\b(?:classmates|students|children|pupils|class)\b/i,
];

/** The first phrase in a remark that places the child in the class, or null. */
export function findRankPhrase(remark: string): string | null {
  for (const pattern of RANK_PHRASES) {
    const match = remark.match(pattern);
    if (match) return match[0];
  }
  return null;
}
