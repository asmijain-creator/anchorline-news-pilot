import { NextRequest, NextResponse } from "next/server";
import { env } from "@/lib/config";
import { collectNews } from "@/lib/news";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Setup check: shows what the news sources return right now. No AI calls, no trades.
export async function GET(req: NextRequest) {
  if (!env.cronSecret || req.headers.get("authorization") !== `Bearer ${env.cronSecret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const hours = Number(req.nextUrl.searchParams.get("hours") ?? "24");
  const { items, errors } = await collectNews(new Date(Date.now() - hours * 36e5));
  const bySource: Record<string, number> = {};
  items.forEach((i) => (bySource[i.source] = (bySource[i.source] ?? 0) + 1));
  return NextResponse.json({ count: items.length, bySource, errors, sample: items.slice(0, 15) });
}
