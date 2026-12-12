import { NextRequest, NextResponse } from "next/server";
import { env } from "@/lib/config";
import { tick } from "@/lib/engine";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

async function handle(req: NextRequest) {
  const auth = req.headers.get("authorization") ?? "";
  if (!env.cronSecret || auth !== `Bearer ${env.cronSecret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const q = req.nextUrl.searchParams;
  const result = await tick({
    dry: q.get("dry") === "1",
    force: q.get("force") === "1",
    scan: q.get("scan") === "1",
    report: q.get("report") === "1",
  });
  if (q.get("html") === "1" && result.report) {
    return new NextResponse(result.report.html, { headers: { "content-type": "text/html; charset=utf-8" } });
  }
  return NextResponse.json({ run: result.run, reportSubject: result.report?.subject });
}

export const GET = handle;
export const POST = handle;
