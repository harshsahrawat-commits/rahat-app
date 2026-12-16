// Approved public copy and artwork, rendered on the server for accessible first paint.
import LinkArrow from "./LinkArrow";
import ButtonOutline from "./ButtonOutline";
import Link from "next/link";
import SchoolOutcomes from "./SchoolOutcomes";
import SceneDrawing, { PANORAMA_WIDTH } from "./SceneDrawing";

export default function MeetContent() {
  return (
    <>
    <main id="main" className="inner-page">
      <section className="scene-hero scene-meet">
        <div className="scene-hero-copy">
          <p className="page-eyebrow">
            {"Meet Rahat"}
          </p>
          <h1>
            {"One system for the whole school."}
          </h1>
          <p className="lead">
            {"We’re building one place for schoolwork, communication and administration, so teachers, office staff and families can stay in step."}
          </p>
          <div className="scene-meta">
            <p className="status-label">
              {"In development"}
            </p>
          </div>
        </div>
        <div className="scene-frame">
          <SceneDrawing name="meet" sizes={PANORAMA_WIDTH} />
          <svg className="panorama" id="meet-scene" data-ambient-scene="" data-animated="false" viewBox="0 0 2048 879" width="3840" height="1648" role="img" aria-labelledby="meet-scene-title meet-scene-desc">
            <title id="meet-scene-title">
              {"One connected school day"}
            </title>
            <desc id="meet-scene-desc">
              {"A school courtyard stretches across the page. Children arrive at classrooms, foliage stirs and a few leaves drift from the tree."}
            </desc>
            <defs>
              <clipPath id="meet-leafy-top">
                <path d="M15 435Q45 291 190 253Q276 151 407 218Q600 214 671 379L649 443Q480 477 323 465Q159 517 15 435Z">
                </path>
              </clipPath>
              <filter id="meet-rustle" filterUnits="userSpaceOnUse" x="0" y="150" width="720" height="430">
                <feTurbulence type="fractalNoise" baseFrequency=".018 .025" numOctaves="2" seed="8" result="wind">
                </feTurbulence>
                <feDisplacementMap in="SourceGraphic" in2="wind" scale="0" xChannelSelector="R" yChannelSelector="G">
                  <animate begin="indefinite" attributeName="scale" values="0;3;0;2;0" dur="9s" repeatCount="indefinite">
                  </animate>
                </feDisplacementMap>
              </filter>
            </defs>
            <g clipPath="url(#meet-leafy-top)" aria-hidden="true">
              {/* A second copy of the drawing, for the rustle. It has no address until the scene first moves: then
                  AmbientMotion gives it the copy the browser chose for the drawing underneath, so it is downloaded once. */}
              <image data-drawing-copy="" width="2048" height="879" filter="url(#meet-rustle)">
              </image>
            </g>
            <g aria-hidden="true" fill="#b88935" stroke="#723941" strokeWidth="1.2">
              <g transform="translate(613 409)">
                <g className="ambient-part drifting-leaf">
                  <path d="M0 0Q16-8 20 0Q12 12 0 0Z">
                  </path>
                  <path d="M1 1L17 1" fill="none">
                  </path>
                </g>
              </g>
              <g transform="translate(174 428)">
                <g className="ambient-part drifting-leaf leaf-later">
                  <path d="M0 0Q14-7 18 0Q10 10 0 0Z">
                  </path>
                </g>
              </g>
            </g>
          </svg>
        </div>
      </section>
      <SchoolOutcomes />
      <section className="page-section" id="school-benefits">
        <div className="section-heading">
          <h2>
            {"Less chasing. More time for school."}
          </h2>
          <p>
            {"Rahat is being built to make everyday work easier for the people who keep a school running."}
          </p>
        </div>
        <div className="principle-grid">
          <article className="principle">
            <span className="chapter-number">
              {"01"}
            </span>
            <h3>
              {"Find what you need."}
            </h3>
            <p>
              {"Bring schoolwork and records into one place, so staff spend less time searching through files and messages."}
            </p>
          </article>
          <article className="principle">
            <span className="chapter-number">
              {"02"}
            </span>
            <h3>
              {"Know what needs attention."}
            </h3>
            <p>
              {"See missing information, pending work and follow-ups clearly, without asking everyone for an update."}
            </p>
          </article>
          <article className="principle">
            <span className="chapter-number">
              {"03"}
            </span>
            <h3>
              {"Keep people in charge."}
            </h3>
            <p>
              {"Teachers and office staff review important information before it is shared or acted on."}
            </p>
          </article>
        </div>
      </section>
      <section className="next-page">
        <div>
          <h2>
            {"Why we’re building Rahat."}
          </h2>
          <p>
            {"A teacher’s evenings started this journey."}
          </p>
        </div>
        <div className="actions">
          <Link className="text-link" href="/our-journey">
            {"Read our journey "}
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
