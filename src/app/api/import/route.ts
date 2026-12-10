import { NextRequest, NextResponse } from "next/server";
import {
  commitImportedBrief,
  extractCollaborationBrief,
  type ImportedBriefPreview,
} from "@/lib/importer";
import { getValidatedSession } from "@/lib/session";

export async function POST(req: NextRequest) {
  const session = await getValidatedSession();
  if (!session) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  try {
    const body = (await req.json()) as {
      action?: "extract" | "commit";
      rawText?: string;
      preview?: ImportedBriefPreview;
    };

    if (body.action === "commit" && body.preview) {
      const thread = await commitImportedBrief({
        creatorId: session.creatorId,
        preview: body.preview,
      });
      return NextResponse.json({ thread }, { status: 201 });
    }

    if (!body.rawText?.trim()) {
      return NextResponse.json(
        { error: "Please paste an email, campaign brief, or DM transcript." },
        { status: 400 }
      );
    }

    const preview = await extractCollaborationBrief(body.rawText, session.creatorId);
    return NextResponse.json({ preview });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Could not inspect brief text.",
      },
      { status: 400 }
    );
  }
}
