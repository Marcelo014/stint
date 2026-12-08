import { createHash } from "node:crypto";
import { getSupabaseAdmin } from "./supabase";
import { AccountDeletionPendingError, deletionState } from "./accountDeletion";

/**
 * Preset statuses seeded on first profile creation.
 * Hex values match the @theme block in globals.css exactly.
 */
const PRESET_STATUSES = [
  { sort_order: 0, name: "Applied", color_hex: "#D4A72C" },
  { sort_order: 1, name: "OA", color_hex: "#4A90C2" },
  { sort_order: 2, name: "Phone Screen", color_hex: "#6BB0D6" },
  { sort_order: 3, name: "Interview", color_hex: "#D97742" },
  { sort_order: 4, name: "Final Round", color_hex: "#8B6CB0" },
  // Jade, not green: the old #7FB069 sat ΔE 6.0 from Hired at normal vision
  // and failed the colour-vision check. Must match --color-status-offer.
  { sort_order: 5, name: "Offer", color_hex: "#3E9E92" },
  { sort_order: 6, name: "Hired", color_hex: "#5BA84A" },
  { sort_order: 7, name: "Rejected", color_hex: "#C25450" },
  { sort_order: 8, name: "Withdrawn", color_hex: "#9C9286" },
  { sort_order: 9, name: "Ghosted", color_hex: "#6B6359" },
];

/**
 * Deterministic id for one user's preset status: a UUID built from
 * sha256("<userId>:<presetName>"). Seeding the same user twice — two tabs on
 * first load, or a retry after a failed seed — therefore writes the SAME ids,
 * and the primary key turns the second insert into a no-op. No extra unique
 * constraint is needed for that guarantee.
 */
function presetStatusId(userId, presetName) {
  const hex = createHash("sha256").update(`${userId}:${presetName}`).digest("hex");
  // Shape it as an RFC 4122 v8 ("custom") UUID: version nibble 8, variant 10xx.
  const variant = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `8${hex.slice(13, 16)}`,
    `${variant}${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join("-");
}

/**
 * Users whose preset statuses this server instance has already confirmed, so
 * the extra count query runs once per user per instance rather than on every
 * request. Purely an optimisation — losing it just means one more check.
 */
const presetsVerified = new Set();
const PRESETS_VERIFIED_MAX = 10000;

/**
 * Seeds the preset statuses if this user has none. Safe to call repeatedly
 * and concurrently: see presetStatusId.
 */
async function ensurePresetStatuses(supabase, userId) {
  if (presetsVerified.has(userId)) return;

  const { count, error: countError } = await supabase
    .from("statuses")
    .select("id", { count: "exact", head: true })
    .eq("clerk_user_id", userId)
    .eq("is_preset", true);

  if (countError) {
    throw new Error(`Failed to check preset statuses: ${countError.message}`);
  }

  if (!count) {
    const rows = PRESET_STATUSES.map((s) => ({
      id: presetStatusId(userId, s.name),
      clerk_user_id: userId,
      name: s.name,
      color_hex: s.color_hex,
      is_preset: true,
      is_hidden: false,
      sort_order: s.sort_order,
    }));

    const { error: seedError } = await supabase
      .from("statuses")
      .upsert(rows, { onConflict: "id", ignoreDuplicates: true });

    if (seedError) {
      throw new Error(`Failed to seed preset statuses: ${seedError.message}`);
    }
  }

  if (presetsVerified.size >= PRESETS_VERIFIED_MAX) presetsVerified.clear();
  presetsVerified.add(userId);
}

/**
 * Ensures a Supabase profile row AND the preset statuses exist for the given
 * Clerk user, returning the profile.
 *
 * Safe to retry and to run concurrently:
 *   - the profile INSERT treats unique_violation (23505) as "someone else
 *     created it" and re-fetches;
 *   - presets are seeded whenever the user has none — including a profile
 *     left behind by an earlier failed seed — with deterministic ids, so two
 *     first loads can't create duplicates.
 * Any database failure throws; nothing is swallowed. Throws
 * AccountDeletionPendingError instead of creating a profile for a user whose
 * account is being (or has been) deleted.
 *
 * Call this at the top of every protected API route before doing
 * any database work.
 *
 * @param {string} userId - Clerk user ID (e.g. "user_2x...")
 * @param {object} [opts] - Optional display_name to set on first creation
 * @param {string} [opts.displayName]
 * @returns {Promise<object>} The profile row
 */
export async function ensureProfile(userId, opts = {}) {
  const supabase = getSupabaseAdmin();

  const { data: existing, error: fetchError } = await supabase
    .from("profiles")
    .select("*")
    .eq("clerk_user_id", userId)
    .maybeSingle();

  if (fetchError) {
    throw new Error(`Failed to fetch profile: ${fetchError.message}`);
  }

  let profile = existing;

  if (!profile) {
    // A missing profile is either a first visit or an account being deleted
    // (see src/lib/accountDeletion.js). Re-creating one mid-deletion would
    // hide a failed deletion behind a fresh, empty account — so check first.
    // Only this rare path pays for the Clerk lookup.
    const state = await deletionState(userId);
    if (state) throw new AccountDeletionPendingError(state === "deleted");

    const { data: created, error: insertError } = await supabase
      .from("profiles")
      .insert({
        clerk_user_id: userId,
        display_name: opts.displayName || null,
      })
      .select()
      .single();

    if (insertError) {
      // 23505 = unique_violation — a concurrent call created the profile
      // between our SELECT and INSERT. Use theirs.
      if (insertError.code !== "23505") {
        throw new Error(`Failed to create profile: ${insertError.message}`);
      }

      const { data: raced, error: racedError } = await supabase
        .from("profiles")
        .select("*")
        .eq("clerk_user_id", userId)
        .single();

      if (racedError) {
        throw new Error(`Failed to re-fetch profile: ${racedError.message}`);
      }
      profile = raced;
    } else {
      profile = created;
    }
  }

  await ensurePresetStatuses(supabase, userId);

  return profile;
}

/** Drops this instance's "presets already seeded" note for a deleted user. */
export function forgetProfileCache(userId) {
  presetsVerified.delete(userId);
}

/**
 * profiles.dark_mode_preference for one user, or null when there's no profile
 * yet (or the read fails).
 *
 * Deliberately does NOT call ensureProfile: this runs in the root layout on
 * every request, including public and signed-out ones, and must never create
 * rows or throw a render away over a preference lookup.
 *
 * @param {string|null|undefined} userId
 * @returns {Promise<string|null>}
 */
export async function readThemePreference(userId) {
  if (!userId) return null;

  try {
    const supabase = getSupabaseAdmin();
    const { data } = await supabase
      .from("profiles")
      .select("dark_mode_preference")
      .eq("clerk_user_id", userId)
      .maybeSingle();

    return data?.dark_mode_preference ?? null;
  } catch (err) {
    console.error("readThemePreference error:", err);
    return null;
  }
}
