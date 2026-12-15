import Shell from "@/components/Shell";
import { RubricBreakdown } from "@/components/Rubric";
import { loadDashboard } from "@/lib/dashboard";
import { pct, usd } from "@/lib/format";
import { fmtIST, nyDate, tradingDaysInclusive } from "@/lib/time";

export const dynamic = "force-dynamic";

function Check({ ok, label }: { ok: boolean | null; label: string }) {
  const color = ok === null ? "var(--muted)" : ok ? "var(--good)" : "var(--bad)";
  return (
    <span style={{ color, whiteSpace: "nowrap", fontWeight: 500 }} title={label}>
      {ok === null ? "○" : ok ? "✓" : "✗"} {label}
    </span>
  );
}

export default async function Audit() {
  const d = await loadDashboard();
  const s = d.stats;
  const r = d.rules;
  const today = nyDate();
  const placed = d.trades.filter((t) => t.buyOrderId);
  const rows = placed.map((t) => {
    const end = t.closedDate ?? (t.status === "open" || t.status === "pending_sell" ? today : t.openedDate);
    const held = t.openedDate && end ? tradingDaysInclusive(t.openedDate, end) : 0;
    const holdOk = t.openedDate ? held <= r.maxHoldDays : null;
    const sizeOk = t.plannedPct ? t.plannedPct <= r.maxPositionPct : null;
    const linkOk = Boolean(t.news.url && /^https?:\/\//.test(t.news.url));
    const reasonOk = t.reason.trim().length > 20;
    return { t, held, holdOk, sizeOk, linkOk, reasonOk };
  });
  const largest = d.positions.length ? Math.max(...d.positions.map((p) => (Number(p.market_value) / s.equity) * 100)) : 0;
  const cashPct = (s.cash / s.equity) * 100;
  const all = (k: "holdOk" | "sizeOk" | "linkOk" | "reasonOk") => rows.every((x) => x[k] !== false);

  return (
    <Shell
      active="audit"
      title="Audit trail"
      subtitle="Every order in the Alpaca paper account, matched to the news, reason and rule checks behind it"
      errors={d.errors}
    >
      <div className="rules-grid" style={{ marginTop: 6 }}>
        <div className="rule">
          <div className="k">Orders placed</div>
          <div className="v">{placed.length}</div>
          <div className="d">{s.completed} completed round trips · {s.open} open</div>
        </div>
        <div className="rule">
          <div className="k">Every trade has a reason and a working link</div>
          <div className="v">{all("linkOk") && all("reasonOk") ? "Yes" : "Check"}</div>
          <div className="d">Links are tested before each buy</div>
        </div>
        <div className="rule">
          <div className="k">Largest position now</div>
          <div className="v">{largest ? `${largest.toFixed(1)}%` : "–"}</div>
          <div className="d">Limit {r.maxPositionPct}% · cash {cashPct.toFixed(0)}% (min {r.minCashPct}%)</div>
        </div>
        <div className="rule">
          <div className="k">All sold within {r.maxHoldDays} trading days</div>
          <div className="v">{all("holdOk") ? "Yes" : "Check"}</div>
          <div className="d">Entry day counts as day 1</div>
        </div>
      </div>

      <section className="card">
        <h2>Order-by-order record</h2>
        <table>
          <thead>
            <tr>
              <th>Stock</th>
              <th>Alpaca orders</th>
              <th>News it came from · reason</th>
              <th className="num">Size</th>
              <th>Bought → sold</th>
              <th className="num">Days held</th>
              <th className="num">Result</th>
              <th>Rule checks</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={8} className="small">
                  No orders yet. Each order appears here as soon as it is placed.
                </td>
              </tr>
            )}
            {rows.map(({ t, held, holdOk, sizeOk, linkOk, reasonOk }) => (
              <tr key={t.id}>
                <td>
                  <b>{t.symbol}</b>
                  <div className="small">{t.status.replace("_", " ")}</div>
                </td>
                <td className="small" style={{ fontFamily: "ui-monospace, monospace", fontSize: 11 }}>
                  <div>buy {t.buyOrderId?.slice(0, 8)}…</div>
                  {t.sellOrderId && <div>sell {t.sellOrderId.slice(0, 8)}…</div>}
                  <div title={t.id}>ref {t.id}</div>
                </td>
                <td className="reason">
                  <a href={t.news.url} target="_blank" rel="noreferrer">
                    {t.news.headline}
                  </a>
                  <div className="small">
                    {t.news.source} · published {fmtIST(t.news.publishedAt)}
                  </div>
                  <div className="small" style={{ marginTop: 4, color: "var(--ink-2)" }}>
                    {t.reason}
                  </div>
                  <RubricBreakdown scores={t.rubric} total={t.confidence} trust={t.trustAtEntry} adjusted={t.adjustedScore} />
                </td>
                <td className="num">
                  {t.qty} sh
                  <div className="small">{t.plannedPct ? `${t.plannedPct}%` : ""}</div>
                </td>
                <td className="small">
                  {t.openedAt ? fmtIST(t.openedAt) : "–"} at {usd(t.entryPrice, 2)}
                  <br />
                  {t.closedAt ? `${fmtIST(t.closedAt)} at ${usd(t.exitPrice, 2)}` : "still held"}
                  {t.exitReason && <div>{t.exitReason}</div>}
                </td>
                <td className="num">
                  {held || "–"} / {r.maxHoldDays}
                </td>
                <td className={`num ${t.pnlPct === undefined ? "" : t.pnlPct >= 0 ? "pos" : "neg"}`}>
                  {t.pnlPct === undefined ? "–" : pct(t.pnlPct)}
                  <div className="small">{t.pnl === undefined ? "" : usd(t.pnl, 2)}</div>
                </td>
                <td style={{ display: "grid", gap: 2, fontSize: 12 }}>
                  <Check ok={reasonOk} label="Reason" />
                  <Check ok={linkOk} label="News link" />
                  <Check ok={sizeOk} label={`≤ ${r.maxPositionPct}%`} />
                  <Check ok={holdOk} label={`≤ ${r.maxHoldDays} days`} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="small" style={{ marginTop: 12 }}>
          Order IDs match the Alpaca paper account&apos;s order history; each order&apos;s client order ID is the reference shown here. Days are US trading days,
          with the buy day counted as day 1.
        </p>
      </section>
    </Shell>
  );
}
