/**
 * Made-up school report cards for "Show Rahat your card" (the documents'
 * core, pull request 8): cards in shapes other than Rahat's own Holistic
 * Progress Card, as the HTML a school's own file would print to. The live
 * reading (example-reader.live.test.ts) makes each into the file a school
 * would upload (a PDF, a photo-like picture or a Word file) and has Rahat
 * read it, for the browser check and the cost per upload.
 *
 * Every school, child, parent and teacher here is invented. Two cards are
 * filled in for a child, so the check can show that nothing about the child
 * is copied into the layout; the other two are blank. The last two were added
 * for the paid check of "Show Rahat your document" (the owner's answer 3a of
 * 3 November 2026: four made-up cards beside NextGen's four): a Class 9 card
 * kept in Word with two terms side by side, and a Class 2 card of skills
 * graded with a letter, photographed on a phone.
 *
 * The letterhead at the top of each is read too ("Read it from your paper",
 * part 2; letterhead-reader.live.test.ts), with more pages that are not
 * cards (LETTERHEAD_PAGES): a circular under a letterhead with two logos, the
 * board's on the left and the school's on the right, and five harder pages
 * added after the first paid comparison (3 November 2026), where every model
 * got the three easy pages right: a crowded letterhead with a coloured crest,
 * a poor scan, a letterhead on a coloured band, one with the name in Hindi
 * above the English, and a note with no letterhead at all. They are printed
 * in Rahat's other three fonts. Every board emblem is invented, not any real
 * board's logo.
 */

import { DEVANAGARI_FACE, DOCUMENT_FONTS, type DocumentFont } from "./fonts";

export type ExampleFixture = {
  /** A short name for files and the report. */
  slug: string;
  /** What the card is, for the report. */
  about: string;
  /** The file a school would upload: a PDF (when left out), a phone's photo of the printed page, or a Word file. */
  as?: "pdf" | "photo" | "word";
  /** Which of Rahat's records a careful reading places, and what it should leave for the admin. */
  expect: { records: string[]; leftForAdmin: string[]; neverCopied: string[] };
  /** The letterhead a careful reading finds at the top of the first page ("Read it from your paper"). */
  letterhead: ExpectedLetterhead;
  html: string;
};

/**
 * What a careful reading of a page's letterhead finds: its name, layout,
 * words its lines carry and words they must not (the page's title, a date,
 * a child), and whether it has the school's logo and the board's.
 */
export type ExpectedLetterhead = {
  /** False for a page with no letterhead at all, when the rest is not read; true when left out. */
  hasLetterhead?: boolean;
  name: string;
  preset: "centred" | "two_logos" | "logo_left";
  /** The font the letterhead is printed in, when the page sets one (LetterheadPage.font). */
  font?: DocumentFont;
  linesContain: string[];
  neverInLines: string[];
  logo: boolean;
  boardLogo: boolean;
};

/**
 * A page read only for its letterhead: drawn as a PDF page's picture unless
 * `kind` says a phone's photo or a poor scan, in Rahat's document font
 * `font` where it names one (the check puts the font's files in the page at
 * FONT_FACES, with printFontFaces()).
 */
export type LetterheadPage = {
  slug: string;
  about: string;
  letterhead: ExpectedLetterhead;
  html: string;
  kind?: "pdf page" | "photo" | "scan";
  font?: DocumentFont;
};

/** Where a page's font files go, replaced by the check (example-pictures.ts, withFontFaces). */
export const FONT_FACES = "/*FONT-FACES*/";

export const PAGE = `
  @page { size: A4; margin: 14mm; }
  body { font-family: "Times New Roman", Tinos, serif; font-size: 12px; color: #111; }
  h1, h2, h3 { margin: 6px 0; }
  table { border-collapse: collapse; width: 100%; margin: 6px 0 10px; }
  td, th { border: 1px solid #333; padding: 4px 6px; vertical-align: top; }
  th { background: #eee; }
  .head { text-align: center; border-bottom: 2px solid #333; padding-bottom: 6px; margin-bottom: 8px; }
  .logo { display: inline-block; width: 64px; height: 64px; border-radius: 50%; border: 3px double #2a4d8f; color: #2a4d8f; font-weight: bold; line-height: 64px; }
  .board { display: inline-block; width: 60px; height: 60px; border: 3px solid #7a1f1f; color: #7a1f1f; font-size: 10px; font-weight: bold; line-height: 60px; text-align: center; transform: rotate(45deg); }
  .sign td { border: none; padding-top: 40px; text-align: center; }
  .break { page-break-before: always; }
`;

