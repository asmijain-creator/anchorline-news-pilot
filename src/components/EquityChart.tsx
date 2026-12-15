"use client";
import { useId, useState } from "react";

interface Point {
  t: number;
  v: number;
}

const W = 760;
const H = 260;
const P = { l: 70, r: 16, t: 20, b: 30 };

/** Single-series value chart: a glowing gradient line over a soft area, with a hover crosshair and tooltip. */
export default function EquityChart({ points, baseline, scale = 1, label = "Portfolio value" }: { points: Point[]; baseline: number; scale?: number; label?: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const uid = useId().replace(/:/g, "");
  const pts = points.map((p) => ({ t: p.t, v: p.v * scale }));
  const base = baseline * scale;
  const vals = [...pts.map((p) => p.v), base];
  let lo = Math.min(...vals);
  let hi = Math.max(...vals);
  const pad = Math.max((hi - lo) * 0.18, base * 0.005);
  lo -= pad;
  hi += pad;
  const t0 = pts[0]?.t ?? 0;
  const t1 = pts[pts.length - 1]?.t ?? 1;
  const x = (t: number) => P.l + ((t - t0) / Math.max(1, t1 - t0)) * (W - P.l - P.r);
  const y = (v: number) => P.t + (1 - (v - lo) / Math.max(1e-9, hi - lo)) * (H - P.t - P.b);
  const path = pts.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join("");
  const area = pts.length ? `${path}L${x(t1).toFixed(1)},${H - P.b}L${x(t0).toFixed(1)},${H - P.b}Z` : "";
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => lo + f * (hi - lo));
  const money = (v: number) => v.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
  const day = (t: number) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "America/New_York" });
  const h = hover !== null ? pts[hover] : null;
  const last = pts[pts.length - 1];

  function onMove(e: React.MouseEvent<SVGRectElement>) {
    const rect = (e.target as SVGRectElement).getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * (W - P.l - P.r) + P.l;
    let best = 0;
    pts.forEach((p, i) => {
      if (Math.abs(x(p.t) - px) < Math.abs(x(pts[best].t) - px)) best = i;
    });
    setHover(best);
  }

  const xTicks = pts.filter((p, i) => i === 0 || day(p.t) !== day(pts[i - 1].t)).slice(0, 10);

  return (
    <figure className="chart" aria-label={label}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${label} over time`}>
        <defs>
          <linearGradient id={`s${uid}`} gradientUnits="userSpaceOnUse" x1={P.l} x2={W - P.r} y1="0" y2="0">
            <stop offset="0" stopColor="#33d6f5" />
            <stop offset="0.65" stopColor="#e45cf2" />
            <stop offset="1" stopColor="#f8c24d" />
          </linearGradient>
          <linearGradient id={`a${uid}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#e45cf2" stopOpacity="0.28" />
            <stop offset="1" stopColor="#33d6f5" stopOpacity="0" />
          </linearGradient>
          <filter id={`g${uid}`} filterUnits="userSpaceOnUse" x="0" y="0" width={W} height={H}>
            <feGaussianBlur stdDeviation="5" />
          </filter>
        </defs>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={P.l} x2={W - P.r} y1={y(v)} y2={y(v)} className="grid" />
            <text x={P.l - 10} y={y(v) + 4} textAnchor="end" className="axis">
              {money(v)}
            </text>
          </g>
        ))}
        {xTicks.map((p) => (
          <text key={p.t} x={x(p.t)} y={H - 8} textAnchor="middle" className="axis">
            {day(p.t)}
          </text>
        ))}
        <line x1={P.l} x2={W - P.r} y1={y(base)} y2={y(base)} className="baseline" />
        <text x={W - P.r} y={y(base) - 7} textAnchor="end" className="axis">
          Start {money(base)}
        </text>
        <path d={area} fill={`url(#a${uid})`} />
        <path d={path} className="line" stroke={`url(#s${uid})`} filter={`url(#g${uid})`} opacity="0.7" />
        <path d={path} className="line" stroke={`url(#s${uid})`} />
        {last && !h && <circle cx={x(last.t)} cy={y(last.v)} r={5} className="dot" />}
        {h && (
          <g>
            <line x1={x(h.t)} x2={x(h.t)} y1={P.t} y2={H - P.b} className="crosshair" />
            <circle cx={x(h.t)} cy={y(h.v)} r={6} className="dot" />
          </g>
        )}
        <rect x={P.l} y={P.t} width={W - P.l - P.r} height={H - P.t - P.b} fill="transparent" onMouseMove={onMove} onMouseLeave={() => setHover(null)} />
      </svg>
      {h && (
        <div className="tooltip" style={{ left: `${Math.min(88, Math.max(12, (x(h.t) / W) * 100))}%` }}>
          <b>{money(h.v)}</b>
          <span>
            {new Date(h.t).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "America/New_York" })} ET
          </span>
          <span>{(((h.v - base) / base) * 100).toFixed(2)}% vs start</span>
        </div>
      )}
    </figure>
  );
}
