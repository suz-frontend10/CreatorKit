import { NextRequest, NextResponse } from "next/server";
import { getCreatorSession } from "@/lib/auth";
import { listBrandSummaries, updateBrandRecord } from "@/lib/db";

export async function GET() {
  const session = await getCreatorSession();
  if (!session) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  return NextResponse.json({ brands: listBrandSummaries() });
}

export async function PATCH(req: NextRequest) {
  const session = await getCreatorSession();
  if (!session) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  try {
    const body = (await req.json()) as {
      id: string;
      name?: string;
      contactName?: string | null;
      contactEmail?: string | null;
      category?: string | null;
      communicationPreferences?: string | null;
      notes?: string | null;
    };
    if (!body.id) {
      return NextResponse.json({ error: "Brand ID is required." }, { status: 400 });
    }
    const brand = updateBrandRecord(body.id, body);
    return NextResponse.json({ brand, brands: listBrandSummaries() });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not update brand record." },
      { status: 404 }
    );
  }
}