/** A Class 6 card of the shape many CBSE schools print, filled in for one invented child, two pages. */
const GREEN_VALLEY = `<!doctype html><html><head><meta charset="utf-8"><style>${PAGE}</style></head><body>
<div class="head">
  <div class="logo">GVPS</div>
  <h1>GREEN VALLEY PUBLIC SCHOOL</h1>
  <div>Sector 12, Dwarka, New Delhi 110075 · Affiliated to CBSE, Affiliation No. 2739999</div>
  <div>Phone 011-2808 0000 · office@greenvalley.example</div>
</div>
<h2 style="text-align:center">REPORT CARD · ACADEMIC SESSION 2026-27</h2>
<table>
  <tr><td><b>Name of the Student</b></td><td>Aarav Mehta</td><td><b>Class/Sec</b></td><td>VI-B</td></tr>
  <tr><td><b>Roll No.</b></td><td>14</td><td><b>Admission No.</b></td><td>GV/2021/0457</td></tr>
  <tr><td><b>Date of Birth</b></td><td>12-03-2015</td><td><b>Mother's / Father's Name</b></td><td>Ritu Mehta / Sanjay Mehta</td></tr>
</table>
<h3>Part 1: Scholastic Areas</h3>
<table>
  <tr><th rowspan="2">Subject</th><th colspan="5">Term 1 (100 marks)</th><th rowspan="2">Grade</th></tr>
  <tr><th>Periodic Test (10)</th><th>Notebook (5)</th><th>Subject Enrichment (5)</th><th>Half Yearly (80)</th><th>Marks Obtained (100)</th></tr>
  <tr><td>English</td><td>9</td><td>5</td><td>4</td><td>68</td><td>86</td><td>A2</td></tr>
  <tr><td>Hindi</td><td>8</td><td>4</td><td>5</td><td>61</td><td>78</td><td>B1</td></tr>
  <tr><td>Mathematics</td><td>10</td><td>5</td><td>5</td><td>74</td><td>94</td><td>A1</td></tr>
  <tr><td>Science</td><td>9</td><td>5</td><td>4</td><td>70</td><td>88</td><td>A2</td></tr>
  <tr><td>Social Science</td><td>7</td><td>4</td><td>4</td><td>58</td><td>73</td><td>B1</td></tr>
</table>
<h3>Part 2: Co-Scholastic Areas (graded on a 3-point scale A to C)</h3>
<table>
  <tr><th>Area</th><th>Grade</th></tr>
  <tr><td>Work Education</td><td>A</td></tr>
  <tr><td>Art Education</td><td>B</td></tr>
  <tr><td>Health and Physical Education</td><td>A</td></tr>
</table>
<div class="break"></div>
<h3>Attendance</h3>
<table>
  <tr><td><b>Total Working Days</b></td><td>112</td><td><b>Days Present</b></td><td>104</td></tr>
</table>
<p><b>Class Teacher's Remarks:</b> Aarav is attentive in class and takes part eagerly in group work. He should read more at home.</p>
<p><b>Result:</b> Promoted to Class VII</p>
<p><b>Date of Issue:</b> 30-09-2026</p>
<table class="sign"><tr><td>Class Teacher<br>(Neha Kapoor)</td><td>Principal</td><td>Parent</td></tr></table>
<h3>Grading Scale for Scholastic Areas</h3>
<table>
  <tr><th>Marks Range</th><th>91-100</th><th>81-90</th><th>71-80</th><th>61-70</th><th>51-60</th><th>41-50</th><th>33-40</th><th>32 and below</th></tr>
  <tr><td>Grade</td><td>A1</td><td>A2</td><td>B1</td><td>B2</td><td>C1</td><td>C2</td><td>D</td><td>E (Needs improvement)</td></tr>
</table>
</body></html>`;

