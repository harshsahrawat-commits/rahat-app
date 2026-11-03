/**
 * Made-up school report cards for "Show Rahat your card" (the documents'
 * core, pull request 8): cards in shapes other than Rahat's own Holistic
 * Progress Card, as the HTML a school's own file would print to. The live
 * reading (example-reader.live.test.ts) prints each to a PDF and a photo-like
 * picture and has Rahat read it, for the browser check and the cost per
 * upload; pull request 9's check adds more shapes to reach the brief's ten.
 *
 * Every school, child, parent and teacher here is invented. One card is
 * filled in for a child, so the check can show that nothing about the child
 * is copied into the layout; the other is blank.
 */

export type ExampleFixture = {
  /** A short name for files and the report. */
  slug: string;
  /** What the card is, for the report. */
  about: string;
  /** Which of Rahat's records a careful reading places, and what it should leave for the admin. */
  expect: { records: string[]; leftForAdmin: string[]; neverCopied: string[] };
  html: string;
};

const PAGE = `
  @page { size: A4; margin: 14mm; }
  body { font-family: "Times New Roman", Tinos, serif; font-size: 12px; color: #111; }
  h1, h2, h3 { margin: 6px 0; }
  table { border-collapse: collapse; width: 100%; margin: 6px 0 10px; }
  td, th { border: 1px solid #333; padding: 4px 6px; vertical-align: top; }
  th { background: #eee; }
  .head { text-align: center; border-bottom: 2px solid #333; padding-bottom: 6px; margin-bottom: 8px; }
  .logo { display: inline-block; width: 64px; height: 64px; border-radius: 50%; border: 3px double #2a4d8f; color: #2a4d8f; font-weight: bold; line-height: 64px; }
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

export const EXAMPLE_FIXTURES: ExampleFixture[] = [
  {
    slug: "green-valley-filled",
    about: "Green Valley Public School, Class 6, CBSE-style marks grid with a column per test, filled in for an invented child, two pages",
    expect: {
      records: ["child.name", "child.class_section", "child.roll_no", "child.admission_no", "child.date_of_birth", "subjects.name", "subjects.marks", "subjects.grade", "areas.name", "areas.level", "attendance.school_days", "attendance.present", "words.class_teacher", "words.result", "card.date"],
      leftForAdmin: ["Periodic Test (10)", "Notebook (5)", "Subject Enrichment (5)", "Half Yearly (80)"],
      neverCopied: ["Aarav", "Mehta", "GV/2021/0457", "12-03-2015", "Ritu", "Sanjay", "VI-B", "Neha Kapoor", "attentive in class", "Promoted to Class VII"],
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
    html: SUNRISE,
  },
];
