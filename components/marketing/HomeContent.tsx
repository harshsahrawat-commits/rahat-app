// Approved public copy and artwork, rendered on the server for accessible first paint.
import LinkArrow from "./LinkArrow";
import ButtonOutline from "./ButtonOutline";
import StatisticsSource from "./StatisticsSource";
import SceneDrawing, { FULL_WIDTH } from "./SceneDrawing";
import Link from "next/link";

export default function HomeContent() {
  return (
    <>
    <main id="main">
      <section className="hero" aria-labelledby="opening">
        <h1 id="opening">
          {"Schools are now teaching AI. Yet they still run on "} {/* brand-ai-allow: Founder-approved development positioning or no-training commitment. */}
          <span className="emphasis">
            {"broken old software"}
          </span>
          {" and are drowning in paperwork."}
        </h1>
        <figure className="hero-art scene-frame">
          <SceneDrawing name="home" sizes={FULL_WIDTH} />
          <svg className="school-scene" id="school-scene" viewBox="0 0 2048 879" width="3840" height="1648" role="img" aria-labelledby="scene-title scene-description" data-animated="false">
            <title id="scene-title">Teaching AI, working through paperwork</title> {/* brand-ai-allow: The illustration depicts a school lesson, not an unbuilt product feature. */}
            <desc id="scene-description">
              {"A teacher explains text prediction to three children. A separate wall divides the classroom from a clerk working through registers. Rain falls outside the windows and two plants sway gently. Everyone stands on a lightly drawn tiled floor."}
            </desc>
            <defs>
              <clipPath id="window-panes">
                <path d="M24 99L81 117V198L24 188Z M103 124L143 138V209L103 199Z M24 211L81 225V325L24 332Z M103 228L143 238V322L103 328Z M24 351L81 346V460L24 474Z M103 346L143 343V446L103 457Z M1947 114L1987 103V190L1947 199Z M2011 98L2048 86V182L2011 188Z M1947 221L1987 213V322L1980 322V248L1947 244Z M2011 209L2048 202V321L2011 323Z M2011 346L2048 351V453L2011 444Z">
                </path>
              </clipPath>
              <pattern id="rain-lines" patternUnits="userSpaceOnUse" width="82" height="116" patternTransform="skewX(-11.3099)">
                <path className="scene-rain" d="M19 12V28 M62 67V80">
                </path>
              </pattern>
            </defs>
            <g clipPath="url(#window-panes)" aria-hidden="true">
              <g className="rain-far">
                <g className="rain-fall">
                  <rect x="-150" y="-150" width="2400" height="1200" fill="url(#rain-lines)">
                  </rect>
                </g>
              </g>
              <g className="rain-near" transform="translate(24 -31)">
                <g className="rain-fall">
                  <rect x="-150" y="-150" width="2400" height="1200" fill="url(#rain-lines)">
                  </rect>
                </g>
              </g>
            </g>
            <g transform="translate(166 444)" aria-hidden="true">
              <g className="plant-sway">
                <image href="/marketing/plant-left.webp" x="-82.5" y="-132" width="155" height="155">
                </image>
              </g>
            </g>
            <g transform="translate(1855 202)" aria-hidden="true">
              <g className="plant-sway plant-right">
                <image href="/marketing/plant-right.webp" x="-93" y="-161" width="176" height="176">
                </image>
              </g>
            </g>
          </svg>
        </figure>
      </section>
      <section className="school-numbers" id="school-numbers" aria-labelledby="numbers-heading">
        <h2 id="numbers-heading">
          {"India’s schools, in numbers."}
        </h2>
        <dl className="national-figures">
          <div className="national-figure">
            <dt>
              {"Students enrolled"}
            </dt>
            <dd>
              {"24.69 "}
              <span>
                {"crore"}
              </span>
            </dd>
          </div>
          <div className="national-figure">
            <dt>
              {"Teachers"}
            </dt>
            <dd>
              {"1.01 "}
              <span>
                {"crore"}
              </span>
            </dd>
          </div>
          <div className="national-figure">
            <dt>
              {"Non-teaching staff"}
            </dt>
            <dd>
              {"7.19 "}
              <span>
                {"lakh"}
              </span>
            </dd>
          </div>
        </dl>
        <div className="statistics-ratio">
          <strong className="ratio-value" aria-label="One to fourteen">
            {"1:14"}
          </strong>
          <p className="ratio-explanation">
            {"Roughly one non-teaching staff member for "}
            <span className="ratio-emphasis">
              {"every 14 teachers"}
            </span>
            {" across India."}
          </p>
        </div>
        <p className="statistics-source">
          {"UDISE+ 2024–25 · Ministry of Education"}
        </p>
        <div className="statistics-tools">
          <button id="statistics-source-button" className="text-link" type="button" aria-haspopup="dialog">
            {"View source"}
          </button>
        </div>
      </section>
      <section className="change" aria-labelledby="rahat-heading">
        <div className="change-note">
          <h2 className="introduction" id="rahat-heading">
            {"Introducing "}
            <strong>
              {"Rahat"}
            </strong>
            {", "}
            <span>
              {"an AI-native operating system for your school to run on."} {/* brand-ai-allow: Founder-approved development positioning or no-training commitment. */}
            </span>
          </h2>
          <p className="development">
            {"Currently in development."}
          </p>
          <div className="actions">
            <button className="action hand-outline" type="button" data-waitlist="" aria-haspopup="dialog">
              <ButtonOutline />
              {"Join Waitlist"}
            </button>
            <Link className="text-link" href="/meet-rahat">
              {"Meet Rahat "}
              <span className="arrow" aria-hidden="true">
                <LinkArrow />
              </span>
            </Link>
          </div>
        </div>
      </section>
    </main>
    <StatisticsSource />
    </>
  );
}