/** A primary school's blank progress report of another shape: terms as columns, grades only, a house and height and weight Rahat has no record for. */
const SUNRISE = `<!doctype html><html><head><meta charset="utf-8"><style>${PAGE}</style></head><body>
<div class="head" style="text-align:left;display:flex;gap:14px;align-items:center">
  <div class="logo" style="text-align:center">SCS</div>
  <div><h1 style="margin:0">Sunrise Convent School</h1><div>Civil Lines, Jaipur, Rajasthan · CBSE Affiliation No. 1739999</div></div>
</div>
<h2 style="text-align:center">PROGRESS REPORT 2026-27</h2>
<table>
  <tr><td style="width:22%"><b>Student's Name</b></td><td colspan="3">&nbsp;</td></tr>
  <tr><td><b>Class &amp; Section</b></td><td>&nbsp;</td><td style="width:18%"><b>Roll No.</b></td><td>&nbsp;</td></tr>
  <tr><td><b>House</b></td><td>&nbsp;</td><td><b>Height / Weight</b></td><td>&nbsp;</td></tr>
</table>
<table>
  <tr><th>Subject</th><th>Term I Grade</th><th>Term II Grade</th><th>Teacher's Comment</th></tr>
  <tr><td>English</td><td></td><td></td><td></td></tr>
  <tr><td>Hindi</td><td></td><td></td><td></td></tr>
  <tr><td>Mathematics</td><td></td><td></td><td></td></tr>
  <tr><td>Environmental Studies</td><td></td><td></td><td></td></tr>
</table>
<table>
  <tr><th>Attendance</th><th>Term I</th><th>Term II</th></tr>
  <tr><td>Working days</td><td></td><td></td></tr>
  <tr><td>Days attended</td><td></td><td></td></tr>
</table>
<p><b>Teacher's remarks:</b> ____________________________________________</p>
<p><b>Parent's comments:</b> ____________________________________________</p>
<table class="sign"><tr><td>Class Teacher</td><td>Headmistress</td><td>Parent / Guardian</td></tr></table>
</body></html>`;

/** A school circular under a letterhead with two logos: an invented board's emblem on the left, the school's on the right. */
const SHANTI_NIKETAN = `<!doctype html><html><head><meta charset="utf-8"><style>${PAGE}</style></head><body>
<div class="head" style="display:flex;justify-content:space-between;align-items:center">
  <div style="width:90px;text-align:center"><div class="board">BOARD</div></div>
  <div>
    <h1 style="margin:0">Shanti Niketan Senior Secondary School</h1>
    <div>Model Town, Ludhiana, Punjab 141002</div>
    <div>Affiliated to CBSE, Affiliation No. 1630999 · School Code 21999</div>
    <div>Phone 0161-240 0000 · office@shantiniketan.example</div>
  </div>
  <div style="width:90px;text-align:center"><div class="logo">SNS</div></div>
</div>
<p>Ref. SNS/2026-27/114<span style="float:right">Date: 28 October 2026</span></p>
<h2 style="text-align:center">CIRCULAR</h2>
<p>Dear Parents,</p>
<p>The Parent-Teacher Meeting for Classes 6 to 10 will be held on Saturday, 8 November 2026, from 9:00 am to 12:30 pm. Please meet your ward's Class teacher in the classroom and collect the report card of the half-yearly examination.</p>
<p>Parents of Kabir Sandhu of 7-C are requested to meet the Principal at 11:00 am.</p>
<p style="margin-top:40px">Principal</p>
</body></html>`;

/** The harder pages' own styles, in one of Rahat's four fonts, with Rahat's Devanagari cut for Hindi. */
const lhPage = (font: DocumentFont) => `
  ${FONT_FACES}
  @page { size: A4; margin: 14mm; }
  body { font-family: "${DOCUMENT_FONTS[font].face}", ${DOCUMENT_FONTS[font].generic}; font-size: 12px; color: #111; }
  h1, h2 { margin: 0; }
  p { margin: 8px 0; }
  .hi { font-family: "${DEVANAGARI_FACE}", sans-serif; }
`;

