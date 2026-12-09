import { CreatorKitApp } from "@/components/CreatorKitApp";
import {
  getCreatorProfile,
  getThreadWithMessages,
  listDealTasks,
  listRateCardItems,
  listThreads,
} from "@/lib/db";
import { getIntegrationStatus } from "@/lib/instagram";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const profile = getCreatorProfile();
  const rateCard = listRateCardItems();
  const threads = listThreads();
  const tasks = listDealTasks();
  const selectedThread = threads[0] ? getThreadWithMessages(threads[0].id) : null;
  const integrationStatus = getIntegrationStatus();

  return (
    <CreatorKitApp
      initialProfile={profile}
      initialRateCard={rateCard}
      initialThreads={threads}
      initialTasks={tasks}
      initialSelectedThread={selectedThread}
      initialIntegrationStatus={integrationStatus}
    />
  );
}
