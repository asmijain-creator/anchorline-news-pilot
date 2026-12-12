import { NextResponse } from "next/server";
import { configStatus } from "@/lib/config";
import { db } from "@/lib/db";
import { usingRedis } from "@/lib/store";

export const dynamic = "force-dynamic";

// Public health check: shows which integrations are configured, never their values.
export async function GET() {
  const runs = await db.runs().catch(() => []);
  return NextResponse.json({
    ok: true,
    config: configStatus(),
    persistentStorage: usingRedis,
    lastRun: runs[runs.length - 1] ?? null,
  });
}
