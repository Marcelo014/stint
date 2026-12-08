import { auth } from "@clerk/nextjs/server";
import { ensureProfile } from "@/lib/profile";
import { getSupabaseAdmin } from "@/lib/supabase";
import { APPLICATION_SELECT } from "@/lib/queries";
import { recordStatusEvent } from "@/lib/statusEvents";
import {
  badRequest,
  isOwnStatus,
  isUuid,
  readJsonObject,
  validateApplicationPatch,
} from "@/lib/validation";

const notFound = () =>
  Response.json({ error: "Application not found" }, { status: 404 });

export const dynamic = "force-dynamic";

// GET /api/applications/[id] — fetch a single application
export async function GET(request, { params }) {
  const { userId } = await auth();
  if (!userId) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    await ensureProfile(userId);
    const supabase = getSupabaseAdmin();
    const { id } = await params;
    if (!isUuid(id)) return notFound();

    const { data, error } = await supabase
      .from("applications")
      .select(APPLICATION_SELECT)
      .eq("id", id)
      .eq("clerk_user_id", userId)
      .single();

    if (error) {
      if (error.code === "PGRST116") {
        return notFound();
      }
      throw new Error(error.message);
    }

    return Response.json({ application: data });
  } catch (err) {
    console.error("GET /api/applications/[id] error:", err);
    return Response.json({ error: "Internal server error" }, { status: 500 });
  }
}

// PATCH /api/applications/[id] — update any fields on an application
export async function PATCH(request, { params }) {
  const { userId } = await auth();
  if (!userId) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    await ensureProfile(userId);
    const supabase = getSupabaseAdmin();
    const { id } = await params;
    if (!isUuid(id)) return notFound();

    const parsed = await readJsonObject(request);
    if (!parsed.ok) return badRequest(parsed.error);

    // Allowlist + per-field validation live in src/lib/validation.js.
    const validated = validateApplicationPatch(parsed.value);
    if (!validated.ok) return badRequest(validated.error);
    const updates = validated.value;

    if (Object.keys(updates).length === 0) {
      return badRequest("No valid fields to update");
    }

    // A card may only point at one of this user's own statuses.
    if (updates.status_id && !(await isOwnStatus(supabase, userId, updates.status_id))) {
      return badRequest("Status is not valid");
    }

    if (updates.is_archived === true) {
      updates.archived_at = new Date().toISOString();
      if (!updates.archived_reason) updates.archived_reason = "manual";
    }

    if (updates.is_archived === false) {
      updates.archived_at = null;
      updates.archived_reason = null;
    }

    // Read the status we're moving away from before the update lands, so a
    // PATCH that re-sends the same status_id doesn't log a phantom change.
    let previousStatusId = null;
    if ("status_id" in updates) {
      const { data: before } = await supabase
        .from("applications")
        .select("status_id")
        .eq("id", id)
        .eq("clerk_user_id", userId)
        .maybeSingle();
      previousStatusId = before?.status_id ?? null;
    }

    const { data, error } = await supabase
      .from("applications")
      .update(updates)
      .eq("id", id)
      .eq("clerk_user_id", userId)
      .select(APPLICATION_SELECT)
      .single();

    if (error) {
      if (error.code === "PGRST116") {
        return notFound();
      }
      throw new Error(error.message);
    }

    if ("status_id" in updates && updates.status_id !== previousStatusId) {
      await recordStatusEvent({
        applicationId: id,
        userId,
        statusId: updates.status_id,
      });
    }

    return Response.json({ application: data });
  } catch (err) {
    console.error("PATCH /api/applications/[id] error:", err);
    return Response.json({ error: "Internal server error" }, { status: 500 });
  }
}

// DELETE /api/applications/[id] — permanently delete an application
export async function DELETE(request, { params }) {
  const { userId } = await auth();
  if (!userId) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    await ensureProfile(userId);
    const supabase = getSupabaseAdmin();
    const { id } = await params;
    if (!isUuid(id)) return notFound();

    const { error } = await supabase
      .from("applications")
      .delete()
      .eq("id", id)
      .eq("clerk_user_id", userId);

    if (error) throw new Error(error.message);

    return Response.json({ success: true });
  } catch (err) {
    console.error("DELETE /api/applications/[id] error:", err);
    return Response.json({ error: "Internal server error" }, { status: 500 });
  }
}