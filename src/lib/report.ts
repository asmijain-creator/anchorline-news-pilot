// Builds the evening email report for Karthik.
import { alpaca, Clock } from "./alpaca";
import { env, Rules } from "./config";
import { db, Trade } from "./db";
import { esc, pct, rulesTable, usd } from "./format";
import { geminiJSON } from "./gemini";
import { kvGet } from "./store";
import { fmtDate, fmtIST } from "./time";
import { rubricLine } from "./rubric";

const td = (s: string, extra = "") => `<td style="padding:6px 8px;border-bottom:1px solid #eee;vertical-align:top;${extra}">${s}</td>`;
const th = (s: string) => `<th style="padding:6px 8px;text-align:left;border-bottom:2px solid #ddd;font-size:12px;color:#555">${s}</th>`;
const table = (heads: string[], rows: string[]) =>
  `<table style="border-collapse:collapse;width:100%;font-size:13px;margin:6px 0 14px"><tr>${heads.map(th).join("")}</tr>${rows.join("")}</table>`;
const h = (s: string) => `<h3 style="margin:18px 0 6px;font-size:15px;color:#0b3d2e">${s}</h3>`;
const newsLink = (t: Trade) => `<a href="${esc(t.news.url)}">${esc(t.news.headline)}</a> <span style="color:#777">(${esc(t.news.source)})</span>`;

