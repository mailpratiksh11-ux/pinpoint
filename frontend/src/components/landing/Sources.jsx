import { ago } from "../../format.js";

export default function Sources({ summary }) {
  const updated = summary
    ? `Last read ${ago(Date.parse(summary.generatedAt))}. Each company's board is read again, and closed roles drop off.`
    : "Each company's board is read again, and closed roles drop off.";

  return (
    <section className="band sources" id="sources">
      <div className="wrap section-grid">
        <div className="section-head">
          <p className="eyebrow">04 / Sources</p>
          <h2>Read from the source</h2>
          <p className="section-lede">
            Pinpoint reads companies' own job boards on Greenhouse, Lever, Ashby, SmartRecruiters, Workable, Recruitee
            and Breezy, plus job boards like Naukri, Indeed, Foundit, Instahyre, Shine, Hirist and LinkedIn. Every job
            links back to its source, so you apply directly.
          </p>
        </div>

        <dl className="facts">
          <div>
            <dt>
              <span className="fact-index">01</span>Updated every hour
            </dt>
            <dd id="updated">{updated}</dd>
          </div>
          <div>
            <dt>
              <span className="fact-index">02</span>Nothing to sign up for
            </dt>
            <dd>No account, no resume upload. Saved jobs stay in your browser.</dd>
          </div>
          <div>
            <dt>
              <span className="fact-index">03</span>Honest about estimates
            </dt>
            <dd>
              Experience guessed from a title is marked "est.", and a pin placed in a city area rather than at an office
              has a dashed edge.
            </dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
