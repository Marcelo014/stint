import { auth } from "@clerk/nextjs/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { forgetProfileCache } from "@/lib/profile";
import {
  clearDeletionMarker,
  deleteClerkUser,
  markDeletionStarted,
} from "@/lib/accountDeletion";
import { badRequest, readJsonObject } from "@/lib/validation";

export const dynamic = "force-dynamic";

/** The word the user types in the confirm dialog; re-checked here. */
const CONFIRM_WORD = "DELETE";

/**
 * POST /api/account/delete — permanently deletes the signed-in user.
 *
 * Body: { "confirm": "DELETE" }. The server checks it too, so a stray or
 * scripted request can't delete an account without the explicit word.
 *
 * Order:
 *   0. Mark the Clerk user as "deletion started" (src/lib/accountDeletion.js)
 *      so nothing can quietly re-create a profile between the steps.
 *   a. Delete the profiles row. Every other table cascades from it:
 *      statuses, applications, card_markers, interview_rounds, reminders,
 *      status_events, public_shares (all ON DELETE CASCADE on clerk_user_id,
 *      see supabase/migrations/).
 *   b. Delete the Clerk user, which also ends their sessions.
 *
 * Failure handling:
 *   - 0 or (a) fails → nothing was deleted; the marker is cleared; 500.
 *   - (b) fails → the data IS gone but the sign-in isn't; 500 saying exactly
 *     that, logged. The marker stays, so the app can't silently hand them a
 *     fresh empty account, and retrying this route finishes the job.
 *
 * Idempotent: (a) on an already-deleted profile deletes nothing, and (b)
 * treats "user not found" as done — so a double submit or a retry is safe.
 * Deliberately does NOT call ensureProfile.
 */
export async function POST(request) {
  const { userId } = await auth();
  if (!userId) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = await readJsonObject(request);
  if (!parsed.ok) return badRequest(parsed.error);
  if (parsed.value.confirm !== CONFIRM_WORD) {
    return badRequest(`Type ${CONFIRM_WORD} to confirm`);
  }

  // Step 0: the marker. If Clerk can't be reached, stop before touching data.
  try {
    await markDeletionStarted(userId);
  } catch (err) {
    console.error("POST /api/account/delete: marking deletion failed:", err);
    return Response.json(
      { error: "Couldn't start deleting your account. Nothing was deleted. Try again." },
      { status: 500 }
    );
  }

  // Step (a): the data.
  try {
    const { error } = await getSupabaseAdmin()
      .from("profiles")
      .delete()
      .eq("clerk_user_id", userId);
    if (error) throw new Error(error.message);
    forgetProfileCache(userId);
  } catch (err) {
    console.error("POST /api/account/delete: deleting profile failed:", err);
    try {
      await clearDeletionMarker(userId);
    } catch (clearErr) {
      // The account still works (its profile exists); only a future
      // re-creation would be blocked. Logged for follow-up.
      console.error("POST /api/account/delete: clearing marker failed:", clearErr);
    }
    return Response.json(
      { error: "Couldn't delete your data. Nothing was deleted. Try again." },
      { status: 500 }
    );
  }

  // Step (b): the sign-in account.
  try {
    await deleteClerkUser(userId);
  } catch (err) {
    console.error(
      `POST /api/account/delete: PARTIAL — Supabase data for ${userId} was deleted but the Clerk user was not:`,
      err
    );
    return Response.json(
      {
        error:
          "Your data was deleted, but your sign-in account couldn't be removed. Try again in a moment — if it keeps failing, contact us.",
        partial: true,
      },
      { status: 500 }
    );
  }

  return Response.json({ deleted: true });
}