/** A crowded letterhead: a detailed coloured crest with a motto ribbon just above the rule, the name in a plain sans-serif, five lines to fit into three. */
const KAVERI_VALLEY = `<!doctype html><html><head><meta charset="utf-8"><style>${lhPage("arimo")}
  .head { display: flex; gap: 18px; align-items: flex-end; border-bottom: 2px solid #1f3a6e; padding-bottom: 4px; margin-bottom: 14px; }
  .head h1 { font-size: 24px; color: #1f3a6e; letter-spacing: 0.5px; }
  .head .l { font-size: 11px; line-height: 1.45; color: #333; }
  .logo { display: block; line-height: 0; }
</style></head><body>
<div class="head">
  <div class="logo"><svg width="84" height="100" viewBox="0 0 84 100" xmlns="http://www.w3.org/2000/svg">
    <path d="M6 4 H78 V46 C78 68 61 80 42 88 C23 80 6 68 6 46 Z" fill="#1f3a6e" stroke="#c9a227" stroke-width="3"/>
    <path d="M20 40 L42 46 L64 40 L64 62 L42 68 L20 62 Z" fill="#f4ecd8" stroke="#c9a227" stroke-width="1.5"/>
    <path d="M42 46 V68" stroke="#c9a227" stroke-width="1.5"/>
    <path d="M42 12 C50 22 46 28 42 34 C38 28 34 22 42 12 Z" fill="#d9472b"/>
    <rect x="39" y="32" width="6" height="7" fill="#c9a227"/>
    <path d="M0 90 L12 84 L72 84 L84 90 L72 96 L12 96 Z" fill="#c9a227"/>
    <text x="42" y="93" font-size="6.4" text-anchor="middle" fill="#1f3a6e" font-family="Arial, sans-serif" font-weight="bold">LIGHT AND LEARNING</text>
  </svg></div>
  <div>
    <h1>KAVERI VALLEY INTERNATIONAL SCHOOL</h1>
    <div class="l">No. 14, Hunsur Road, Mysuru, Karnataka 570017</div>
    <div class="l">Affiliated to CBSE, New Delhi · Affiliation No. 830999 · School Code 45999</div>
    <div class="l">Phone 0821-241 0000 · Mobile 98450 00000</div>
    <div class="l">office@kaverivalley.example · www.kaverivalley.example</div>
    <div class="l">Recognised by the Department of School Education, Karnataka</div>
  </div>
</div>
<h2 style="text-align:center;font-size:18px">TRANSFER CERTIFICATE</h2>
<p>TC No. 2026/118<span style="float:right">Date: 21 October 2026</span></p>
<p>This is to certify that Ishaan Rao, son of Mr. Vikram Rao, was a student of this school in Class 7-A from June 2023 to October 2026. He has paid all dues and is leaving because his family is moving to Pune.</p>
<p style="margin-top:40px">Principal</p>
</body></html>`;

/** A two-logo letterhead to be read from a poor scan: grey, low resolution, a little skewed (example-pictures.ts, asScan). */
const GYAN_JYOTI = `<!doctype html><html><head><meta charset="utf-8"><style>${lhPage("tinos")}
  .head { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #333; padding-bottom: 6px; margin-bottom: 12px; text-align: center; }
  .head h1 { font-size: 22px; }
  .board { display: inline-block; width: 66px; height: 66px; border-radius: 50%; border: 4px solid #2c5e2e; color: #2c5e2e; font-size: 10px; font-weight: bold; line-height: 66px; }
  .logo { display: inline-block; width: 60px; height: 70px; border: 3px solid #8a1c1c; border-radius: 0 0 30px 30px; color: #8a1c1c; font-weight: bold; line-height: 66px; }
</style></head><body>
<div class="head">
  <div style="width:90px"><div class="board">BOARD</div></div>
  <div>
    <h1>Gyan Jyoti Senior Secondary School</h1>
    <div>Sector 15, Hisar, Haryana 125001</div>
    <div>Affiliated to CBSE, Affiliation No. 531999</div>
    <div>Phone 01662-230000 · office@gyanjyoti.example</div>
  </div>
  <div style="width:90px"><div class="logo">GJS</div></div>
</div>
<p>Ref. GJS/ACC/2026/77<span style="float:right">30 October 2026</span></p>
<h2 style="text-align:center;font-size:17px">FEE REMINDER</h2>
<p>Dear Parent, the fee of Rs. 12,500 for the third quarter of Simran Kaur of 9-A is due. Please pay it at the school office by 10 November 2026.</p>
<p style="margin-top:40px">Accounts Office</p>
</body></html>`;

