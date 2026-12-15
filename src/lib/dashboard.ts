// Loads everything the dashboards show. Works (with blanks) even before setup is complete.
import { alpaca, Account, Position } from "./alpaca";
import { env, DEFAULT_RULES } from "./config";
import { db } from "./db";
import { trustScore } from "./trust";

export const FAMILIES: { id: string; name: string; share: number }[] = (() => {
  try {
    if (process.env.FAMILY_SHARES) return JSON.parse(process.env.FAMILY_SHARES);
  } catch {
    /* fall through to the illustrative split */
  }
  const shares = [12, 10, 9, 8, 8, 7, 7, 7, 6, 6, 6, 5, 5, 4]; // % of the portfolio, sums to 100
  return shares.map((s, i) => ({ id: String(i + 1).padStart(2, "0"), name: `Family ${i + 1}`, share: s }));
})();

export interface Point {
  t: number;
  v: number;
}

export async function loadDashboard() {
  const errors: string[] = [];
  let account: Account | null = null;
  let positions: Position[] = [];
  let history: Point[] = [];
  try {
    [account, positions] = await Promise.all([alpaca.account(), alpaca.positions()]);
  } catch (e) {
    errors.push(`Broker data unavailable: ${String(e).slice(0, 120)}`);
  }
  try {
    // Intraday timeframes are only allowed for periods up to 30 days; the pilot fits in one week.
    const h = await alpaca.portfolioHistory("1W", "15Min");
    history = h.timestamp
      .map((t, i) => ({ t: t * 1000, v: h.equity[i] ?? NaN }))
      .filter((p) => Number.isFinite(p.v) && p.v > 0 && p.t >= new Date(env.pilotStart).getTime() - 3 * 864e5);
  } catch {
    // Chart falls back to start and current value below.
  }
  const [trades, decisions, costs, trust, rules, ruleChanges, emails, runs] = await Promise.all([
    db.trades(),
    db.decisions(),
    db.costs(),
    db.trust(),
    db.rules().catch(() => DEFAULT_RULES),
    db.ruleChanges(),
    db.emails(),
    db.runs(),
  ]).catch((e) => {
    errors.push(`Storage unavailable: ${String(e).slice(0, 120)}`);
    return [[], [], {}, {}, DEFAULT_RULES, [], [], []] as const;
  });

  const equity = account ? Number(account.equity) : env.startingCapital;
  const cash = account ? Number(account.cash) : env.startingCapital;
  const closed = trades.filter((t) => t.status === "closed");
  const realized = closed.reduce((s, t) => s + (t.pnl ?? 0), 0);
  const unrealized = positions.reduce((s, p) => s + Number(p.unrealized_pl), 0);
  const wins = closed.filter((t) => (t.pnl ?? 0) > 0).length;
  if (history.length && account) history.push({ t: Date.now(), v: equity });
  if (history.length < 2) history = [{ t: Date.now() - 864e5, v: env.startingCapital }, { t: Date.now(), v: equity }];

  return {
    errors,
    account,
    positions,
    history,
    trades: [...trades].reverse(),
    decisions: [...decisions].reverse(),
    costs: Object.values(costs).sort((a, b) => b.date.localeCompare(a.date)),
    trust: Object.values(trust)
      .map((t) => ({ ...t, score: trustScore(t) }))
      .sort((a, b) => b.score - a.score),
    rules,
    ruleChanges: [...ruleChanges].reverse(),
    emails: [...emails].reverse(),
    runs: [...runs].reverse(),
    stats: {
      equity,
      cash,
      start: env.startingCapital,
      totalReturnPct: ((equity - env.startingCapital) / env.startingCapital) * 100,
      dayReturnPct: account && Number(account.last_equity) ? ((equity - Number(account.last_equity)) / Number(account.last_equity)) * 100 : 0,
      completed: closed.length,
      target: rules.targetCompletedTrades,
      open: positions.length,
      wins,
      winRate: closed.length ? (wins / closed.length) * 100 : 0,
      realized,
      unrealized,
      best: [...closed].sort((a, b) => (b.pnlPct ?? 0) - (a.pnlPct ?? 0))[0],
      worst: [...closed].sort((a, b) => (a.pnlPct ?? 0) - (b.pnlPct ?? 0))[0],
    },
    pilot: { start: env.pilotStart, end: env.pilotEnd },
  };
}

export type DashboardData = Awaited<ReturnType<typeof loadDashboard>>;

/** Extra views built from the loaded data: worst case, the owner's all-in alternative, and running stats. */
export function insights(d: DashboardData) {
  const s = d.stats;
  const r = d.rules;
  // Worst case today: every open position falls to its stop-loss.
  const exposure = d.positions.reduce((a, p) => a + Math.abs(Number(p.market_value)), 0);
  const worstCaseUsd = exposure * (r.stopLossPct / 100);
  const worstCasePct = s.equity ? (worstCaseUsd / s.equity) * 100 : 0;
  // Owner's idea: the whole portfolio in one trade. Use every trade that has a result (closed, or open at live prices).
  const livePct = (sym: string) => {
    const p = d.positions.find((x) => x.symbol === sym);
    return p ? Number(p.unrealized_plpc) * 100 : undefined;
  };
  const results = d.trades
    .filter((t) => t.status === "closed" || t.status === "open")
    .map((t) => ({ symbol: t.symbol, pct: t.status === "closed" ? (t.pnlPct ?? 0) : (livePct(t.symbol) ?? 0), pnl: t.status === "closed" ? (t.pnl ?? 0) : undefined, sizePct: t.plannedPct, status: t.status }));
  const best = [...results].sort((a, b) => b.pct - a.pct)[0];
  const worst = [...results].sort((a, b) => a.pct - b.pct)[0];
  const allIn = best && worst
    ? {
        bestUsd: s.start * (best.pct / 100),
        worstUsd: s.start * (worst.pct / 100),
        best,
        worst,
        // What the worst idea actually cost under the per-stock limit.
        worstActualUsd: s.start * ((worst.sizePct || r.maxPositionPct) / 100) * (worst.pct / 100),
        count: results.length,
      }
    : null;
  return { exposure, worstCaseUsd, worstCasePct, allIn, results };
}
