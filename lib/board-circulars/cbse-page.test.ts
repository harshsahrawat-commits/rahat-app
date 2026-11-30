import { describe, expect, it } from "vitest";
import { dateIn, decodeEntities, parseLatest } from "./cbse-page";

// Real entries of CBSE's home page as read on 28 November 2026, character for
// character, with the list's own heading, a commented-out entry of each kind,
// the entries with two links or no date, and what follows the list.
const PAGE = `<html><body><div class="col" style="height: 360px; color:#8b0000; ">
                        <div class="marker marker-ribbon marker-primary pos-absolute align_centre" style="margin-top: -26px; top: 2px;">
                            <div class="glow">&nbsp;</div>
                            <h2 style="color:white; height: 20px;">Latest @ CBSE</h2>
                        </div>

                        <ul class="list" style="color:#035e6c; overflow-y: scroll; height: 325px; list-style-type:none;">


                            <li class="list-new"><a href="https://www.cbse.gov.in/cbsenew/documents/CBSE_PRASHAST_Portal_17112026.pdf" target="_blank"><i style="color: #f00;" class="fa fa-file-pdf-o"></i>Screening of Sensitization Module on Inclusive Education for School Staff through PRASHAST Portal (1.36 MB)</a> 17/11/2026 <img src="https://www.cbse.gov.in/cbsenew/img//new.gif" alt="New_img"></li>
                            <li class="list-new"><a href="https://www.cbse.gov.in/cbsenew/recruitment.html" target="_blank"><i style="color: #f00;" class="fa fa-link"></i>Latest Recruitment Updates – Click Here 05/11/2026</a> </li>
                            <!-- <li class="list-new"><a href="documents/11_Circular_2026_22062026.pdf" target="_blank"><i style="color: #f00;" class="fa fa-file-pdf-o"></i>Extension of last date for submission of applications/nominations for engagement of Principal as Director and engagement of Teachers as Mentors, PRERANA. (1.5 MB)</a> 22/06/2026 </li> -->
                            <li class="list-new"><a href="https://www.cbse.gov.in/cbsenew/documents/Experience_Centre_Opening_Circular_30102026.pdf" target="_blank"><i style="color: #f00;" class="fa fa-file-pdf-o"></i>Visit of Students of CBSE - Affiliated Schools to the CBSE Experience Centre - reg. (919 KB)</a> 30/10/2026 </li>
                            <li class="list-new"><a href="https://cbseacademic.nic.in/web_material/Circulars/2026/70_Circular_2026.pdf" target="_blank"><i style="color: #f00;" class="fa fa-file-pdf-o"></i>Scheme of Studies for Class IX 2026-27 – reg.</a> 29/10/2026 </li>
                            <li class="list-new"><a href="https://pledge.mygov.in/cvc/" target="_blank"><i style="color: #f00;" class="fa fa-link"></i>e-Integrity Pledge</a> 23/10/2026 </li>
                            <li class="list-new"><a href="https://www.cbse.gov.in/cbsenew/documents/Reminder_6_Submission_LOC_21102026.pdf" target="_blank"><i style="color: #f00;" class="fa fa-file-pdf-o"></i>Reminder 6 : Today is the last date for the submission of LOC - Reg. (778 KB)</a> 21/10/2026 </li>
                            <li class="list-new"><a href="https://www.cbse.gov.in/cbsenew/documents/Date_Sheet_Special_Examinations_09102026.pdf" target="_blank"><i style="color: #f00;" class="fa fa-file-pdf-o"></i>Date Sheet for Class XII : Special Examinations for West Asia - 2026 (631 KB) 09/10/2026</a> | <a href="https://apps.cbseit.in/comptt/" target="_blank"><i style="color: #f00;" class="fa fa-link"></i>Click here to download Admit Card 12/10/2026</a> </li>
                            <!-- <li class="list-new"><a href="https://cbseacademic.nic.in/web_material/Circulars/2026/42_Circular_2026.pdf" onclick="return confirm_alert(this);" target="_blank"><i style="color: #f00;" class="fa fa-link"></i>Invitation to attend the 4th National Summit on ‘'Facilitating School to Work Transition'’ to be held on 23rd - 24th September 2026</a> 20/06/2026 </li> -->
                            <li class="list-new"><a href="https://www.cbse.gov.in/cbsenew/documents/CTET_Public_Notice_Date_Ete_25082026.pdf" target="_blank"><i style="color: #f00;" class="fa fa-file-pdf-o"></i>Public Notice : "Re opening of Online Application window for the 22nd Edition of CTET (from 25.08.2026 to 01.09.2026)." (409 KB)</a> | <a href="https://examinationservices.nic.in/ExamSysCTET/root/Home.aspx?enc=Ei4c" target="_blank"><i style="color: #f00;" class="fa fa-link"></i>Click here to apply</a> 25/08/2026 </li>
                            <li class="list-new"><a href="https://www.cbse.gov.in/cbsenew/documents/notification%20of%20procedure%20for%20making%20request%20to%20CBSE%20by%20the%20sch.pdf" target="_blank"><i style="color: #f00;" class="fa fa-file-pdf-o"></i>Procedure for Making Request to CBSE by Schools/Students (2.24 MB)</a></li>
                            <li class="list-new"><a href="https://www.cbse.gov.in/cbsenew/documents/PUBLIC%20NOTICE%20on%20unscrupulous.pdf" target="_blank"><i style="color: #f00;" class="fa fa-file-pdf-o"></i>Public Notice : Beware of Unscrupulous Callers (119 KB)</a></li>
                        </ul>

                    </div>
        <br>
        <!--Prtal Tiles Start Here-->
        <div class="portalsTilesMain"><ul><li><a href="https://saras.cbse.gov.in/SARAS">SARAS 26/11/2026</a></li></ul></div>
</body></html>`;

