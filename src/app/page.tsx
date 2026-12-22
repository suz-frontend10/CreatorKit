import { CreatorKitApp } from "@/components/CreatorKitApp";
import { LandingEntry } from "@/components/LandingEntry";
import {
  getCreatorProfile,
  getInstagramConnectionForCreator,
  getThreadWithMessages,
  listApprovalsForCreator,
  listBrandSummaries,
  listDealTasks,
  listNotifications,
  listOutboundDeliveriesForCreator,
  listPayments,
  listRateCardItems,
  listThreads,
} from "@/lib/db";
import { getIntegrationStatus } from "@/lib/instagram";
import { getValidatedSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await getValidatedSession();

  if (!session) {
    return <LandingEntry />;
  }

  const profile = await getCreatorProfile(session.creatorId);
  const rateCard = await listRateCardItems(session.creatorId);
  const threads = await listThreads(session.creatorId);
  const tasks = await listDealTasks(undefined, session.creatorId);
  const payments = await listPayments(undefined, session.creatorId);
  const brands = await listBrandSummaries(session.creatorId);
  const approvals = await listApprovalsForCreator(session.creatorId);
  const deliveries = await listOutboundDeliveriesForCreator(session.creatorId);
  const notifications = await listNotifications(session.creatorId);
  const selectedThread = threads[0]
    ? await getThreadWithMessages(threads[0].id, session.creatorId)
    : null;
  const integrationStatus = getIntegrationStatus(
    await getInstagramConnectionForCreator(session.creatorId)
  );

  return (
    <CreatorKitApp
      initialSession={session}
      initialProfile={profile}
      initialRateCard={rateCard}
      initialThreads={threads}
      initialTasks={tasks}
      initialPayments={payments}
      initialBrands={brands}
      initialApprovals={approvals}
      initialDeliveries={deliveries}
      initialNotifications={notifications}
      initialSelectedThread={selectedThread}
      initialIntegrationStatus={integrationStatus}
    />
  );
}
