import { NextRequest, NextResponse } from "next/server";
import { getCreatorSession } from "@/lib/auth";
import {
  createPaymentRecord,
  deletePaymentRecord,
  listPayments,
  updatePaymentRecord,
} from "@/lib/db";
import { draftPaymentFollowUp } from "@/lib/workflow";

export async function GET(req: NextRequest) {
  const session = await getCreatorSession();
  if (!session) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  const { searchParams } = new URL(req.url);
  const threadId = searchParams.get("threadId") || undefined;
  return NextResponse.json({ payments: listPayments(threadId) });
}

export async function POST(req: NextRequest) {
  const session = await getCreatorSession();
  if (!session) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  try {
    const body = (await req.json()) as {
      action?: "create" | "draft_followup";
      threadId?: string;
      paymentId?: string;
      kind?: "deposit" | "partial" | "final" | "full";
      amount?: number;
      currency?: string;
      invoiceReference?: string | null;
      dueDate?: string | null;
      status?: "pending" | "paid";
      notes?: string | null;
    };

    if (body.action === "draft_followup") {
      if (!body.threadId) {
        return NextResponse.json({ error: "Collaboration is required." }, { status: 400 });
      }
      const res = draftPaymentFollowUp({
        threadId: body.threadId,
        paymentId: body.paymentId,
      });
      return NextResponse.json(res);
    }

    if (!body.threadId || body.amount === undefined || body.amount < 0) {
      return NextResponse.json(
        { error: "Valid collaboration and amount are required." },
        { status: 400 }
      );
    }

    const payment = createPaymentRecord({
      threadId: body.threadId,
      kind: body.kind ?? "final",
      amount: body.amount,
      currency: body.currency,
      invoiceReference: body.invoiceReference,
      dueDate: body.dueDate,
      status: body.status,
      notes: body.notes,
    });

    return NextResponse.json(
      { payment, payments: listPayments() },
      { status: 201 }
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not save payment record." },
      { status: 400 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const session = await getCreatorSession();
  if (!session) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  try {
    const body = (await req.json()) as {
      id: string;
      amount?: number;
      invoiceReference?: string | null;
      dueDate?: string | null;
      paidAt?: string | null;
      status?: "pending" | "paid";
      notes?: string | null;
    };
    if (!body.id) {
      return NextResponse.json({ error: "Payment ID is required." }, { status: 400 });
    }
    const payment = updatePaymentRecord(body.id, body);
    return NextResponse.json({ payment, payments: listPayments() });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not update payment." },
      { status: 404 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const session = await getCreatorSession();
  if (!session) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Payment ID is required." }, { status: 400 });
  }
  deletePaymentRecord(id);
  return NextResponse.json({ payments: listPayments() });
}
