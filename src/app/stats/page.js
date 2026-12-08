import { auth } from "@clerk/nextjs/server";
import { ensureProfile } from "@/lib/profile";
import { redirectIfDeletionPending } from "@/lib/accountDeletion";
import StatsClient from "@/app/components/stats/StatsClient";

export const metadata = {
  title: "Stats — Stint",
};

export default async function StatsPage() {
  const { userId } = await auth();
  try {
    await ensureProfile(userId);
  } catch (err) {
    redirectIfDeletionPending(err);
  }
  return <StatsClient />;
}
