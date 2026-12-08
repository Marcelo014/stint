import { cache } from "react";
import { getSupabaseAdmin } from "./supabase";
import { recordStatusEvent } from "./statusEvents";
import { APPLICATION_SELECT } from "./queries";
import { APPLIED_PRESET_NAME } from "./statuses";
import { isOwnStatus, isUuid, validateApplicationCreate } from "./validation";

/**
 * Shared application-create path, used by both POST /api/applications and
 * POST /api/extension/applications so the two can't drift — the extension
 * must produce exactly the same row the web app does, status event included.
 *
 * Returns a tagged result instead of throwing for anything the caller sent
 * wrong, so each route can map it onto its own response shape. Database
 * failures still throw and become a 500 in the route.
 *
 * @param {object} args
 * @param {string} args.userId - Clerk user id
 * @param {object} args.input - untrusted body fields
 * @returns {Promise<{ ok: true, application: object } | { ok: false, status: number, error: string }>}
 */
export async function createApplication({ userId, input }) {
  const validated = validateApplicationCreate(input);
  if (!validated.ok) {
    return { ok: false, status: 400, error: validated.error };
  }
  const fields = validated.value;

  const supabase = getSupabaseAdmin();

  // A given status must be one of this user's own; otherwise fall back to
  // their Applied preset.
  let statusId = fields.status_id ?? null;
  if (statusId) {
    if (!(await isOwnStatus(supabase, userId, statusId))) {
      return { ok: false, status: 400, error: "Status is not valid" };
    }
  } else {
    const { data: appliedStatus, error: appliedError } = await supabase
      .from("statuses")
      .select("id")
      .eq("clerk_user_id", userId)
      .eq("name", APPLIED_PRESET_NAME)
      .eq("is_preset", true)
      .maybeSingle();

    if (appliedError) throw new Error(appliedError.message);
    statusId = appliedStatus?.id || null;
  }

  const { data: application, error } = await supabase
    .from("applications")
    .insert({
      clerk_user_id: userId,
      company_name: fields.company_name,
      job_title: fields.job_title,
      status_id: statusId,
      date_applied: fields.date_applied || new Date().toISOString().split("T")[0],
      job_url: fields.job_url ?? null,
      deadline: fields.deadline ?? null,
      salary: fields.salary ?? null,
      recruiter_name: fields.recruiter_name ?? null,
      recruiter_email: fields.recruiter_email ?? null,
      source: fields.source ?? null,
      notes: fields.notes ?? null,
    })
    .select(APPLICATION_SELECT)
    .single();

  if (error) throw new Error(error.message);

  // Seed the card's history with the status it was created on.
  await recordStatusEvent({
    applicationId: application.id,
    userId,
    statusId: application.status_id,
  });

  return { ok: true, application };
}

/**
 * One application, only if `userId` owns it; null otherwise (including for a
 * malformed id). Wrapped in React's per-request cache so the detail route's
 * layout (which 404s before anything streams) and its page share one query.
 */
export const getOwnedApplication = cache(async (userId, id) => {
  if (!userId || !isUuid(id)) return null;
  const { data, error } = await getSupabaseAdmin()
    .from("applications")
    .select(APPLICATION_SELECT)
    .eq("id", id)
    .eq("clerk_user_id", userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
});