describe("CBSE's Latest list", () => {
  const entries = parseLatest(PAGE);

  it("reads every live entry in the page's order, and none left in a comment or after the list", () => {
    expect(entries.map((e) => e.url)).toEqual([
      "https://www.cbse.gov.in/cbsenew/documents/CBSE_PRASHAST_Portal_17112026.pdf",
      "https://www.cbse.gov.in/cbsenew/recruitment.html",
      "https://www.cbse.gov.in/cbsenew/documents/Experience_Centre_Opening_Circular_30102026.pdf",
      "https://cbseacademic.nic.in/web_material/Circulars/2026/70_Circular_2026.pdf",
      "https://pledge.mygov.in/cvc/",
      "https://www.cbse.gov.in/cbsenew/documents/Reminder_6_Submission_LOC_21102026.pdf",
      "https://www.cbse.gov.in/cbsenew/documents/Date_Sheet_Special_Examinations_09102026.pdf",
      "https://www.cbse.gov.in/cbsenew/documents/CTET_Public_Notice_Date_Ete_25082026.pdf",
      "https://www.cbse.gov.in/cbsenew/documents/notification%20of%20procedure%20for%20making%20request%20to%20CBSE%20by%20the%20sch.pdf",
      "https://www.cbse.gov.in/cbsenew/documents/PUBLIC%20NOTICE%20on%20unscrupulous.pdf",
    ]);
  });

  it("takes the title without its file size or date, and the date wherever the entry puts it", () => {
    expect(entries[0]).toEqual({
      url: "https://www.cbse.gov.in/cbsenew/documents/CBSE_PRASHAST_Portal_17112026.pdf",
      title: "Screening of Sensitization Module on Inclusive Education for School Staff through PRASHAST Portal",
      publishedOn: "2026-11-17",
      isPdf: true,
    });
    // The date inside the link's words.
    expect(entries[1]).toMatchObject({ title: "Latest Recruitment Updates – Click Here", publishedOn: "2026-11-05", isPdf: false });
    expect(entries[3]).toMatchObject({ title: "Scheme of Studies for Class IX 2026-27 – reg.", publishedOn: "2026-10-29", isPdf: true });
    expect(entries[5]!.title).toBe("Reminder 6 : Today is the last date for the submission of LOC - Reg.");
    // Two links: the first is the entry, and its own date counts, not the second link's.
    expect(entries[6]).toMatchObject({ title: "Date Sheet for Class XII : Special Examinations for West Asia - 2026", publishedOn: "2026-10-09" });
    expect(entries[7]).toMatchObject({ publishedOn: "2026-08-25" });
    expect(entries[7]!.title).toBe('Public Notice : "Re opening of Online Application window for the 22nd Edition of CTET (from 25.08.2026 to 01.09.2026)."');
    // No date at all.
    expect(entries[8]).toMatchObject({ title: "Procedure for Making Request to CBSE by Schools/Students", publishedOn: null, isPdf: true });
  });

  it("finds nothing when the page no longer carries the list, so a changed page never looks like a quiet day", () => {
    expect(parseLatest("<html><body><h2>Welcome</h2><ul><li><a href='a.pdf'>A</a> 01/01/2026</li></ul></body></html>")).toEqual([]);
    expect(parseLatest("")).toEqual([]);
  });

  it("resolves a relative link against the page, and keeps a link once", () => {
    const html = `<h2>Latest @ CBSE</h2><ul><li><a href="documents/A_01112026.pdf">A (1 MB)</a> 01/11/2026</li><li><a href="https://www.cbse.gov.in/cbsenew/documents/A_01112026.pdf">A again</a></li><li><a href="javascript:void(0)">x</a></li></ul>`;
    expect(parseLatest(html)).toEqual([
      { url: "https://www.cbse.gov.in/cbsenew/documents/A_01112026.pdf", title: "A", publishedOn: "2026-11-01", isPdf: true },
    ]);
  });

  it("reads past old markup in a comment, even one that closes a list", () => {
    const html = `<h2>Latest @ CBSE</h2><ul><li><a href="a.pdf">A</a> 01/11/2026</li><!-- <ul><li><a href="old.pdf">Old</a></li></ul> --><li><a href="b.pdf">B</a> 02/11/2026</li></ul>`;
    expect(parseLatest(html).map((e) => e.title)).toEqual(["A", "B"]);
  });

  it("takes the posting date, not a last date written in the title, and keeps that date in the title", () => {
    const outside = `<h2>Latest @ CBSE</h2><ul><li><a href="a.pdf">Extension of last date till 15/12/2026 (300 KB)</a> 01/12/2026</li></ul>`;
    expect(parseLatest(outside)[0]).toMatchObject({ title: "Extension of last date till 15/12/2026", publishedOn: "2026-12-01" });
    const inside = `<h2>Latest @ CBSE</h2><ul><li><a href="a.pdf">Extension of last date till 15/12/2026 (300 KB) 01/12/2026</a></li></ul>`;
    expect(parseLatest(inside)[0]).toMatchObject({ title: "Extension of last date till 15/12/2026", publishedOn: "2026-12-01" });
  });

  it("cuts a long title at 500 whole characters with no space left at its end", () => {
    const words = `${"a".repeat(499)} ${"😀".repeat(10)}`;
    const title = parseLatest(`<h2>Latest @ CBSE</h2><ul><li><a href="a.pdf">${words}</a> 01/11/2026</li></ul>`)[0]!.title;
    expect(title).toBe("a".repeat(499));
    const emoji = parseLatest(`<h2>Latest @ CBSE</h2><ul><li><a href="a.pdf">${"😀".repeat(600)}</a> 01/11/2026</li></ul>`)[0]!.title;
    expect(Array.from(emoji)).toHaveLength(500);
    expect(emoji).toBe("😀".repeat(500));
  });
});

describe("dates and entities", () => {
  it("reads dd/mm/yyyy, and refuses a day that does not exist", () => {
    expect(dateIn("posted 5/1/2027 today")).toBe("2027-01-05");
    expect(dateIn("31/02/2026")).toBeNull();
    expect(dateIn("no date")).toBeNull();
  });

  it("decodes named and numbered entities, and leaves an unknown one as it was", () => {
    expect(decodeEntities("A&amp;B&nbsp;&#8217;&#x2013;&zzz;")).toBe("A&B ’–&zzz;");
  });
});
