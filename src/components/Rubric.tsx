import { RUBRIC, Scores } from "@/lib/rubric";

/** Compact per-criterion breakdown: five small 0-5 meters with labels, plus how the total was reached. */
export function RubricBreakdown({ scores, total, trust, adjusted }: { scores?: Partial<Scores>; total: number; trust?: number; adjusted?: number }) {
  if (!scores) return null;
  return (
    <div className="rubric" aria-label="Rubric breakdown">
      {RUBRIC.map((c) => {
        const v = scores[c.key] ?? 0;
        return (
          <div key={c.key} className="rb" title={`${c.label}: ${v}/5 (weight ${c.weight}%)`}>
            <span className="rl">{c.label}</span>
            <span className="meter" aria-hidden>
              {[1, 2, 3, 4, 5].map((i) => (
                <i key={i} className={i <= v ? "on" : ""} />
              ))}
            </span>
            <span className="rv">{v}/5</span>
          </div>
        );
      })}
      <div className="rt">
        Rubric {Math.round(total * 100)}%
        {trust !== undefined && adjusted !== undefined && (
          <>
            {" "}× trust {(0.6 + 0.8 * trust).toFixed(2)} = <b>{Math.round(adjusted * 100)}%</b>
          </>
        )}
      </div>
    </div>
  );
}

/** The scoring method itself, written out so anyone can check a score by hand. */
export function RubricCard({ bar }: { bar: number }) {
  return (
    <section className="card">
      <h2>How headlines are scored</h2>
      <p className="small" style={{ marginTop: -6 }}>
        Each promising headline gets 0-5 on five criteria. The AI scores four of them against the written anchors below; freshness is measured from the publish
        time. The total is the weighted sum, multiplied by how far the news source has earned trust (0.6× to 1.4×). A trade needs a total of at least{" "}
        {Math.round(bar * 100)}%, at least 3/5 on materiality and on concrete fact, and no dealbreaker (bad news, share dilution, old news, wrong ticker, or
        promotion).
      </p>
      <table>
        <thead>
          <tr>
            <th>Criterion</th>
            <th className="num">Weight</th>
            <th>0 means</th>
            <th>3 means</th>
            <th>5 means</th>
            <th>Scored by</th>
          </tr>
        </thead>
        <tbody>
          {RUBRIC.map((c) => (
            <tr key={c.key}>
              <td>
                <b>{c.label}</b>
                <div className="small">{c.question}</div>
                {c.mustHave !== undefined && <div className="small" style={{ color: "var(--amber)" }}>Must be at least {c.mustHave}/5</div>}
              </td>
              <td className="num">{c.weight}%</td>
              <td className="small">{c.anchors[0]}</td>
              <td className="small">{c.anchors[1]}</td>
              <td className="small">{c.anchors[2]}</td>
              <td className="small">{c.scoredBy === "AI" ? "AI" : "System clock"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
