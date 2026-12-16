// Meet Rahat in the phone design: the three planned outcomes as cards rather than tabs, so nothing waits
// behind a tap, then the three principles. The words are the laptop page's (phone-words.test.ts).
import LinkArrow from "../LinkArrow";
import Link from "next/link";
import ButtonOutline from "../ButtonOutline";
import { outcomes } from "../outcomes";
import Icon, { type IconName } from "./Icon";

const OUTCOME_ICONS: Record<(typeof outcomes)[number]["key"], IconName> = { progress: "graduation-cap", operations: "clipboard-list", finances: "indian-rupee" };

export default function PhoneMeet() {
  return <main id="main" className="phone-page">
    <div className="phone-hero">
      <p className="phone-eyebrow">{"Meet Rahat"}</p>
      <h1>{"One system for the whole school."}</h1>
      <p className="phone-lead">{"We’re building one place for schoolwork, communication and administration, so teachers, office staff and families can stay in step."}</p>
      <p className="phone-status">{"In development"}</p>
    </div>
    <section className="phone-section" aria-labelledby="outcomes-heading">
      <h2 id="outcomes-heading">{"Three ways to help your school do better."}</h2>
      <p className="phone-sub">{"Explore the capabilities we’re planning. Each brings people and their work together in one place."}</p>
      <div className="phone-stack">
        {outcomes.map(outcome => <article key={outcome.key} className="phone-card wide">
          <div className="phone-card-head"><span className="phone-badge"><Icon name={OUTCOME_ICONS[outcome.key]} /></span><div><p className="phone-label">{outcome.label}</p><h3>{outcome.title}</h3></div></div>
          <p>{outcome.description}</p>
          <ul>{outcome.items.map(item => <li key={item}>{item}</li>)}</ul>
          <p className="phone-note">{"Planned capability · "}{outcome.note}</p>
        </article>)}
      </div>
    </section>
    <section className="phone-section" aria-labelledby="benefits-heading">
      <h2 id="benefits-heading">{"Less chasing. More time for school."}</h2>
      <p className="phone-sub">{"Rahat is being built to make everyday work easier for the people who keep a school running."}</p>
      <div className="phone-stack">
        <article className="phone-card"><span className="phone-badge"><Icon name="search" /></span><p className="phone-label">{"01"}</p><h3>{"Find what you need."}</h3><p>{"Bring schoolwork and records into one place, so staff spend less time searching through files and messages."}</p></article>
        <article className="phone-card"><span className="phone-badge"><Icon name="bell" /></span><p className="phone-label">{"02"}</p><h3>{"Know what needs attention."}</h3><p>{"See missing information, pending work and follow-ups clearly, without asking everyone for an update."}</p></article>
        <article className="phone-card"><span className="phone-badge"><Icon name="user-check" /></span><p className="phone-label">{"03"}</p><h3>{"Keep people in charge."}</h3><p>{"Teachers and office staff review important information before it is shared or acted on."}</p></article>
      </div>
    </section>
    <section className="phone-next" aria-labelledby="journey-heading">
      <h2 id="journey-heading">{"Why we’re building Rahat."}</h2>
      <p>{"A teacher’s evenings started this journey."}</p>
      <Link className="phone-link" href="/our-journey">{"Read our journey "}<span aria-hidden="true"><LinkArrow /></span></Link>
      <button className="phone-cta" type="button" data-waitlist aria-haspopup="dialog"><ButtonOutline />{"Join Waitlist"}</button>
    </section>
  </main>;
}
