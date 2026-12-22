import { NextRequest, NextResponse } from "next/server";
import {
  createPaymentRecord,
  deletePaymentRecord,
  getThread,
  listPayments,
  updatePaymentRecord,
} from "@/lib/db";
import { getValidatedSession } from "@/lib/session";
import { draftPaymentFollowUp } from "@/lib/workflow";

export async function GET(req: NextRequest) {
  const session = await getValidatedSession();
  if (!session) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  const { searchParams } = new URL(req.url);
  const threadId = searchParams.get("threadId") || undefined;
  return NextResponse.json({ payments: await listPayments(threadId, session.creatorId) });
}

export async function POST(req: NextRequest) {
  const session = await getValidatedSession();
  if (!session) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  try {
    const body = (await req.json()) as {
      action?: "create" | "draft_followup";
      threadId?: string;
      paymentId?: string;
      kind?: "deposit" | "partial" | "final" | "full" | "refund" | "correction";
      amount?: number;
      currency?: string;
      invoiceReference?: string | null;
      dueDate?: string | null;
      status?: "pending" | "paid";
      notes?: string | null;
      allowOverpayment?: boolean;
    };

    if (body.action === "draft_followup") {
      if (!body.threadId || !(await getThread(body.threadId, session.creatorId))) {
        return NextResponse.json({ error: "Collaboration not found." }, { status: 404 });
      }
      const res = await draftPaymentFollowUp({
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

    const payment = await createPaymentRecord({
      threadId: body.threadId,
      creatorId: session.creatorId,
      kind: body.kind ?? "final",
      amount: body.amount,
      currency: body.currency,
      invoiceReference: body.invoiceReference,
      dueDate: body.dueDate,
      status: body.status,
      notes: body.notes,
      allowOverpayment: Boolean(body.allowOverpayment),
    });

    return NextResponse.json(
      { payment, payments: await listPayments(undefined, session.creatorId) },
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
  const session = await getValidatedSession();
  if (!session) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  try {
    const body = (await req.json()) as {
      id: string;
      kind?: "deposit" | "partial" | "final" | "full" | "refund" | "correction";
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
    const payment = await updatePaymentRecord(body.id, body, session.creatorId);
    return NextResponse.json({ payment, payments: await listPayments(undefined, session.creatorId) });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not update payment." },
      { status: 404 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const session = await getValidatedSession();
  if (!session) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Payment ID is required." }, { status: 400 });
  }
  const owned = (await listPayments(undefined, session.creatorId)).some((p) => p.id === id);
  if (!owned) {
    return NextResponse.json({ error: "Payment record not found." }, { status: 404 });
  }
  await deletePaymentRecord(id, session.creatorId);
  return NextResponse.json({ payments: await listPayments(undefined, session.creatorId) });
}
