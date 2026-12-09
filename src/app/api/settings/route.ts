import { NextRequest, NextResponse } from "next/server";
import { getCreatorSession } from "@/lib/auth";
import {
  deleteRateCardItem,
  getCreatorProfile,
  listRateCardItems,
  updateCreatorProfile,
  upsertRateCardItem,
} from "@/lib/db";
import { getIntegrationStatus } from "@/lib/instagram";
import { validateRateItemInput } from "@/lib/pricing";
import type { CreatorProfile, RateCardItem } from "@/lib/types";

export async function GET() {
  const session = await getCreatorSession();
  if (!session) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  return NextResponse.json({
    profile: getCreatorProfile(),
    rateCard: listRateCardItems(),
    integrationStatus: getIntegrationStatus(),
  });
}

export async function PUT(req: NextRequest) {
  const session = await getCreatorSession();
  if (!session) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  try {
    const body = (await req.json()) as {
      profile?: Partial<Omit<CreatorProfile, "id" | "updatedAt">>;
      upsertRateItem?: Omit<RateCardItem, "id"> & { id?: string };
      deleteRateItemId?: string;
    };

    if (body.profile) {
      if (
        body.profile.barterMinValue !== undefined &&
        body.profile.barterMinValue < 0
      ) {
        return NextResponse.json(
          { error: "Minimum barter value must be zero or positive." },
          { status: 400 }
        );
      }
      updateCreatorProfile(body.profile);
    }

    if (body.upsertRateItem) {
      const profile = getCreatorProfile();
      const candidate = {
        ...body.upsertRateItem,
        kind: body.upsertRateItem.kind ?? "deliverable",
        pricingType: body.upsertRateItem.pricingType ?? "fixed",
        currency: body.upsertRateItem.currency ?? profile.currency,
      };
      const validationError = validateRateItemInput(candidate);
      if (validationError) {
        return NextResponse.json({ error: validationError }, { status: 400 });
      }
      upsertRateCardItem(candidate);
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
      error instanceof Error ? error.message : "Could not save settings.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