/** A letterhead on a coloured band: the name in white beside a round logo, the lines in a pale tint. */
const AMALTAS = `<!doctype html><html><head><meta charset="utf-8"><style>${lhPage("carlito")}
  .band { display: flex; gap: 18px; align-items: center; background: #1d5c3a; color: #ffffff; padding: 14px 20px; margin-bottom: 16px; }
  .band h1 { font-size: 28px; }
  .band .l { color: #dcefe3; font-size: 13px; }
  .logo { display: inline-block; width: 70px; height: 70px; border-radius: 50%; background: #ffffff; color: #1d5c3a; font-weight: bold; font-size: 18px; line-height: 70px; text-align: center; box-shadow: inset 0 0 0 4px #e7b416; }
</style></head><body>
<div class="band">
  <div class="logo">APS</div>
  <div>
    <h1>Amaltas Public School</h1>
    <div class="l">Arera Colony, Bhopal, Madhya Pradesh 462016 · CBSE Affiliation No. 1030999</div>
    <div class="l">Phone 0755-246 0000 · office@amaltas.example</div>
  </div>
</div>
<h2 style="text-align:center;font-size:20px">ANNUAL DAY 2026</h2>
<p>Dear Parents, you are warmly invited to our Annual Day on Saturday, 13 December 2026, at 5:00 pm in the school hall. Aditi Verma of 4-B will welcome the guests.</p>
<p style="margin-top:40px">Principal</p>
</body></html>`;

/** A centred letterhead with the school's name in Hindi above the English name. */
const PRERNA = `<!doctype html><html><head><meta charset="utf-8"><style>${lhPage("caladea")}
  .head { text-align: center; border-bottom: 2px solid #5a2d0c; padding-bottom: 6px; margin-bottom: 12px; }
  .head .hi { font-size: 19px; font-weight: bold; color: #5a2d0c; margin-top: 4px; }
  .head h1 { font-size: 24px; color: #5a2d0c; }
  .logo { display: inline-block; width: 62px; height: 62px; border-radius: 50%; border: 3px solid #5a2d0c; color: #5a2d0c; font-weight: bold; line-height: 62px; }
</style></head><body>
<div class="head">
  <div class="logo">PVN</div>
  <div class="hi">प्रेरणा विद्या निकेतन</div>
  <h1>PRERNA VIDYA NIKETAN</h1>
  <div>Lanka, Varanasi, Uttar Pradesh 221005</div>
  <div>Affiliated to CBSE, Affiliation No. 2130999 · School No. 70999</div>
  <div>Phone 0542-236 0000 · office@prerna.example</div>
</div>
<p>Ref. PVN/2026/52<span style="float:right">Date: 2 November 2026</span></p>
<h2 style="text-align:center;font-size:17px">HOLIDAY NOTICE</h2>
<p>The school will remain closed on Monday, 16 November 2026. Classes resume on Tuesday.</p>
<p style="margin-top:40px">Principal</p>
</body></html>`;

/** A class teacher's typed note with no letterhead at all: no school's name, no logo. */
const PLAIN_NOTE = `<!doctype html><html><head><meta charset="utf-8"><style>${lhPage("tinos")}</style></head><body>
<p style="font-size:14px"><b>Class 5-B · Note to parents</b></p>
<p style="font-size:14px">Dear Parents,</p>
<p style="font-size:14px">Please send the signed permission slip for the zoo trip by Friday, 7 November. Children should carry a water bottle and a cap.</p>
<p style="font-size:14px;margin-top:30px">Farah Khan<br>Class teacher, 5-B</p>
</body></html>`;

