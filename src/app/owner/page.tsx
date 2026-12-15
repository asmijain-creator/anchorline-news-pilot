import EquityChart from "@/components/EquityChart";
import Shell from "@/components/Shell";
import { insights, loadDashboard } from "@/lib/dashboard";
import { pct, usd } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function Owner() {
  const d = await loadDashboard();
  const s = d.stats;
  const x = insights(d);
  const progress = Math.min(100, (s.completed / Math.max(1, s.target)) * 100);
  const verdict =
    s.completed === 0
      ? "The pilot has not completed any trades yet."
      : `${s.totalReturnPct >= 0 ? "Up" : "Down"} ${Math.abs(s.totalReturnPct).toFixed(2)}% overall after ${s.completed} completed trades, ${s.winRate.toFixed(0)}% of them profitable.`;

  return (
    <Shell active="owner" title="Owner summary" subtitle="How the pilot portfolio is doing overall" errors={d.errors}>
      <p style={{ fontSize: 18, margin: "8px 0 0" }}>{verdict}</p>
      <div className="tiles">
        <div className="tile">
          <div className="k">Portfolio value</div>
          <div className="v">{usd(s.equity)}</div>
          <div className={`d ${s.totalReturnPct >= 0 ? "pos" : "neg"}`}>
            {usd(s.equity - s.start)} ({pct(s.totalReturnPct)})
          </div>
        </div>
        <div className="tile">
          <div className="k">Today</div>
          <div className={`v ${s.dayReturnPct >= 0 ? "pos" : "neg"}`}>{pct(s.dayReturnPct)}</div>
          <div className="d">since yesterday&apos;s close</div>
        </div>
        <div className="tile">
          <div className="k">Trades completed</div>
          <div className="v">
            {s.completed} / {s.target}
          </div>
          <div className="bar" aria-label={`${progress.toFixed(0)}% of the trades the committee needs`}>
            <span style={{ width: `${progress}%` }} />
          </div>
        </div>
        <div className="tile">
          <div className="k">Best / worst trade</div>
          <div className="v" style={{ fontSize: 18 }}>
            {s.best ? `${s.best.symbol} ${pct(s.best.pnlPct)}` : "–"}
          </div>
          <div className="d">{s.worst ? `${s.worst.symbol} ${pct(s.worst.pnlPct)}` : "–"}</div>
        </div>
      </div>
      <section className="card">
        <h2>Portfolio value</h2>
        <EquityChart points={d.history} baseline={s.start} />
      </section>
      <div className="grid2">
        <section className="card">
          <h2>What if we had gone all in?</h2>
          {x.allIn ? (
            <>
              <p className="small" style={{ marginTop: -6 }}>
                Putting the whole {usd(s.start)} into a single idea, instead of at most {d.rules.maxPositionPct}% each, across the {x.allIn.count} trades so far:
              </p>
              <div className="tiles" style={{ margin: "10px 0 6px", gridTemplateColumns: "1fr 1fr" }}>
                <div className="tile" style={{ background: "var(--panel-hi)", boxShadow: "none" }}>
                  <div className="k">All in on the best idea ({x.allIn.best.symbol})</div>
                  <div className={`v ${x.allIn.bestUsd >= 0 ? "pos" : "neg"}`}>{usd(x.allIn.bestUsd)}</div>
                  <div className="d">{pct(x.allIn.best.pct)}, but nobody knows in advance which idea is best</div>
                </div>
                <div className="tile">
                  <div className="k">All in on the worst idea ({x.allIn.worst.symbol})</div>
                  <div className={`v ${x.allIn.worstUsd >= 0 ? "pos" : "neg"}`}>{usd(x.allIn.worstUsd)}</div>
                  <div className="d">With the {d.rules.maxPositionPct}% limit it cost {usd(x.allIn.worstActualUsd)} instead</div>
                </div>
              </div>
              <p className="small">
                Spreading the money is how the pilot avoids the committee&apos;s biggest fear: one bad decision wiping out the portfolio.
              </p>
            </>
          ) : (
            <p className="small">
              This comparison appears after the first trade. It will show what putting all {usd(s.start)} into the single best and the single worst idea
              would have done, against the {d.rules.maxPositionPct}% limit the pilot uses.
            </p>
          )}
        </section>
        <section className="card">
          <h2>Worst case today</h2>
          <div className="v" style={{ fontSize: 30, fontWeight: 600 }}>
            <span className={x.worstCaseUsd > 0 ? "neg" : ""}>{x.worstCaseUsd > 0 ? "-" : ""}{usd(x.worstCaseUsd)}</span> <span className="small">({x.worstCasePct.toFixed(2)}% of the portfolio)</span>
          </div>
          <p className="small">
            If every stock held right now fell to its {d.rules.stopLossPct}% stop-loss, this is the most the portfolio would lose. {usd(x.exposure)} is invested
            across {d.positions.length} {d.positions.length === 1 ? "stock" : "stocks"}; the rest sits in cash. A sudden overnight price gap can go past a
            stop-loss, so treat this as the normal worst case, not a guarantee.
          </p>
          <div className="bar" aria-label="Share of the portfolio invested">
            <span style={{ width: `${Math.min(100, (x.exposure / s.equity) * 100)}%` }} />
          </div>
          <div className="small" style={{ marginTop: 6 }}>
            {((x.exposure / s.equity) * 100).toFixed(0)}% invested · {((s.cash / s.equity) * 100).toFixed(0)}% cash
          </div>
        </section>
      </div>

      <section className="card">
        <h2>Safety rules being kept</h2>
        <ul>
          <li>No single stock above {d.rules.maxPositionPct}% of the portfolio (largest now: {d.positions.length ? `${Math.max(...d.positions.map((p) => (Number(p.market_value) / s.equity) * 100)).toFixed(1)}%` : "none held"}).</li>
          <li>At least {d.rules.minCashPct}% always in cash (now {((s.cash / s.equity) * 100).toFixed(0)}%).</li>
          <li>Every position sold within {d.rules.maxHoldDays} trading days, and every buy tied to a specific news event.</li>
        </ul>
      </section>
    </Shell>
  );
}
