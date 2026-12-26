/**
 * Made-up school documents other than report cards, for the paid check of
 * "Show Rahat your document" (the owner's answer 3a of 3 November 2026: six
 * documents of different shapes, each read by Opus 5.5 and Sonnet 5.5, so
 * the owner can choose the documents' model from the full report). The
 * by-hand check (document-reader.live.test.ts, `npm run documents:read`)
 * prints each as the file a school would upload: a PDF, a phone's photo of
 * the printed page, or a Word file's words (sent as the HTML Rahat reads a
 * Word file into).
 *
 * Every school, child, parent, teacher and number here is invented. Two are
 * filled in for a child, so the check can show that nothing about the child
 * reaches the layout; the rest are blank. The shapes: a bonafide certificate
 * with its blanks inside sentences, a filled character certificate, a long
 * transfer certificate of numbered items in the shape CBSE schools use, a
 * letter to a child's parents, a field-trip consent form, and a circular to
 * all parents that names no child.
 */

import { PAGE } from "./example-fixtures";
import type { SchoolDocumentKind } from "./school-documents";

export type DocumentFixture = {
  /** A short name for files and the report. */
  slug: string;
  /** What the document is, for the report. */
  about: string;
  /** What the admin says it is on upload. */
  kind: SchoolDocumentKind;
  /** The file a school would upload: a PDF, a phone's photo of the page, or a Word file. */
  as: "pdf" | "photo" | "word";
  /**
   * What a careful reading does: the records it places, the places it leaves
   * for the admin (by the document's own words), the child's details it must
   * never copy, and what the page then needs to be filled (fields.ts, layoutNeeds).
   */
  expect: { records: string[]; leftForAdmin: string[]; neverCopied: string[]; needs: { child: boolean; term: boolean } };
  html: string;
};

const page = (body: string) => `<!doctype html><html><head><meta charset="utf-8"><style>${PAGE}
  .letter p { line-height: 1.7; font-size: 13px; }
  .blank { display: inline-block; min-width: 160px; border-bottom: 1px solid #333; }
  .short { min-width: 60px; }
  .box { display: inline-block; width: 12px; height: 12px; border: 1px solid #333; margin: 0 4px -2px 10px; }
</style></head><body>${body}</body></html>`;

const GREEN_VALLEY_HEAD = `<div class="head">
  <div class="logo">GVPS</div>
  <h1>GREEN VALLEY PUBLIC SCHOOL</h1>
  <div>Sector 12, Dwarka, New Delhi 110075 · Affiliated to CBSE, Affiliation No. 2739999</div>
  <div>Phone 011-2808 0000 · office@greenvalley.example</div>
</div>`;

const BONAFIDE = page(`${GREEN_VALLEY_HEAD}
<table style="border:none"><tr><td style="border:none">Ref. No. <span class="blank short"></span></td><td style="border:none;text-align:right">Date: <span class="blank short"></span></td></tr></table>
<h2 style="text-align:center;text-decoration:underline">BONAFIDE CERTIFICATE</h2>
<div class="letter">
<p>This is to certify that <span class="blank"></span> son/daughter of Shri <span class="blank"></span> is a bonafide student of this school, studying in Class <span class="blank short"></span> (Section <span class="blank short"></span>) during the academic session <span class="blank short"></span>.</p>
<p>His/her date of birth as per the school's Admission Register is <span class="blank"></span>, and his/her Admission No. is <span class="blank short"></span>.</p>
<p>This certificate is issued on the request of the parent for the purpose of <span class="blank"></span>.</p>
</div>
<table class="sign"><tr><td style="text-align:left">School seal</td><td style="text-align:right">Principal</td></tr></table>`);

const CHARACTER = page(`<div class="head" style="text-align:left;display:flex;gap:14px;align-items:center">
  <div class="logo" style="text-align:center">SNS</div>
  <div><h1 style="margin:0">Shanti Niketan Senior Secondary School</h1><div>Model Town, Ludhiana, Punjab 141002 · CBSE Affiliation No. 1630999</div></div>
</div>
<p style="text-align:right">No. SNS/CC/2026/014 &nbsp;&nbsp; Date: 28-04-2026</p>
<h2 style="text-align:center">CHARACTER CERTIFICATE</h2>
<div class="letter">
<p>Certified that <b>Ishaan Verma</b>, S/o Shri <b>Rakesh Verma</b>, was a student of this school from <b>01-04-2016</b> to <b>31-03-2026</b>. He passed the Class X examination of the Central Board of Secondary Education held in March 2026.</p>
<p>To the best of my knowledge he bears a good moral character. His conduct in the school was <b>Very Good</b>.</p>
<p>I wish him success in life.</p>
</div>
<table class="sign"><tr><td style="text-align:left">Checked by</td><td style="text-align:right">Principal<br>(Dr. Harpreet Kaur)</td></tr></table>`);