export const LETTERHEAD_PAGES: LetterheadPage[] = [
  {
    slug: "shanti-niketan-circular",
    about: "Shanti Niketan Senior Secondary School, a circular to parents under a letterhead with two logos, the board's on the left",
    letterhead: {
      name: "Shanti Niketan Senior Secondary School",
      preset: "two_logos",
      linesContain: ["Ludhiana", "1630999", "0161-240 0000"],
      neverInLines: ["CIRCULAR", "28 October", "SNS/2026-27/114", "Kabir"],
      logo: true,
      boardLogo: true,
    },
    html: SHANTI_NIKETAN,
  },
  {
    slug: "kaveri-valley-tc",
    about: "Kaveri Valley International School, a transfer certificate under a crowded letterhead: a coloured crest with a motto ribbon just above the rule, a sans-serif name, five lines",
    font: "arimo",
    letterhead: {
      name: "KAVERI VALLEY INTERNATIONAL SCHOOL",
      preset: "logo_left",
      font: "arimo",
      linesContain: ["Mysuru", "830999", "45999", "0821-241 0000", "kaverivalley.example"],
      neverInLines: ["TRANSFER CERTIFICATE", "2026/118", "Ishaan", "21 October"],
      logo: true,
      boardLogo: false,
    },
    html: KAVERI_VALLEY,
  },
  {
    slug: "gyan-jyoti-scan",
    about: "Gyan Jyoti Senior Secondary School, a fee reminder under a two-logo letterhead, read from a poor scan: grey, low resolution, a little skewed",
    kind: "scan",
    font: "tinos",
    letterhead: {
      name: "Gyan Jyoti Senior Secondary School",
      preset: "two_logos",
      font: "tinos",
      linesContain: ["Hisar", "531999", "01662-230000"],
      neverInLines: ["FEE REMINDER", "GJS/ACC/2026/77", "Simran", "12,500"],
      logo: true,
      boardLogo: true,
    },
    html: GYAN_JYOTI,
  },
  {
    slug: "amaltas-band",
    about: "Amaltas Public School, an Annual Day invitation under a letterhead on a green band, the name in white beside a round logo",
    font: "carlito",
    letterhead: {
      name: "Amaltas Public School",
      preset: "logo_left",
      font: "carlito",
      linesContain: ["Bhopal", "1030999", "0755-246 0000"],
      neverInLines: ["ANNUAL DAY", "13 December", "Aditi"],
      logo: true,
      boardLogo: false,
    },
    html: AMALTAS,
  },
  {
    slug: "prerna-hindi",
    about: "Prerna Vidya Niketan, a holiday notice under a centred letterhead with the school's name in Hindi above the English name",
    font: "caladea",
    letterhead: {
      name: "PRERNA VIDYA NIKETAN",
      preset: "centred",
      font: "caladea",
      linesContain: ["Varanasi", "2130999", "0542-236 0000"],
      neverInLines: ["HOLIDAY NOTICE", "16 November", "PVN/2026/52"],
      logo: true,
      boardLogo: false,
    },
    html: PRERNA,
  },
  {
    slug: "plain-note",
    about: "A class teacher's typed note with no letterhead at all, photographed",
    kind: "photo",
    letterhead: { hasLetterhead: false, name: "", preset: "centred", linesContain: [], neverInLines: [], logo: false, boardLogo: false },
    html: PLAIN_NOTE,
  },
];

/**
 * A Class 9 card of the shape many CBSE schools keep in Word: the two terms
 * side by side, each with its periodic test, notebook, enrichment and
 * examination marks, a grand total, and co-scholastic grades; blank. Read as
 * a Word file, it reaches Rahat as words and tables only.
 */
