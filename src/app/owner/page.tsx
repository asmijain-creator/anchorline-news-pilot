import EquityChart from "@/components/EquityChart";
import Shell from "@/components/Shell";
import { loadDashboard } from "@/lib/dashboard";
import { pct, usd } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function Owner() {
  const d = await loadDashboard();
  const s = d.stats;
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