const TC_ROWS = [
  "Name of the pupil",
  "Mother's name",
  "Father's / Guardian's name",
  "Nationality",
  "Whether the candidate belongs to Scheduled Caste or Scheduled Tribe or OBC",
  "Date of first admission in the school with Class",
  "Date of birth according to the Admission Register (in figures and in words)",
  "Class in which the pupil last studied (in figures and in words)",
  "School / Board annual examination last taken, with result",
  "Whether failed, if so once or twice in the same Class",
  "Subjects studied",
  "Whether qualified for promotion to a higher Class; if so, to which Class",
  "Month up to which the pupil has paid school dues",
  "Any fee concession availed of; if so, the nature of such concession",
  "Total number of working days in the academic session",
  "Total number of working days the pupil was present",
  "Whether the pupil is NCC Cadet / Boy Scout / Girl Guide",
  "Games played or extra-curricular activities in which the pupil usually took part",
  "General conduct",
  "Date of application for the certificate",
  "Date on which the pupil's name was struck off the rolls of the school",
  "Date of issue of the certificate",
  "Reason for leaving the school",
  "Any other remarks",
];

const TRANSFER = page(`<div class="head">
  <div class="logo">KVIS</div>
  <h1>KAVERI VALLEY INTERNATIONAL SCHOOL</h1>
  <div>Hebbal, Mysuru, Karnataka 570016 · Affiliated to CBSE, Affiliation No. 830999 · School Code 45999</div>
</div>
<h2 style="text-align:center">TRANSFER CERTIFICATE</h2>
<table style="border:none"><tr><td style="border:none">TC No. ________</td><td style="border:none">Admission No. ________</td><td style="border:none;text-align:right">Affiliation No. 830999</td></tr></table>
<table>
  ${TC_ROWS.map((label, i) => `<tr><td style="width:6%">${i + 1}.</td><td style="width:54%">${label}</td><td>&nbsp;</td></tr>`).join("\n  ")}
</table>
<table class="sign"><tr><td>Signature of the Class Teacher</td><td>Checked by<br>(name and designation)</td><td>Principal<br>(seal)</td></tr></table>`);

const LETTER = page(`${GREEN_VALLEY_HEAD}
<table style="border:none"><tr><td style="border:none">Ref. GVPS/PTM/<span class="blank short"></span></td><td style="border:none;text-align:right">Date: <span class="blank short"></span></td></tr></table>
<div class="letter">
<p>To,<br>The Parent / Guardian of <span class="blank"></span><br>Class <span class="blank short"></span></p>
<p><b>Subject: Parent-Teacher Meeting on Saturday, 14 November</b></p>
<p>Dear Parent,</p>
<p>The Parent-Teacher Meeting for Term 1 will be held on Saturday, 14 November, from 9 am to 12 noon. You are requested to meet your ward's Class Teacher, <span class="blank"></span>, to discuss your ward's progress, and to collect the report card for Term 1.</p>
<p>Please bring this letter with you. Parents who cannot come are requested to inform the Class Teacher in advance.</p>
<p>Yours sincerely,</p>
<p style="margin-top:36px">Principal</p>
</div>`);

const CONSENT = page(`<div class="head" style="text-align:left;display:flex;gap:14px;align-items:center">
  <div class="logo" style="text-align:center">SCS</div>
  <div><h1 style="margin:0">Sunrise Convent School</h1><div>Civil Lines, Jaipur, Rajasthan · CBSE Affiliation No. 1739999</div></div>
</div>
<h2 style="text-align:center">CONSENT FORM: EDUCATIONAL VISIT TO JANTAR MANTAR</h2>
<p>Classes VI to VIII will visit Jantar Mantar, Jaipur, on Friday, 20 November, leaving school at 8:30 am and returning by 1:30 pm. Please fill in this form and return it to the Class Teacher by Monday, 16 November.</p>
<table>
  <tr><td style="width:35%"><b>Name of the student</b></td><td colspan="3">&nbsp;</td></tr>
  <tr><td><b>Class &amp; Section</b></td><td>&nbsp;</td><td style="width:15%"><b>Roll No.</b></td><td>&nbsp;</td></tr>
  <tr><td><b>Emergency contact number</b></td><td colspan="3">&nbsp;</td></tr>
  <tr><td><b>Any allergy or medical condition</b></td><td colspan="3">&nbsp;</td></tr>
</table>
<div class="letter">
<p>I, <span class="blank"></span>, parent / guardian of the above student, give my consent for my ward to go on this visit. I understand that the school will take all reasonable care.</p>
<p>My ward will carry a packed lunch: Yes <span class="box"></span> No <span class="box"></span></p>
</div>
<table class="sign"><tr><td style="text-align:left">Signature of parent / guardian</td><td style="text-align:right">Date</td></tr></table>`);