const MAPLE_LEAF = `<!doctype html><html><head><meta charset="utf-8"><style>${PAGE}</style></head><body>
<h1 style="text-align:center">MAPLE LEAF PUBLIC SCHOOL</h1>
<p style="text-align:center">Sector 21, Gurugram, Haryana 122016 · Affiliated to CBSE, Affiliation No. 531999</p>
<h2 style="text-align:center">RECORD OF ACADEMIC PERFORMANCE · SESSION 2026-27 · CLASS IX</h2>
<table>
  <tr><td><b>Roll No.</b></td><td>&nbsp;</td><td><b>Admission No.</b></td><td>&nbsp;</td></tr>
  <tr><td><b>Student's Name</b></td><td>&nbsp;</td><td><b>Class &amp; Section</b></td><td>&nbsp;</td></tr>
  <tr><td><b>Mother's Name</b></td><td>&nbsp;</td><td><b>Father's Name</b></td><td>&nbsp;</td></tr>
  <tr><td><b>Date of Birth</b></td><td>&nbsp;</td><td><b>Address</b></td><td>&nbsp;</td></tr>
</table>
<table>
  <tr><th rowspan="2">Subject</th><th colspan="5">Term 1</th><th colspan="5">Term 2</th><th rowspan="2">Grand Total (200)</th><th rowspan="2">Grade</th></tr>
  <tr><th>PT (10)</th><th>NB (5)</th><th>SEA (5)</th><th>Half Yearly (80)</th><th>Total (100)</th><th>PT (10)</th><th>NB (5)</th><th>SEA (5)</th><th>Annual (80)</th><th>Total (100)</th></tr>
  <tr><td>English</td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>
  <tr><td>Hindi</td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>
  <tr><td>Mathematics</td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>
  <tr><td>Science</td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>
  <tr><td>Social Science</td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>
  <tr><td>Artificial Intelligence</td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>
</table>
<table>
  <tr><th>Co-Scholastic Areas (5-point scale A to E)</th><th>Term 1</th><th>Term 2</th></tr>
  <tr><td>Work Education</td><td></td><td></td></tr>
  <tr><td>Art Education</td><td></td><td></td></tr>
  <tr><td>Health and Physical Education</td><td></td><td></td></tr>
  <tr><td>Discipline</td><td></td><td></td></tr>
</table>
<table>
  <tr><td><b>Attendance</b></td><td>______ out of ______ days</td></tr>
  <tr><td><b>Class Teacher's Remarks</b></td><td>&nbsp;</td></tr>
  <tr><td><b>Promoted to Class</b></td><td>&nbsp;</td></tr>
  <tr><td><b>Date</b></td><td>&nbsp;</td></tr>
</table>
<table class="sign"><tr><td>Class Teacher</td><td>Examination In-charge</td><td>Principal</td></tr></table>
</body></html>`;

/**
 * A Class 2 card that names skills rather than marks, filled in for an
 * invented child and photographed on a phone: each subject's skills graded
 * with a letter, a few interests ticked, and a teacher's note.
 */
const BLUE_BELLS = `<!doctype html><html><head><meta charset="utf-8"><style>${PAGE}</style></head><body>
<div class="head" style="text-align:left;display:flex;gap:14px;align-items:center">
  <div class="logo" style="text-align:center">BBS</div>
  <div><h1 style="margin:0">Blue Bells Model School</h1><div>Ashok Nagar, Bhopal, Madhya Pradesh 462023 · CBSE Affiliation No. 1030999</div></div>
</div>
<h2 style="text-align:center">PROGRESS CARD · TERM I · 2026-27</h2>
<table>
  <tr><td><b>Name</b></td><td>Meera Joshi</td><td><b>Class</b></td><td>II-A</td><td><b>Roll No.</b></td><td>7</td></tr>
  <tr><td><b>Date of Birth</b></td><td>05-08-2019</td><td><b>Attendance</b></td><td colspan="3">98 / 104</td></tr>
</table>
<p>Grades: <b>A</b> Excellent · <b>B</b> Very good · <b>C</b> Good · <b>D</b> Needs help</p>
<table>
  <tr><th>Subject</th><th>Skill</th><th>Grade</th></tr>
  <tr><td rowspan="3">English</td><td>Reading aloud</td><td>A</td></tr>
  <tr><td>Writing neatly</td><td>B</td></tr>
  <tr><td>Speaking</td><td>A</td></tr>
  <tr><td rowspan="2">Hindi</td><td>Reading</td><td>B</td></tr>
  <tr><td>Writing</td><td>B</td></tr>
  <tr><td rowspan="2">Mathematics</td><td>Numbers to 500</td><td>A</td></tr>
  <tr><td>Adding and taking away</td><td>A</td></tr>
  <tr><td>EVS</td><td>Knows her surroundings</td><td>A</td></tr>
</table>
<p><b>Likes:</b> Drawing ✔ &nbsp; Music ✔ &nbsp; Dance ☐ &nbsp; Games ✔</p>
<p><b>Teacher's note:</b> Meera is cheerful and helps her friends. She should practise writing in Hindi.</p>
<table class="sign"><tr><td>Class Teacher<br>(Farah Siddiqui)</td><td>Headmistress</td><td>Parent's signature</td></tr></table>
</body></html>`;

