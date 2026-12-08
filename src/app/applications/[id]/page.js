import { auth } from "@clerk/nextjs/server";
import { ensureProfile } from "@/lib/profile";
import { getSupabaseAdmin } from "@/lib/supabase";
import { getOwnedApplication } from "@/lib/applications";
import { notFound } from "next/navigation";
import ApplicationDetail from "@/app/components/applications/ApplicationDetail";

export default async function ApplicationPage({ params }) {
  const { userId } = await auth();
  const { id } = await params;

  // ensureProfile runs first and alone: on a first visit it creates the
  // profile and seeds the preset statuses the next query reads. The returned
  // row carries default_card_size, which the size control needs to label
  // what "Default" currently resolves to.
  const profile = await ensureProfile(userId);
  const supabase = getSupabaseAdmin();

  // The reads are independent, so they go out together. The application
  // comes from the same per-request cache layout.js already filled (and
  // 404'd on). The children are scoped by clerk_user_id, so they can't leak
  // even though they're fetched alongside the ownership check.
  const [application, { data: statuses }, { data: rounds }, { data: reminders }] =
    await Promise.all([
      getOwnedApplication(userId, id),
      supabase
        .from("statuses")
        .select("*")
        .eq("clerk_user_id", userId)
        .eq("is_hidden", false)
        .order("sort_order", { ascending: true }),
      supabase
        .from("interview_rounds")
        .select("*")
        .eq("application_id", id)
        .eq("clerk_user_id", userId)
        .order("sort_order", { ascending: true }),
      supabase
        .from("reminders")
        .select("*")
        .eq("application_id", id)
        .eq("clerk_user_id", userId)
        .order("remind_at", { ascending: true }),
    ]);

  // Deleted between the layout's check and here.
  if (!application) notFound();

  return (
    <ApplicationDetail
      application={application}
      statuses={statuses || []}
      rounds={rounds || []}
      reminders={reminders || []}
      defaultCardSize={profile?.default_card_size}
    />
  );
}