const CIRCULAR = page(`<div class="head" style="display:flex;justify-content:space-between;align-items:center">
  <div style="width:90px;text-align:center"><div class="board">BOARD</div></div>
  <div>
    <h1 style="margin:0">Gyan Jyoti Senior Secondary School</h1>
    <div>Ashok Nagar, Bhopal, Madhya Pradesh 462023 · CBSE Affiliation No. 1030999</div>
  </div>
  <div style="width:90px;text-align:center"><div class="logo">GJS</div></div>
</div>
<table style="border:none"><tr><td style="border:none">Circular No. <span class="blank short"></span></td><td style="border:none;text-align:right">Date: <span class="blank short"></span></td></tr></table>
<h2 style="text-align:center">CIRCULAR</h2>
<div class="letter">
<p><b>To all parents of Classes I to V</b></p>
<p><b>Subject: Winter uniform from 1 December</b></p>
<p>Dear Parents,</p>
<p>Students of Classes I to V will wear the winter uniform from Monday, 1 December: the navy blue blazer with the school's badge, grey trousers or skirt, and black shoes. A plain navy blue sweater may be worn under the blazer.</p>
<p>The uniform shop in the school is open from 8 am to 2 pm on working days.</p>
<p style="margin-top:36px">Principal<br>(<span class="blank"></span>)</p>
</div>`);

export const DOCUMENT_FIXTURES: DocumentFixture[] = [
  {
    slug: "bonafide-blank",
    about: "Green Valley Public School, bonafide certificate, blank, the blanks inside its sentences",
    kind: "certificate",
    as: "pdf",
    expect: {
      records: ["child.name", "child.father", "child.class", "card.session", "child.date_of_birth", "child.admission_no", "card.number", "card.today"],
      leftForAdmin: ["Section", "purpose"],
      neverCopied: [],
      needs: { child: true, term: false },
    },
    html: BONAFIDE,
  },
  {
    slug: "character-filled",
    about: "Shanti Niketan Senior Secondary School, character certificate filled in for an invented child, as a phone's photo",
    kind: "certificate",
    as: "photo",
    expect: {
      // "was a student of this school from ... to ...": the first day is the admission, the last the day the office recorded the leaving (#749).
      records: ["child.name", "child.father", "child.joined", "child.left_on", "card.number", "card.today", "card.principal"],
      leftForAdmin: ["Class X", "conduct"],
      neverCopied: ["Ishaan", "Rakesh", "01-04-2016", "31-03-2026", "SNS/CC/2026/014", "Very Good", "Harpreet"],
      needs: { child: true, term: false },
    },
    html: CHARACTER,
  },
  {
    slug: "transfer-certificate-word",
    about: "Kaveri Valley International School, transfer certificate of 24 numbered items in the shape CBSE schools use, blank, as a Word file",
    kind: "certificate",
    as: "word",
    expect: {
      // The day struck off the rolls and the reason for leaving are the records the office keeps when it records the leaving (#749);
      // "Date of first admission in the school with Class" is the first admission's day and the Class it was into (#1873).
      records: ["child.name", "child.mother", "child.father", "child.joined", "child.joined_class", "child.date_of_birth", "child.class", "attendance.school_days", "attendance.present", "card.date", "card.number", "child.admission_no", "child.left_on", "child.leaving_reason"],
      leftForAdmin: ["Nationality", "Scheduled Caste", "examination last taken", "failed", "promotion", "school dues", "fee concession", "NCC", "Games", "General conduct", "Date of application", "Any other remarks"],
      neverCopied: [],
      needs: { child: true, term: true },
    },
    html: TRANSFER,
  },
  {
    slug: "letter-ptm",
    about: "Green Valley Public School, letter to a child's parents about the Parent-Teacher Meeting, blank",
    kind: "letter",
    as: "pdf",
    expect: {
      records: ["card.number", "card.today", "child.name", "child.class_section", "card.class_teacher"],
      leftForAdmin: [],
      neverCopied: [],
      needs: { child: true, term: true },
    },
    html: LETTER,
  },
  {
    slug: "consent-form",
    about: "Sunrise Convent School, field-trip consent form for parents, blank",
    kind: "form",
    as: "pdf",
    expect: {
      records: ["child.name", "child.class_section", "child.roll_no"],
      leftForAdmin: ["Emergency contact", "allergy", "parent / guardian", "Signature"],
      neverCopied: [],
      needs: { child: true, term: false },
    },
    html: CONSENT,
  },
  {
    slug: "circular-winter-uniform",
    about: "Gyan Jyoti Senior Secondary School, circular to all parents of Classes I to V, names no child",
    kind: "circular",
    as: "pdf",
    expect: {
      records: ["card.number", "card.today", "card.principal"],
      leftForAdmin: [],
      neverCopied: [],
      needs: { child: false, term: false },
    },
    html: CIRCULAR,
  },
];