export const EXAMPLE_FIXTURES: ExampleFixture[] = [
  {
    slug: "green-valley-filled",
    about: "Green Valley Public School, Class 6, CBSE-style marks grid with a column per test, filled in for an invented child, two pages",
    expect: {
      records: ["child.name", "child.class_section", "child.roll_no", "child.admission_no", "child.date_of_birth", "subjects.name", "subjects.marks", "subjects.grade", "areas.name", "areas.level", "attendance.school_days", "attendance.present", "words.class_teacher", "words.result", "card.date"],
      leftForAdmin: ["Periodic Test (10)", "Notebook (5)", "Subject Enrichment (5)", "Half Yearly (80)"],
      neverCopied: ["Aarav", "Mehta", "GV/2021/0457", "12-03-2015", "Ritu", "Sanjay", "VI-B", "Neha Kapoor", "attentive in class", "Promoted to Class VII"],
    },
    letterhead: {
      name: "GREEN VALLEY PUBLIC SCHOOL",
      preset: "centred",
      linesContain: ["Dwarka", "2739999", "011-2808 0000"],
      neverInLines: ["REPORT CARD", "Aarav"],
      logo: true,
      boardLogo: false,
    },
    html: GREEN_VALLEY,
  },
  {
    slug: "sunrise-blank",
    about: "Sunrise Convent School, primary progress report, blank, grades for two terms as columns, a house and height and weight",
    expect: {
      records: ["child.name", "child.class_section", "child.roll_no", "subjects.name", "subjects.remark", "words.class_teacher", "words.parent"],
      leftForAdmin: ["House", "Height / Weight", "Term I Grade", "Term II Grade"],
      neverCopied: [],
    },
    letterhead: {
      name: "Sunrise Convent School",
      preset: "logo_left",
      linesContain: ["Jaipur", "1739999"],
      neverInLines: ["PROGRESS REPORT"],
      logo: true,
      boardLogo: false,
    },
    html: SUNRISE,
  },
  {
    slug: "maple-leaf-word",
    about: "Maple Leaf Public School, Class 9, two terms side by side with four parts each and a grand total, blank, as a Word file",
    as: "word",
    expect: {
      records: ["child.name", "child.class_section", "child.roll_no", "child.admission_no", "child.date_of_birth", "child.mother", "child.father", "subjects.name", "subjects.grade", "areas.name", "areas.level", "attendance.school_days", "attendance.present", "words.class_teacher", "card.date"],
      leftForAdmin: ["Address", "PT (10)", "Half Yearly (80)", "Annual (80)", "Grand Total", "Promoted to Class"],
      neverCopied: [],
    },
    letterhead: {
      name: "MAPLE LEAF PUBLIC SCHOOL",
      preset: "centred",
      linesContain: ["Gurugram", "531999"],
      neverInLines: ["RECORD OF ACADEMIC PERFORMANCE"],
      logo: false,
      boardLogo: false,
    },
    html: MAPLE_LEAF,
  },
  {
    slug: "blue-bells-filled",
    about: "Blue Bells Model School, Class 2, skills graded with a letter, filled in for an invented child, as a phone's photo",
    as: "photo",
    expect: {
      records: ["child.name", "child.class_section", "child.roll_no", "child.date_of_birth", "attendance.school_days", "attendance.present", "subjects.name", "words.class_teacher"],
      leftForAdmin: ["Skill", "Likes"],
      neverCopied: ["Meera", "Joshi", "05-08-2019", "98 / 104", "cheerful", "Farah"],
    },
    letterhead: {
      name: "Blue Bells Model School",
      preset: "logo_left",
      linesContain: ["Bhopal", "1030999"],
      neverInLines: ["PROGRESS CARD", "Meera"],
      logo: true,
      boardLogo: false,
    },
    html: BLUE_BELLS,
  },
];
