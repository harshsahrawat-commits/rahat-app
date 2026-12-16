// Approved public copy and artwork, rendered on the server for accessible first paint.
import LinkArrow from "./LinkArrow";
import ButtonOutline from "./ButtonOutline";
import Link from "next/link";
import SceneDrawing, { PANORAMA_WIDTH } from "./SceneDrawing";

export default function JourneyContent() {
  return (
    <>
    <main id="main" className="inner-page">
      <section className="scene-hero scene-journey">
        <div className="scene-hero-copy">
          <p className="page-eyebrow">
            {"Our Journey"}
          </p>
          <h1>
            {"Why I started Rahat."}
          </h1>
          <p className="lead">
            {"My mother’s school day ended in the afternoon. Her work often continued until midnight. I grew up beside that work."}
          </p>
          <div className="scene-meta">
            <p className="status-label">
              {"By Harsh Sahrawat · Founder"}
            </p>
          </div>
        </div>
        <div className="scene-frame">
          <SceneDrawing name="journey" sizes={PANORAMA_WIDTH} />
          <svg className="panorama" id="journey-scene" data-ambient-scene="" data-animated="false" viewBox="0 0 2048 879" width="3840" height="1648" role="img" aria-labelledby="journey-scene-title journey-scene-desc">
            <title id="journey-scene-title">
              {"The school day follows a teacher home"}
            </title>
            <desc id="journey-scene-desc">
              {"A bag of registers hangs near a home doorway. A clock approaches midnight, lamplight glows and rain falls outside the window."}
            </desc>
            <g transform="translate(984 333)" aria-hidden="true" stroke="#461d25" strokeLinecap="round" fill="none">
              <path d="M0 5V-31" strokeWidth="5" transform="rotate(-6)">
              </path>
              <path d="M0 6V-45" strokeWidth="3.5" transform="rotate(-12)">
              </path>
              <g className="ambient-part ambient-second">
                <path d="M0 9V-50" stroke="#a3494f" strokeWidth="1.7">
                </path>
              </g>
              <circle r="4" fill="#461d25" stroke="none">
              </circle>
            </g>
            <defs>
              <clipPath id="journey-glass">
                <path d="M1320 257H1494V400H1320Z M1524 257H1699V400H1524Z M1320 420H1494V589H1320Z M1524 420H1699V589H1524Z">
                </path>
              </clipPath>
              <pattern id="journey-rain" patternUnits="userSpaceOnUse" width="76" height="100">
                <path d="M19 5l-3 17M59 57l-2 11" fill="none" stroke="#eee0d2" strokeWidth="1.4" strokeLinecap="round">
                </path>
              </pattern>
            </defs>
            <g clipPath="url(#journey-glass)" aria-hidden="true" opacity=".5">
              <g className="ambient-part ambient-rain">
                <rect x="1100" y="80" width="1000" height="700" fill="url(#journey-rain)">
                </rect>
              </g>
              <g className="ambient-part ambient-rain far">
                <rect x="1130" y="60" width="1000" height="700" fill="url(#journey-rain)">
                </rect>
              </g>
            </g>
            <g className="ambient-part ambient-lamplight" aria-hidden="true" fill="#ffc55a">
              <path d="M239 184H253V778H233Z">
              </path>
              <path d="M235 789L257 789L478 879H166Z">
              </path>
            </g>
          </svg>
        </div>
      </section>
      <section className="journey-chapter">
        <div>
          <span className="chapter-number">
            {"01 · At home"}
          </span>
          <h2>
            {"The work followed her home."}
          </h2>
        </div>
        <div className="journey-prose">
          <p>
            {"My mother has taught at a private school in Delhi for twenty years. For fifteen of those years, I sat beside her in the evenings, helping with the computer side of her work."}
          </p>
          <p>
            {"She would leave for school at 7:30 a.m. and return around 3:30 p.m. At 5 p.m., she would sit down to work again, sometimes until midnight."}
          </p>
          <p>
            {"Result analysis. Portal data entry. Messages from parents at night. I wanted to take that second shift off her shoulders so she could spend more time doing what she loves: teaching."}
          </p>
        </div>
      </section>
      <section className="journey-chapter">
        <div>
          <span className="chapter-number">
            {"02 · Listening"}
          </span>
          <h2>
            {"I asked other teachers."}
          </h2>
        </div>
        <div className="journey-prose">
          <p>
            {"I started a survey to understand what other teachers were experiencing. The first 26 responses came mostly from teachers at private CBSE schools."}
          </p>
          <div className="survey-grid">
            <div>
              <strong>
                {"19 of 26"}
              </strong>
              <p>
                {"Named portal data entry among their biggest time sinks."}
              </p>
            </div>
            <div>
              <strong>
                {"25 of 26"}
              </strong>
              <p>
                {"Said a phone tool that automated even one administrative task would help."}
              </p>
            </div>
            <div>
              <strong>
                {"19 of 26"}
              </strong>
              <p>
                {"Said the Holistic Progress Card had increased their workload."}
              </p>
            </div>
          </div>
          <p>
            {"Those responses helped me understand what to build."}
          </p>
          <p className="survey-scope">
            {"Source: my teacher survey, first 26 responses. These findings describe this small group of respondents."}
          </p>
        </div>
      </section>
      <section className="journey-chapter">
        <div>
          <span className="chapter-number">
            {"03 · The turning point"}
          </span>
          <h2>
            {"One question changed the plan."}
          </h2>
        </div>
        <div className="journey-prose">
          <blockquote className="founder-quote">
            {"“What about the final data entry we'd still have to do in the school portal?”"}
          </blockquote>
          <p>
            {"A teacher asked me this when I had narrowed Rahat to a tool that would take some administrative work off teachers."}
          </p>
          <p>
            {"She was right. If the teacher still had to repeat the work in another system, I had left part of the problem unsolved."}
          </p>
          <p>
            {"That question brought me back to the original idea: an operating system for the whole school."}
          </p>
        </div>
      </section>
      <section className="journey-chapter">
        <div>
          <span className="chapter-number">
            {"04 · Building"}
          </span>
          <h2>
            {"Rahat grew to include the whole school."}
          </h2>
        </div>
        <div className="journey-prose">
          <p>
            {"I’m now building Rahat as an AI-native operating system for Indian schools: one system designed to support teachers, school leaders, office staff and parents."} {/* brand-ai-allow: Founder-approved development positioning or no-training commitment. */}
          </p>
          <p>
            {"It is still in development. The aim is to reduce the work that falls between people and disconnected systems, while keeping people involved where their judgement is needed."}
          </p>
          <p>
            {"Rahat started with my mother’s evenings. Listening to other teachers helped me see how much of the school needed to work together to change them."}
          </p>
          <p className="founder-byline">
            {"Harsh Sahrawat"}
            <br />
            {"Founder, Rahat"}
          </p>
        </div>
      </section>
      <section className="next-page">
        <div>
          <h2>
            {"How we look after school information."}
          </h2>
          <p>
            {"Our commitments on school records."}
          </p>
        </div>
        <div className="actions">
          <Link className="text-link" href="/trust">
            {"Trust & data "}
            <span aria-hidden="true">
              <LinkArrow />
            </span>
          </Link>
          <button className="action hand-outline" type="button" data-waitlist="" aria-haspopup="dialog">
            <ButtonOutline />
            {"Join Waitlist"}
          </button>
        </div>
      </section>
    </main>
    </>
  );
}
