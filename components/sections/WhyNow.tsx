/* Rahat marketing — "Why now": three forces converging. Static server section.
   Force 03 heading uses "AI" by the founder's explicit choice (verbatim from the
   design); allowed past brand-ai-lint via an inline `brand-ai-allow` marker. */

const FORCES: Array<{ n: string; h: string; p: string; f: string }> = [
  {
    n: "01",
    h: "A new way of grading, rolling out now.",
    p: "CBSE began rolling out the Holistic Progress Card in 2024, the NEP 2020 shift to assessing a child's whole development, not just marks. It is new work for the teacher, and they want relief now, not later.",
    f: "73% of our survey report increased workload from the HPC.",
  },
  {
    n: "02",
    h: "Teachers are finally ready for software.",
    p: "Smartphones are universal, and most teachers already live inside a school ERP every day. What is missing is a tool built for the phone in their hand, not the office desktop.",
    f: "77% are at least somewhat comfortable with new software.",
  },
  {
    n: "03",
    h: "AI is finally capable of the actual work.", // brand-ai-allow: founder-approved copy (verbatim from design)
    p: "Reading a messy roster into clean data, prepping a parent meeting from a student's record, turning a term of notes into a report. Production grade in 2026, not 2023.",
    f: "Rahat already ships the first two, live in the product today.",
  },
];

export default function WhyNow() {
  return (
    <section className="section" id="why-now">
      <div className="wrap">
        <div>
          <p className="eyebrow">Why now</p>
          <h2 className="h2 measure" style={{ marginTop: "18px" }}>
            Three forces converge in the next 24 months.
          </h2>
        </div>
        <div className="forces" style={{ marginTop: "40px" }}>
          {FORCES.map((x) => (
            <div className="force" key={x.n}>
              <div className="no">{x.n}</div>
              <div>
                <h3 className="h3">{x.h}</h3>
                <p
                  className="muted"
                  style={{ margin: "12px 0 0", fontSize: "16px", maxWidth: "640px" }}
                >
                  {x.p}
                </p>
                <p className="ft">{x.f}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
