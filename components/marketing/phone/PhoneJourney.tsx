// Our Journey in the phone design: the four chapters, each with its icon, and the survey's three findings
// as number cards. The words are the laptop page's (phone-words.test.ts).
import LinkArrow from "../LinkArrow";
import Link from "next/link";
import ButtonOutline from "../ButtonOutline";
import Icon from "./Icon";

export default function PhoneJourney() {
  return <main id="main" className="phone-page">
    <div className="phone-hero">
      <p className="phone-eyebrow">{"Our Journey"}</p>
      <h1>{"Why I started Rahat."}</h1>
      <p className="phone-lead">{"My mother’s school day ended in the afternoon. Her work often continued until midnight. I grew up beside that work."}</p>
      <p className="phone-byline">{"By Harsh Sahrawat · Founder"}</p>
    </div>
    <section className="phone-chapter">
      <div className="phone-chapter-head"><span className="phone-badge"><Icon name="house" /></span><span className="phone-chapter-number">{"01 · At home"}</span></div>
      <h2>{"The work followed her home."}</h2>
      <p>{"My mother has taught at a private school in Delhi for twenty years. For fifteen of those years, I sat beside her in the evenings, helping with the computer side of her work."}</p>
      <p>{"She would leave for school at 7:30 a.m. and return around 3:30 p.m. At 5 p.m., she would sit down to work again, sometimes until midnight."}</p>
      <p>{"Result analysis. Portal data entry. Messages from parents at night. I wanted to take that second shift off her shoulders so she could spend more time doing what she loves: teaching."}</p>
    </section>
    <section className="phone-chapter">
      <div className="phone-chapter-head"><span className="phone-badge"><Icon name="message-circle" /></span><span className="phone-chapter-number">{"02 · Listening"}</span></div>
      <h2>{"I asked other teachers."}</h2>
      <p>{"I started a survey to understand what other teachers were experiencing. The first 26 responses came mostly from teachers at private CBSE schools."}</p>
      <div className="phone-stack">
        <div className="phone-figure"><span className="phone-badge"><Icon name="clipboard-list" /></span><strong className="phone-value">{"19"}<small>{" of 26"}</small></strong><span className="phone-what">{"Named portal data entry among their biggest time sinks."}</span></div>
        <div className="phone-figure"><span className="phone-badge"><Icon name="smartphone" /></span><strong className="phone-value">{"25"}<small>{" of 26"}</small></strong><span className="phone-what">{"Said a phone tool that automated even one administrative task would help."}</span></div>
        <div className="phone-figure"><span className="phone-badge"><Icon name="file-text" /></span><strong className="phone-value">{"19"}<small>{" of 26"}</small></strong><span className="phone-what">{"Said the Holistic Progress Card had increased their workload."}</span></div>
      </div>
      <p className="phone-after">{"Those responses helped me understand what to build."}</p>
      <p className="phone-fine">{"Source: my teacher survey, first 26 responses. These findings describe this small group of respondents."}</p>
    </section>
    <section className="phone-chapter">
      <div className="phone-chapter-head"><span className="phone-badge"><Icon name="lightbulb" /></span><span className="phone-chapter-number">{"03 · The turning point"}</span></div>
      <h2>{"One question changed the plan."}</h2>
      <blockquote className="phone-quote">{"“What about the final data entry we'd still have to do in the school portal?”"}</blockquote>
      <p>{"A teacher asked me this when I had narrowed Rahat to a tool that would take some administrative work off teachers."}</p>
      <p>{"She was right. If the teacher still had to repeat the work in another system, I had left part of the problem unsolved."}</p>
      <p>{"That question brought me back to the original idea: an operating system for the whole school."}</p>
    </section>
    <section className="phone-chapter">
      <div className="phone-chapter-head"><span className="phone-badge"><Icon name="hammer" /></span><span className="phone-chapter-number">{"04 · Building"}</span></div>
      <h2>{"Rahat grew to include the whole school."}</h2>
      <p>{"I’m now building Rahat as an AI-native operating system for Indian schools: one system designed to support teachers, school leaders, office staff and parents."}</p>{/* brand-ai-allow: Founder-approved development positioning or no-training commitment. */}
      <p>{"It is still in development. The aim is to reduce the work that falls between people and disconnected systems, while keeping people involved where their judgement is needed."}</p>
      <p>{"Rahat started with my mother’s evenings. Listening to other teachers helped me see how much of the school needed to work together to change them."}</p>
      <p className="phone-signature">{"Harsh Sahrawat"}<span>{"Founder, Rahat"}</span></p>
    </section>
    <section className="phone-next" aria-labelledby="trust-heading">
      <h2 id="trust-heading">{"How we look after school information."}</h2>
      <p>{"Our commitments on school records."}</p>
      <Link className="phone-link" href="/trust">{"Trust & data "}<span aria-hidden="true"><LinkArrow /></span></Link>
      <button className="phone-cta" type="button" data-waitlist aria-haspopup="dialog"><ButtonOutline />{"Join Waitlist"}</button>
    </section>
  </main>;
}
