"use client";

import { useRouter } from "next/navigation";
import { LandingView } from "./LandingView";

export function LandingEntry() {
  const router = useRouter();
  return <LandingView onAuthenticated={() => router.refresh()} />;
}
