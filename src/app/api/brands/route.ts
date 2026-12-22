import { NextRequest, NextResponse } from "next/server";
import {
  listBrandSummaries,
  mergeBrands,
  updateBrandRecord,
} from "@/lib/db";
import { getValidatedSession } from "@/lib/session";

export async function GET() {
  const session = await getValidatedSession();
  if (!session) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  return NextResponse.json({ brands: await listBrandSummaries(session.creatorId) });
}

export async function POST(req: NextRequest) {
  const session = await getValidatedSession();
  if (!session) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  try {
    const body = (await req.json()) as {
      action?: "merge";
      sourceBrandId?: string;
      targetBrandId?: string;
    };
    if (
      body.action !== "merge" ||
      !body.sourceBrandId ||
      !body.targetBrandId
    ) {
      return NextResponse.json(
        { error: "Source and target brand IDs are required." },
        { status: 400 }
      );
    }
    const brand = await mergeBrands({
      creatorId: session.creatorId,
      sourceBrandId: body.sourceBrandId,
      targetBrandId: body.targetBrandId,
    });
    return NextResponse.json({
      brand,
      brands: await listBrandSummaries(session.creatorId),
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not merge brand records." },
      { status: 400 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const session = await getValidatedSession();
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
    const brand = await updateBrandRecord(body.id, body, session.creatorId);
    return NextResponse.json({ brand, brands: await listBrandSummaries(session.creatorId) });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not update brand record." },
      { status: 404 }
    );
  }
}
