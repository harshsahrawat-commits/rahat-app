/* Rahat marketing — Validation. Static server section. */

/* Mk: a marigold-underlined phrase that keeps its trailing punctuation
   attached (so a period never orphans onto the next line). */
function Mk({ w, tail }: { w: string; tail?: string }) {
  return (
    <span style={{ whiteSpace: "nowrap" }}>
      <span className="uline">{w}</span>
      {tail || ""}
    </span>
  );
}

type Stat = { f: string; t: string };

export default function Validation() {
  const stats: Stat[] = [
    { f: "73%", t: "name portal data entry as their single biggest time sink (19 of 26)." },
    { f: "96%", t: "say a phone tool that automated one admin task would be useful (25 of 26)." },
    { f: "73%", t: "report the new Holistic Progress Card has measurably increased their workload." },
    { f: "1 : 14", t: "support staff per teacher across India, down 22% in a single year." },
  ];
  return (
    <section className="section" id="validation" style={{ background: "var(--surface)" }}>
      <div className="wrap">
        <div>
          <p className="eyebrow">Validation</p>
          <h2 className="h2 measure" style={{ marginTop: "18px" }}>
            This isn&apos;t <Mk w="one teacher" tail="." />
          </h2>
        </div>
        <p className="lede measure" style={{ marginTop: "24px" }}>
          26 teachers, surveyed across April and May 2026. 92% private CBSE, Rahat&apos;s first customer.
          61% with ten or more years in the classroom. And the national data agrees.
        </p>

        <div className="statgrid" style={{ marginTop: "48px" }}>
          {stats.map((s, i) => (
            <div className="stat" key={i}>
              <div className="stat-fig tnum">{s.f}</div>
              <div className="stat-txt">{s.t}</div>
            </div>
          ))}
        </div>

        <blockquote className="pull measure" style={{ marginTop: "clamp(48px,6vw,72px)" }}>
          “It would be so much relief if there were a simple, easy app that could solve the problems
          of every teacher.”
          <cite>
            <span>An English and SST teacher</span>, from our April 2026 survey.<br />
            Her unprompted answer to “if you could hand off one part of your job…”
          </cite>
        </blockquote>
      </div>
    </section>
  );
}
