import { CreatorKitApp } from "@/components/CreatorKitApp";
import { LandingEntry } from "@/components/LandingEntry";
import { getCreatorSession } from "@/lib/auth";
import {
  getCreatorProfile,
  getThreadWithMessages,
  listBrandSummaries,
  listDealTasks,
  listPayments,
  listRateCardItems,
  listThreads,
} from "@/lib/db";
import { getIntegrationStatus } from "@/lib/instagram";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await getCreatorSession();

  if (!session) {
    return <LandingEntry />;
  }

  const profile = getCreatorProfile();
  const rateCard = listRateCardItems();
  const threads = listThreads();
  const tasks = listDealTasks();
  const payments = listPayments();
  const brands = listBrandSummaries();
  const selectedThread = threads[0] ? getThreadWithMessages(threads[0].id) : null;
  const integrationStatus = getIntegrationStatus();

  return (
    <CreatorKitApp
      initialSession={session}
      initialProfile={profile}
      initialRateCard={rateCard}
      initialThreads={threads}
      initialTasks={tasks}
      initialPayments={payments}
      initialBrands={brands}
      initialSelectedThread={selectedThread}
      initialIntegrationStatus={integrationStatus}
    />
  );
}
