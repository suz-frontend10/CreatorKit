import { NextResponse } from "next/server";
import { checkDatabaseHealth } from "@/lib/db";
import { getIntegrationStatus } from "@/lib/instagram";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const databaseDriver = await checkDatabaseHealth();
    const integrations = getIntegrationStatus();
    return NextResponse.json({
      status: "ok",
      database: databaseDriver,
      integrations: {
        geminiConfigured: integrations.geminiConfigured,
        instagramConfigured: integrations.instagramConfigured,
        telegramConfigured: integrations.telegramConfigured,
      },
      timestamp: new Date().toISOString(),
    });
  } catch {
    return NextResponse.json(
      { status: "error", database: "unavailable" },
      { status: 503 }
    );
  }
}
