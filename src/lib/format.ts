import { Rules } from "./config";

export const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export const usd = (n: number | undefined, digits = 0) =>
  n === undefined || Number.isNaN(n)
    ? "–"
    : n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: digits, maximumFractionDigits: digits });

export const pct = (n: number | undefined, digits = 2, sign = true) =>
  n === undefined || Number.isNaN(n) ? "–" : `${sign && n > 0 ? "+" : ""}${n.toFixed(digits)}%`;

export function rulesList(r: Rules): [string, string][] {
  return [
    ["Max in one stock", `${r.maxPositionPct}% of portfolio`],
    ["Must sell by", `close of trading day ${r.maxHoldDays} (entry day = day 1)`],
    ["Normal exit", `near the close of day ${r.targetHoldDays}`],
    ["Cash kept aside", `at least ${r.minCashPct}%`],
    ["New trades per day", `at most ${r.maxNewTradesPerDay}`],
    ["Confidence bar", `${Math.round(r.minConfidence * 100)}% after source trust`],
    ["Stop-loss / take-profit", `-${r.stopLossPct}% / +${r.takeProfitPct}%`],
    ["Skip if already up today", `more than ${r.maxChasePct}%`],
    ["New buys", r.tradingPaused ? "PAUSED" : "active"],
    ["Blocked symbols", r.blockedSymbols.join(", ") || "none"],
    ["Allowed symbols only", r.allowedSymbols.join(", ") || "any"],
    ["Standing trading instructions", r.strategyNotes.join(" | ") || "none"],
    ["Standing report instructions", r.reportNotes.join(" | ") || "none"],
  ];
}

export function rulesTable(r: Rules): string {
  return `<table style="border-collapse:collapse;font-size:13px">${rulesList(r)
    .map(
      ([k, v]) =>
        `<tr><td style="padding:3px 10px 3px 0;color:#555">${esc(k)}</td><td style="padding:3px 0">${esc(v)}</td></tr>`,
    )
    .join("")}</table>`;
}
