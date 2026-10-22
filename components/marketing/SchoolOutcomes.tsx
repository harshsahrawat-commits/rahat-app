"use client";

// Equal grid tracks preserve the page position when visitors compare planned school outcomes.
import { useRef, useState } from "react";
import { outcomes } from "./outcomes";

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
