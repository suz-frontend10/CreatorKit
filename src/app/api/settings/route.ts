import { NextRequest, NextResponse } from "next/server";
import {
  deleteRateCardItem,
  getCreatorProfile,
  getInstagramConnectionForCreator,
  listRateCardItems,
  updateCreatorProfile,
  upsertRateCardItem,
} from "@/lib/db";
import { getIntegrationStatus } from "@/lib/instagram";
import { validateRateItemInput } from "@/lib/pricing";
import { getValidatedSession } from "@/lib/session";
import type { CreatorProfile, RateCardItem } from "@/lib/types";

export async function GET() {
  const session = await getValidatedSession();
  if (!session) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  const igConn = await getInstagramConnectionForCreator(session.creatorId);
  return NextResponse.json({
    profile: await getCreatorProfile(session.creatorId),
    rateCard: await listRateCardItems(session.creatorId),
    integrationStatus: getIntegrationStatus(igConn),
  });
}

export async function PUT(req: NextRequest) {
  const session = await getValidatedSession();
  if (!session) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  try {
    const body = (await req.json()) as {
      profile?: Partial<Omit<CreatorProfile, "id" | "updatedAt">>;
      upsertRateItem?: Omit<RateCardItem, "id" | "creatorId"> & { id?: string };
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
      await updateCreatorProfile(body.profile, session.creatorId);
    }

    if (body.upsertRateItem) {
      const profile = await getCreatorProfile(session.creatorId);
      const candidate = {
        ...body.upsertRateItem,
        creatorId: session.creatorId,
        kind: body.upsertRateItem.kind ?? "deliverable",
        pricingType: body.upsertRateItem.pricingType ?? "fixed",
        currency: body.upsertRateItem.currency ?? profile.currency,
      };
      const validationError = validateRateItemInput(candidate);
      if (validationError) {
        return NextResponse.json({ error: validationError }, { status: 400 });
      }
      await upsertRateCardItem(candidate);
    }

    if (body.deleteRateItemId) {
      await deleteRateCardItem(body.deleteRateItemId, session.creatorId);
    }

    const igConn = await getInstagramConnectionForCreator(session.creatorId);
    return NextResponse.json({
      profile: await getCreatorProfile(session.creatorId),
      rateCard: await listRateCardItems(session.creatorId),
      integrationStatus: getIntegrationStatus(igConn),
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not save settings.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
