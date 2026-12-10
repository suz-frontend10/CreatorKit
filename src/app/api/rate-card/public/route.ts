import { NextResponse } from "next/server";
import { getCreatorProfile, listRateCardItems } from "@/lib/db";
import { getPublicRateCard } from "@/lib/pricing";

// Public rate card endpoint: intentionally excludes private floor rates
export async function GET() {
  const profile = await getCreatorProfile();
  const rateCard = await listRateCardItems();
  return NextResponse.json({
    rateCard: getPublicRateCard(profile, rateCard),
  });
}
