import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { ensureProfile } from "@/lib/profile";
import { isAccountDeletionPending } from "@/lib/accountDeletion";
import DeleteAccountSection from "@/app/components/settings/DeleteAccountSection";
import { normalizeSocialLinks } from "@/lib/profileFields";
import SettingsClient from "@/app/components/settings/SettingsClient";

export default async function SettingsPage() {
  const { userId } = await auth();
  // The one profile read for the whole page. Every section is seeded from it
  // instead of each fetching /api/profile on mount. Same shape the API's GET
  // returns (social_links normalised).
  let profile;
  try {
    profile = await ensureProfile(userId);
  } catch (err) {
    if (!isAccountDeletionPending(err)) throw err;
    if (err.userGone) redirect("/?account_deleted=1");
    // Data deleted, sign-in account not: offer only the way to finish.
    return (
      <main className="min-h-screen bg-bg px-4 py-10 sm:px-6">
        <div className="mx-auto max-w-3xl">
          <h1 className="text-xl font-semibold tracking-tight text-text sm:text-2xl">
            Settings
          </h1>
          <DeleteAccountSection pending />
        </div>
      </main>
    );
  }
  return (
    <SettingsClient
      initialProfile={{
        ...profile,
        social_links: normalizeSocialLinks(profile.social_links),
      }}
    />
  );
}
