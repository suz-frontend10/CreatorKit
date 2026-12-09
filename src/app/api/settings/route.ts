import { NextRequest, NextResponse } from "next/server";
import {
  deleteRateCardItem,
  getCreatorProfile,
  listRateCardItems,
  updateCreatorProfile,
  upsertRateCardItem,
} from "@/lib/db";
import { getIntegrationStatus } from "@/lib/instagram";
import type { CreatorProfile, RateCardItem } from "@/lib/types";

export async function GET() {
  return NextResponse.json({
    profile: getCreatorProfile(),
    rateCard: listRateCardItems(),
    integrationStatus: getIntegrationStatus(),
  });
}

export async function PUT(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      profile?: Partial<Omit<CreatorProfile, "id" | "updatedAt">>;
      upsertRateItem?: Omit<RateCardItem, "id"> & { id?: string };
      deleteRateItemId?: string;
    };

    if (body.profile) {
      updateCreatorProfile(body.profile);
    }
    if (body.upsertRateItem) {
      upsertRateCardItem(body.upsertRateItem);
    }
    if (body.deleteRateItemId) {
      deleteRateCardItem(body.deleteRateItemId);
    }

    return NextResponse.json({
      profile: getCreatorProfile(),
      rateCard: listRateCardItems(),
      integrationStatus: getIntegrationStatus(),
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to save settings";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