export async function buildReport(
  kind: "daily" | "final" | "manual",
  ctx: { today: string; clock: Clock; trades: Trade[]; rules: Rules; pilotDays: string[] },
) {
  const sentMap = await db.reportsSent();
  const lastDaily = Object.entries(sentMap)
    .filter(([k]) => k.startsWith("daily-"))
    .map(([, v]) => v)
    .sort()
    .pop();
  const since = kind === "final" ? "0000" : lastDaily ?? "0000";
  const [account, positions] = await Promise.all([alpaca.account(), alpaca.positions()]);
  const equity = Number(account.equity);
  const cash = Number(account.cash);
  const lastEquity = Number(account.last_equity);
  const totalRet = ((equity - env.startingCapital) / env.startingCapital) * 100;
  const dayRet = lastEquity ? ((equity - lastEquity) / lastEquity) * 100 : 0;

  const trades = ctx.trades;
  const closed = trades.filter((t) => t.status === "closed");
  const closedSince = kind === "final" ? closed : closed.filter((t) => (t.closedAt ?? "") > since);
  const boughtSince = trades.filter((t) => t.openedAt && (kind === "final" || t.openedAt > since));
  const open = trades.filter((t) => t.status === "open" || t.status === "pending_sell");
  const planned = trades.filter((t) => t.status === "planned" && t.decidedOnDate === ctx.today);
  const cancelledSince = trades.filter((t) => t.status === "cancelled" && t.createdAt > since && t.cancelReason);
  const ruleChanges = (await db.ruleChanges()).filter((c) => c.at > since);
  const costs = await db.costs();
  const costRows = Object.values(costs).sort((a, b) => a.date.localeCompare(b.date));
  const recentCost = costRows.filter((c) => c.date >= (since === "0000" ? "0000" : since.slice(0, 10)));
  const costSince = recentCost.reduce((s, c) => s + c.usd, 0);
  const callsSince = recentCost.reduce((s, c) => s + c.calls, 0);
  const totalCost = costRows.reduce((s, c) => s + c.usd, 0);
  const wins = closed.filter((t) => (t.pnl ?? 0) > 0).length;
  const realized = closed.reduce((s, t) => s + (t.pnl ?? 0), 0);
  const dayNo = ctx.pilotDays.indexOf(ctx.today) + 1;
  const scanStats = await kvGet<Record<string, { reviewed: number; scans: number; note: string }>>("scanStats", {});
  const marketNotes = await kvGet<Record<string, string>>("marketNotes", {});
  const reviewedSince = Object.entries(scanStats)
    .filter(([d]) => since === "0000" || d >= since.slice(0, 10))
    .reduce((s, [, v]) => s + v.reviewed, 0);
  const decisions = (await db.decisions()).filter((d) => d.at > since && d.action === "skip").sort((a, b) => (b.adjustedScore ?? 0) - (a.adjustedScore ?? 0));

  const title =
    kind === "final"
      ? "Final pilot summary"
      : `Daily report – ${fmtDate(ctx.today)}${dayNo > 0 ? ` (pilot day ${dayNo} of ${ctx.pilotDays.length})` : ""}`;

  const parts: string[] = [];
  parts.push(`<p style="font-size:14px;margin:0 0 10px">Portfolio <b>${usd(equity)}</b> (${pct(totalRet)} since the start, ${pct(dayRet)} on the last session). Cash ${usd(cash)} (${((cash / equity) * 100).toFixed(0)}%). Completed trades <b>${closed.length} of ${ctx.rules.targetCompletedTrades}</b> needed, ${wins} winners, realised P&amp;L ${usd(realized)}. Open positions: ${positions.length}.</p>`);

  parts.push(h(kind === "final" ? "Every completed trade" : "Sold since the last report"));
  parts.push(
    closedSince.length
      ? table(
          ["Stock", "Bought → sold", "Result", "Why sold", "What the system learned"],
          closedSince.map(
            (t) =>
              `<tr>${td(`<b>${t.symbol}</b>`)}${td(`${usd(t.entryPrice, 2)} → ${usd(t.exitPrice, 2)}`)}${td(`${usd(t.pnl)} (${pct(t.pnlPct)})`, `color:${(t.pnl ?? 0) >= 0 ? "#0a7d38" : "#b42318"}`)}${td(esc(t.exitReason))}${td(esc(t.lesson ?? ""))}</tr>`,
          ),
        )
      : `<p style="color:#555">Nothing was sold.</p>`,
  );

  if (kind !== "final") {
    parts.push(h("Bought since the last report"));
    parts.push(
      boughtSince.length
        ? table(
            ["Stock", "Size", "Why (news it came from)"],
            boughtSince.map(
              (t) =>
                `<tr>${td(`<b>${t.symbol}</b><br><span style="color:#777">${esc(t.eventType)}</span>`)}${td(`${t.qty} @ ${usd(t.entryPrice, 2)}<br>${((t.qty * (t.entryPrice ?? 0)) / equity * 100).toFixed(1)}%`)}${td(`${esc(t.reason)}<br>${newsLink(t)}<br><span style="color:#777">${t.rubric ? `Score: ${esc(rubricLine(t.rubric, t.confidence))} (each 0-5), × source trust ${(0.6 + 0.8 * t.trustAtEntry).toFixed(2)} = ${Math.round(t.adjustedScore * 100)}%` : `Confidence ${(t.confidence * 100).toFixed(0)}%, source trust ${t.trustAtEntry.toFixed(2)}`}. Risk: ${esc(t.risk)}</span>`)}</tr>`,
            ),
          )
        : `<p style="color:#555">Nothing was bought.</p>`,
    );

    parts.push(h("Open positions"));
    parts.push(
      positions.length
        ? table(
            ["Stock", "Value", "Unrealised", "Plan"],
            positions.map((p) => {
              const t = open.find((x) => x.symbol === p.symbol);
              return `<tr>${td(`<b>${p.symbol}</b>`)}${td(usd(Number(p.market_value)))}${td(pct(Number(p.unrealized_plpc) * 100), `color:${Number(p.unrealized_pl) >= 0 ? "#0a7d38" : "#b42318"}`)}${td(t ? `Bought ${t.openedDate ? fmtDate(t.openedDate) : ""}; sell near the close of trading day ${Math.min(ctx.rules.targetHoldDays, ctx.rules.maxHoldDays)} (hard limit day ${ctx.rules.maxHoldDays}), or earlier at -${ctx.rules.stopLossPct}% / +${ctx.rules.takeProfitPct}%` : "")}</tr>`;
            }),
          )
        : `<p style="color:#555">No open positions.</p>`,
    );

    parts.push(h("Plan for tonight's US open"));
    if (planned.length) {
      parts.push(
        table(
          ["Stock", "Planned size", "Why (news it came from)"],
          planned.map(
            (t) =>
              `<tr>${td(`<b>${t.symbol}</b><br><span style="color:#777">${esc(t.eventType)}</span>`)}${td(`~${t.plannedPct}%`)}${td(`${esc(t.reason)}<br>${newsLink(t)}<br><span style="color:#777">Will be skipped if it has already jumped more than ${ctx.rules.maxChasePct}% at the open.</span>`)}</tr>`,
          ),
        ),
      );
    } else {
      const top = decisions.slice(0, 3);
      parts.push(
        `<p><b>No trade planned yet.</b> ${reviewedSince ? `The system reviewed ${reviewedSince} news items and filings since the last report and none met the bar.` : "No fresh news has been scanned yet."} ${esc(marketNotes[ctx.today] ?? "")} It keeps scanning every 10 minutes while the market is open and will only trade on a specific, checkable news event.</p>` +
          (top.length
            ? `<p style="color:#555;font-size:13px">Closest calls that were rejected:</p><ul style="font-size:13px;color:#444">${top.map((d) => `<li><b>${esc(d.symbol)}</b>: ${esc(d.reason)} <a href="${esc(d.url)}">news</a></li>`).join("")}</ul>`
            : ""),
      );
    }
    if (cancelledSince.length) {
      parts.push(`<p style="font-size:13px;color:#555">Trades decided but not placed: ${cancelledSince.map((t) => `${t.symbol} (${esc(t.cancelReason)})`).join("; ")}</p>`);
    }
  }

  parts.push(h("Instructions received by email"));
  parts.push(
    ruleChanges.length
      ? `<ul style="font-size:13px">${ruleChanges.map((c) => `<li>${fmtIST(c.at)}, "${esc(c.subject)}": ${c.changes.map(esc).join("; ")}</li>`).join("")}</ul>`
      : `<p style="color:#555">None since the last report.</p>`,
  );

  // Extra sections Karthik asked for by email.
  if (ctx.rules.reportNotes.length) {
    try {
      const extra = await geminiJSON<{ html: string }>(
        "You add requested sections to a family-office trading report. Use only the data given. Return JSON {\"html\": \"...\"} using simple <p>, <ul>, <li>, <b> tags.",
        `Requested by the investment head: ${ctx.rules.reportNotes.join(" | ")}\nData: ${JSON.stringify({
          equity,
          cash,
          positions: positions.map((p) => ({ symbol: p.symbol, value: p.market_value, pl: p.unrealized_plpc })),
          closed: closed.map((t) => ({ symbol: t.symbol, pnlPct: t.pnlPct, eventType: t.eventType, source: t.news.source })),
          planned: planned.map((t) => ({ symbol: t.symbol, reason: t.reason })),
        })}`,
      );
      parts.push(h("As you requested"));
      parts.push(extra.html);
    } catch {
      parts.push(h("As you requested"));
      parts.push(`<p style="color:#b42318">Could not generate: ${ctx.rules.reportNotes.map(esc).join("; ")}</p>`);
    }
  }

  parts.push(h("Running cost"));
  parts.push(`<p style="font-size:13px">AI (Gemini): ${callsSince} calls, ${usd(costSince, 4)} since the last report; ${usd(totalCost, 4)} in total. Hosting, scheduling, broker and data: $0 (free tiers).</p>`);

  parts.push(h("Conditions in effect"));
  parts.push(rulesTable(ctx.rules));

  const html = `<div style="font-family:Arial,Helvetica,sans-serif;color:#1d1d1f;max-width:760px">
<h2 style="margin:0 0 4px;color:#0b3d2e">Anchorline News Pilot – ${esc(title)}</h2>
<p style="margin:0 0 14px;color:#777;font-size:12px">Sent ${fmtIST(new Date())}. US market opens ${fmtIST(ctx.clock.next_open)}.</p>
${parts.join("\n")}
${env.appUrl ? `<p style="margin-top:18px"><a href="${env.appUrl}/karthik">Full dashboard</a></p>` : ""}
<p style="font-size:11px;color:#999">Paper trading only (Alpaca paper account, no real money). This is a learning exercise, not investment advice.</p></div>`;

  const summaryLine = `${title}: ${usd(equity)} (${pct(totalRet)}), ${closed.length} completed, ${boughtSince.length} bought, ${closedSince.length} sold, ${planned.length} planned`;
  const text = [
    `Anchorline News Pilot – ${title}`,
    `Portfolio ${usd(equity)} (${pct(totalRet)} since start). Cash ${usd(cash)}. Completed trades ${closed.length}/${ctx.rules.targetCompletedTrades}.`,
    `Sold: ${closedSince.map((t) => `${t.symbol} ${pct(t.pnlPct)} (${t.exitReason})`).join("; ") || "nothing"}`,
    `Bought: ${boughtSince.map((t) => `${t.symbol} – ${t.reason} [${t.news.url}]`).join("; ") || "nothing"}`,
    `Planned for the open: ${planned.map((t) => `${t.symbol} – ${t.reason} [${t.news.url}]`).join("; ") || "no trade planned (no news met the bar)"}`,
    env.appUrl ? `Dashboard: ${env.appUrl}/karthik` : "",
  ].join("\n");

  return { subject: `Anchorline News Pilot – ${title}`, html, text, summaryLine };
}
