import EquityChart from "@/components/EquityChart";
import Shell from "@/components/Shell";
import { RubricBreakdown, RubricCard } from "@/components/Rubric";
import { loadDashboard } from "@/lib/dashboard";
import { pct, rulesList, usd } from "@/lib/format";
import { fmtIST, nyDate } from "@/lib/time";

export const dynamic = "force-dynamic";

const statusLabel: Record<string, string> = {
  planned: "planned for open",
  pending_buy: "buying",
  open: "open",
  pending_sell: "selling",
  closed: "closed",
  cancelled: "not placed",
};

export default async function Karthik() {
  const d = await loadDashboard();
  const s = d.stats;
  const posBySym = Object.fromEntries(d.positions.map((p) => [p.symbol, p]));
  const totalCost = d.costs.reduce((a, c) => a + c.usd, 0);
  const lastRun = d.runs[0];
  // Workload the system took over from the analyst (2 hours of reading before every US open).
  let headlinesSeen = 0;
  let headlinesJudged = 0;
  for (const run of d.runs)
    for (const n of run.notes) {
      const m = n.match(/News scan[^:]*: (\d+) new items, (\d+) analysed/);
      if (m) {
        headlinesSeen += Number(m[1]);
        headlinesJudged += Number(m[2]);
      }
    }
  const daysRun = new Set(d.runs.map((run) => nyDate(new Date(run.at))).filter((x) => x >= d.pilot.start && x <= d.pilot.end)).size;
  const tradesPlaced = d.trades.filter((t) => t.buyOrderId).length;
  const aiCalls = d.costs.reduce((a, c) => a + c.calls, 0);

  return (
    <Shell active="karthik" title="Investment head" subtitle={`Full picture · last system run ${lastRun ? fmtIST(lastRun.at) : "not yet"}`} errors={d.errors}>
      <div className="tiles">
        <div className="tile">
          <div className="k">Portfolio value</div>
          <div className="v">{usd(s.equity)}</div>
          <div className={`d ${s.totalReturnPct >= 0 ? "pos" : "neg"}`}>
            {pct(s.totalReturnPct)} since start · {pct(s.dayReturnPct)} today
          </div>
        </div>
        <div className="tile">
          <div className="k">Cash</div>
          <div className="v">{usd(s.cash)}</div>
          <div className="d">{((s.cash / s.equity) * 100).toFixed(0)}% of portfolio (min {d.rules.minCashPct}%)</div>
        </div>
        <div className="tile">
          <div className="k">Completed trades</div>
          <div className="v">
            {s.completed} / {s.target}
          </div>
          <div className="d">
            {s.wins} winners ({s.winRate.toFixed(0)}%) · {s.open} open
          </div>
        </div>
        <div className="tile">
          <div className="k">Realised / unrealised</div>
          <div className="v">{usd(s.realized)}</div>
          <div className="d">{usd(s.unrealized)} unrealised</div>
        </div>
        <div className="tile">
          <div className="k">AI running cost</div>
          <div className="v">{usd(totalCost, 3)}</div>
          <div className="d">Gemini, total; hosting $0</div>
        </div>
      </div>

      <section className="card">
        <h2>What the system does instead of the analyst</h2>
        <div className="rules-grid" style={{ margin: 0 }}>
          <div className="rule">
            <div className="k">Headlines read</div>
            <div className="v">{headlinesSeen.toLocaleString("en-US")}</div>
            <div className="d">{headlinesJudged.toLocaleString("en-US")} judged in depth by the AI</div>
          </div>
          <div className="rule">
            <div className="k">Analyst hours saved</div>
            <div className="v">{daysRun * 2} h</div>
            <div className="d">2 hours of reading before each US open × {daysRun} pilot {daysRun === 1 ? "day" : "days"} run</div>
          </div>
          <div className="rule">
            <div className="k">AI cost per trade placed</div>
            <div className="v">{tradesPlaced ? usd(totalCost / tradesPlaced, 3) : "–"}</div>
            <div className="d">{usd(totalCost, 3)} over {aiCalls} AI calls · {tradesPlaced} trades placed</div>
          </div>
          <div className="rule">
            <div className="k">AI cost per pilot day</div>
            <div className="v">{daysRun ? usd(totalCost / daysRun, 3) : "–"}</div>
            <div className="d">Hosting, data and email are on free plans: $0</div>
          </div>
        </div>
      </section>

      <section className="card">
        <h2>Portfolio value</h2>
        <EquityChart points={d.history} baseline={s.start} />
      </section>

      <section className="card">
        <h2>Every trade and its reason</h2>
        <table>
          <thead>
            <tr>
              <th>Status</th>
              <th>Stock</th>
              <th>Why (news it came from)</th>
              <th className="num">Size</th>
              <th className="num">Entry → exit</th>
              <th className="num">Result</th>
              <th>Exit / learning</th>
            </tr>
          </thead>
          <tbody>
            {d.trades.length === 0 && (
              <tr>
                <td colSpan={7} className="small">
                  No trades yet. The system starts trading on {d.pilot.start}.
                </td>
              </tr>
            )}
            {d.trades.map((t) => {
              const p = posBySym[t.symbol];
              const live = t.status === "open" && p ? Number(p.unrealized_plpc) * 100 : undefined;
              const res = t.pnlPct ?? live;
              return (
                <tr key={t.id}>
                  <td>
                    <span className={`pill ${t.status}`}>{statusLabel[t.status]}</span>
                    <div className="small">{fmtIST(t.openedAt ?? t.createdAt)}</div>
                  </td>
                  <td>
                    <b>{t.symbol}</b>
                    <div className="small">{t.eventType}</div>
                  </td>
                  <td className="reason">
                    {t.reason}
                    <div className="small">
                      <a href={t.news.url} target="_blank" rel="noreferrer">
                        {t.news.headline}
                      </a>{" "}
                      · {t.news.source}
                      {!t.rubric && <> · confidence {(t.confidence * 100).toFixed(0)}% × trust {t.trustAtEntry.toFixed(2)} = {(t.adjustedScore * 100).toFixed(0)}%</>}
                    </div>
                    <RubricBreakdown scores={t.rubric} total={t.confidence} trust={t.trustAtEntry} adjusted={t.adjustedScore} />
                    <div className="small">Risk: {t.risk}</div>
                    {t.cancelReason && <div className="small">Not placed: {t.cancelReason}</div>}
                  </td>
                  <td className="num">
                    {t.qty} sh
                    <div className="small">{t.plannedPct ? `${t.plannedPct}%` : ""}</div>
                  </td>
                  <td className="num">
                    {usd(t.entryPrice ?? t.refPrice, 2)}
                    {t.exitPrice ? ` → ${usd(t.exitPrice, 2)}` : ""}
                  </td>
                  <td className={`num ${res === undefined ? "" : res >= 0 ? "pos" : "neg"}`}>
                    {res === undefined ? "–" : pct(res)}
                    {t.pnl !== undefined && <div className="small">{usd(t.pnl)}</div>}
                  </td>
                  <td className="small" style={{ maxWidth: 260 }}>
                    {t.exitReason}
                    {t.lesson && <div>{t.lesson}</div>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <div className="grid2">
        <section className="card">
          <h2>Source trust (learned from closed trades)</h2>
          <p className="small">Every source starts at 0.50. Wins raise it, losses lower it, and a trade&apos;s confidence is multiplied by 0.6–1.4 depending on trust.</p>
          <table>
            <thead>
              <tr>
                <th>Source</th>
                <th className="num">Trust</th>
                <th className="num">W / L</th>
                <th className="num">Avg return</th>
              </tr>
            </thead>
            <tbody>
              {d.trust.length === 0 && (
                <tr>
                  <td colSpan={4} className="small">
                    No closed trades yet; all sources at 0.50.
                  </td>
                </tr>
              )}
              {d.trust.map((t) => (
                <tr key={t.source}>
                  <td>{t.source}</td>
                  <td className="num">{t.score.toFixed(2)}</td>
                  <td className="num">
                    {t.wins} / {t.losses}
                  </td>
                  <td className="num">{pct(t.trades ? t.sumReturnPct / t.trades : 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="card">
          <h2>Running cost per day</h2>
          <table>
            <thead>
              <tr>
                <th>Date (US)</th>
                <th className="num">AI calls</th>
                <th className="num">Tokens in / out</th>
                <th className="num">AI cost</th>
                <th className="num">Infra</th>
              </tr>
            </thead>
            <tbody>
              {d.costs.length === 0 && (
                <tr>
                  <td colSpan={5} className="small">
                    No AI calls yet.
                  </td>
                </tr>
              )}
              {d.costs.map((c) => (
                <tr key={c.date}>
                  <td>{c.date}</td>
                  <td className="num">{c.calls}</td>
                  <td className="num">
                    {c.inputTokens.toLocaleString()} / {c.outputTokens.toLocaleString()}
                  </td>
                  <td className="num">{usd(c.usd, 4)}</td>
                  <td className="num">$0</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="small">AI cost uses Gemini paid-tier list prices (if the free tier is used the real bill is $0). Vercel, Upstash, GitHub Actions, Alpaca and news feeds are on free tiers.</p>
        </section>
      </div>

      <div className="grid2">
        <section className="card">
          <h2>Conditions in effect</h2>
          <table>
            <tbody>
              {rulesList(d.rules).map(([k, v]) => (
                <tr key={k}>
                  <td className="small">{k}</td>
                  <td>{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h2 style={{ marginTop: 16 }}>Changes received by email</h2>
          {d.ruleChanges.length === 0 && <p className="small">None yet.</p>}
          <ul>
            {d.ruleChanges.map((c) => (
              <li key={c.at}>
                <span className="small">{fmtIST(c.at)}</span> “{c.subject}”: {c.changes.join("; ")}
              </li>
            ))}
          </ul>
        </section>

        <section className="card">
          <h2>Email log</h2>
          <table>
            <tbody>
              {d.emails.length === 0 && (
                <tr>
                  <td className="small">No emails yet.</td>
                </tr>
              )}
              {d.emails.slice(0, 30).map((e, i) => (
                <tr key={i}>
                  <td className="small" style={{ whiteSpace: "nowrap" }}>
                    {e.direction === "in" ? "⬇ in" : "⬆ out"}
                    <br />
                    {fmtIST(e.at)}
                  </td>
                  <td>
                    <b>{e.subject}</b> <span className="pill closed">{e.category}</span>
                    <div className="small">{e.summary}</div>
                    {e.applied && <div className="small">Applied: {e.applied}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>

      <RubricCard bar={d.rules.minConfidence} />

      <section className="card">
        <h2>Ideas considered and skipped</h2>
        <p className="small">A trade without a good reason is worse than no trade. These were looked at and rejected.</p>
        <table>
          <thead>
            <tr>
              <th>When</th>
              <th>Stock</th>
              <th className="num">Score</th>
              <th>Why not</th>
            </tr>
          </thead>
          <tbody>
            {d.decisions.filter((x) => x.action === "skip").length === 0 && (
              <tr>
                <td colSpan={4} className="small">
                  Nothing yet.
                </td>
              </tr>
            )}
            {d.decisions
              .filter((x) => x.action === "skip")
              .slice(0, 60)
              .map((x, i) => (
                <tr key={i}>
                  <td className="small">{fmtIST(x.at)}</td>
                  <td>
                    <b>{x.symbol}</b>
                  </td>
                  <td className="num">{x.adjustedScore !== undefined ? (x.adjustedScore * 100).toFixed(0) + "%" : ""}</td>
                  <td className="reason">
                    {x.reason}
                    <RubricBreakdown scores={x.rubric} total={x.confidence} />
                    <div className="small">
                      <a href={x.url} target="_blank" rel="noreferrer">
                        {x.headline}
                      </a>{" "}
                      · {x.source}
                    </div>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </section>

      <section className="card">
        <h2>System runs</h2>
        <table>
          <tbody>
            {d.runs.slice(0, 25).map((r) => (
              <tr key={r.at}>
                <td className="small" style={{ whiteSpace: "nowrap" }}>
                  {fmtIST(r.at)}
                  <br />
                  market {r.marketOpen ? "open" : "closed"}
                </td>
                <td className="small">
                  {r.error && <div className="neg">Error: {r.error}</div>}
                  {r.notes.join(" · ") || "Nothing to do"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </Shell>
  );
}
