"use client";

// Equal grid tracks preserve the page position when visitors compare planned school outcomes.
import { useRef, useState } from "react";

const outcomes = [
  { key: "progress", label: "Academic progress", title: "Understand each child’s progress.", description: "Assignments and exams should help teachers see more than a final mark. Rahat is being designed to identify what a child understands and which subtopics need more attention.", note: "Teachers review feedback before it reaches parents.", items: ["Bring assignments, exam results and teacher observations together.", "Follow progress over time, with feedback specific to the child.", "Keep parents informed about strengths and where their child needs support."] },
  { key: "operations", label: "Daily operations", title: "Keep work moving across the school.", description: "A request from the principal should reach the right person, carry the right context and stay visible until it is done.", note: "Staff review important requests and decisions.", items: ["Coordinate tasks between school leaders, teachers and office staff.", "Answer routine parent questions from approved information and route sensitive or urgent matters to a person.", "Prepare forms and track government submissions, required documents and deadlines for staff to review."] },
  { key: "finances", label: "Admissions & finances", title: "Keep admissions and payments in view.", description: "Give the office a clear picture of what has arrived, what is missing and who needs a follow-up.", note: "Office staff verify exceptions and payment records.", items: ["Track admission enquiries, applications and missing documents.", "Monitor recorded payments and pending fees together.", "Prepare appropriate follow-ups and show school leaders what still needs attention."] },
];

export default function SchoolOutcomes() {
  const [active, setActive] = useState(0);
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  return <section className="page-section" aria-labelledby="outcomes-heading">
    <div className="section-heading"><h2 id="outcomes-heading">Three ways to help your school do better.</h2><p>Explore the capabilities we’re planning. Each brings people and their work together in one place.</p></div>
    <div className="outcome-tabs" role="tablist" aria-label="School outcomes">{outcomes.map((outcome, index) => <button key={outcome.key} ref={node => { buttons.current[index] = node; }} className="outcome-tab" type="button" role="tab" id={`tab-${outcome.key}`} aria-controls={`panel-${outcome.key}`} aria-selected={active === index} tabIndex={active === index ? 0 : -1} onClick={() => setActive(index)} onKeyDown={event => {
      const next = event.key === "ArrowRight" ? (index + 1) % outcomes.length : event.key === "ArrowLeft" ? (index + outcomes.length - 1) % outcomes.length : event.key === "Home" ? 0 : event.key === "End" ? outcomes.length - 1 : null;
      if (next === null) return;
      event.preventDefault(); setActive(next); buttons.current[next]?.focus();
    }}>{outcome.label}</button>)}</div>
    <div className="outcome-panels">{outcomes.map((outcome, index) => <div key={outcome.key} className="outcome-panel" role="tabpanel" id={`panel-${outcome.key}`} aria-labelledby={`tab-${outcome.key}`} aria-hidden={active !== index} inert={active !== index}><div><h3>{outcome.title}</h3><p>{outcome.description}</p><p className="planning-note">Planned capability · {outcome.note}</p></div><ul className="plain-list">{outcome.items.map(item => <li key={item}>{item}</li>)}</ul></div>)}</div>
  </section>;
}
