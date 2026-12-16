// Why Rahat in the phone design: the headline, the numbers on cards with the side menu's icons (the owner's
// option B), then Rahat's introduction. The words are the laptop page's (phone-words.test.ts).
import LinkArrow from "../LinkArrow";
import Link from "next/link";
import ButtonOutline from "../ButtonOutline";
import StatisticsSource from "../StatisticsSource";
import Icon from "./Icon";

export default function PhoneHome() {
  return <>
    <main id="main" className="phone-page">
      <div className="phone-hero">
        <h1>{"Schools are now teaching AI. Yet they still run on "}<span className="emphasis">{"broken old software"}</span>{" and are drowning in paperwork."}</h1>{/* brand-ai-allow: Founder-approved development positioning or no-training commitment. */}
      </div>
      <section className="phone-section" aria-labelledby="numbers-heading">
        <h2 id="numbers-heading">{"India’s schools, in numbers."}</h2>
        <dl className="phone-stack">
          <div className="phone-figure"><span className="phone-badge"><Icon name="users" /></span><dd className="phone-value">{"24.69"}<small>{" "}{"crore"}</small></dd><dt className="phone-what">{"Students enrolled"}</dt></div>
          <div className="phone-figure"><span className="phone-badge"><Icon name="circle-user" /></span><dd className="phone-value">{"1.01"}<small>{" "}{"crore"}</small></dd><dt className="phone-what">{"Teachers"}</dt></div>
          <div className="phone-figure"><span className="phone-badge"><Icon name="clipboard-list" /></span><dd className="phone-value">{"7.19"}<small>{" "}{"lakh"}</small></dd><dt className="phone-what">{"Non-teaching staff"}</dt></div>
        </dl>
        <div className="phone-panel" style={{ marginTop: 12 }}><strong aria-label="One to fourteen">{"1:14"}</strong><p>{"Roughly one non-teaching staff member for "}<b>{"every 14 teachers"}</b>{" across India."}</p></div>
        <p className="phone-source">{"UDISE+ 2024–25 · Ministry of Education"}</p>
        <button id="statistics-source-button" className="phone-link" type="button" aria-haspopup="dialog">{"View source"}</button>
      </section>
      <section className="phone-next phone-intro" aria-labelledby="rahat-heading">
        <h2 id="rahat-heading">{"Introducing "}<strong>{"Rahat"}</strong>{", "}<span>{"an AI-native operating system for your school to run on."}</span></h2>{/* brand-ai-allow: Founder-approved development positioning or no-training commitment. */}
        <p>{"Currently in development."}</p>
        <button className="phone-cta" type="button" data-waitlist aria-haspopup="dialog"><ButtonOutline />{"Join Waitlist"}</button>
        <Link className="phone-link" href="/meet-rahat">{"Meet Rahat "}<span aria-hidden="true"><LinkArrow /></span></Link>
      </section>
    </main>
    <StatisticsSource />
  </>;
}
