import { NextRequest, NextResponse } from "next/server";
import {
  getCreatorProfile,
  getCreatorProfileByHandle,
  listRateCardItems,
} from "@/lib/db";
import { getPublicRateCard } from "@/lib/pricing";

// Public rate card endpoint: intentionally excludes private floor rates, barter thresholds, and notes
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const handle = searchParams.get("handle")?.trim();
  if (handle) {
    const profile = await getCreatorProfileByHandle(handle);
    if (!profile) {
      return NextResponse.json({ error: "Public rate card not found." }, { status: 404 });
    }
    const rateCard = await listRateCardItems(profile.id);
    return NextResponse.json({
      rateCard: getPublicRateCard(profile, rateCard),
    });
  }

  const profile = await getCreatorProfile(1);
  if (profile.isDemoAccount) {
    return NextResponse.json({ error: "Public rate card not available." }, { status: 404 });
  }
  const rateCard = await listRateCardItems(1);
  return NextResponse.json({
    rateCard: getPublicRateCard(profile, rateCard),
  });
}
