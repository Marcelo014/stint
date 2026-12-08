import { clerkClient } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";

/**
 * Self-serve account deletion support (server-only).
 *
 * Deletion is two steps in two systems: the Supabase profile row (whose
 * children all cascade), then the Clerk user. Between them — and forever, if
 * the second step fails — the user still has a valid sign-in but no profile.
 * ensureProfile would normally "repair" that by creating a fresh empty
 * profile, which would silently hide the failure. So before deleting
 * anything, the route stamps the Clerk user with a marker in its private
 * metadata, and ensureProfile refuses to create a profile for a marked (or
 * already-deleted) user.
 *
 * The marker lives in Clerk rather than Supabase because it has to outlive
 * the Supabase rows, and needs no schema change. It's only read on the rare
 * path where a profile is missing, so normal requests make no extra call.
 */

export const DELETION_MARKER = "deletionStartedAt";

/** Thrown by ensureProfile for a user whose account is being deleted. */
export class AccountDeletionPendingError extends Error {
  /** @param {boolean} userGone - the Clerk user no longer exists at all */
  constructor(userGone) {
    super(
      userGone
        ? "Account was deleted"
        : "Account deletion is in progress; profile will not be re-created"
    );
    this.name = "AccountDeletionPendingError";
    this.userGone = userGone;
  }
}

/** Works across module copies, where instanceof might not. */
export function isAccountDeletionPending(err) {
  return err?.name === "AccountDeletionPendingError";
}

/**
 * For pages: an ensureProfile failure caused by deletion goes somewhere
 * useful — the sign-out notice if the user is fully gone (their session token
 * can outlive them by up to a minute), else Settings, where the deletion can
 * be finished. Anything else is rethrown to the error page.
 */
export function redirectIfDeletionPending(err) {
  if (!isAccountDeletionPending(err)) throw err;
  redirect(err.userGone ? "/?account_deleted=1" : "/settings");
}

function isNotFound(err) {
  return err?.status === 404 || err?.errors?.[0]?.code === "resource_not_found";
}

/**
 * @returns {Promise<"deleted" | "pending" | null>} null for a normal account
 */
export async function deletionState(userId) {
  try {
    const client = await clerkClient();
    const user = await client.users.getUser(userId);
    return user.privateMetadata?.[DELETION_MARKER] ? "pending" : null;
  } catch (err) {
    if (isNotFound(err)) return "deleted";
    throw err;
  }
}

/** Stamps the marker. Throws if Clerk can't be reached — nothing is deleted then. */
export async function markDeletionStarted(userId) {
  const client = await clerkClient();
  await client.users.updateUserMetadata(userId, {
    privateMetadata: { [DELETION_MARKER]: new Date().toISOString() },
  });
}

/** Removes the marker after a failed first step, so the account works again. */
export async function clearDeletionMarker(userId) {
  const client = await clerkClient();
  // A null value removes the key in Clerk's metadata merge.
  await client.users.updateUserMetadata(userId, {
    privateMetadata: { [DELETION_MARKER]: null },
  });
}

/**
 * Deletes the Clerk user. A 404 means it's already gone — a double submit,
 * or a retry after a response was lost — which is the outcome we wanted.
 */
export async function deleteClerkUser(userId) {
  const client = await clerkClient();
  try {
    await client.users.deleteUser(userId);
  } catch (err) {
    if (isNotFound(err)) return;
    throw err;
  }
}
