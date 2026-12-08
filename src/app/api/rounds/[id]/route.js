import { auth } from "@clerk/nextjs/server";
import { ensureProfile } from "@/lib/profile";
import { getSupabaseAdmin } from "@/lib/supabase";
import {
  badRequest,
  isUuid,
  readJsonObject,
  validateRoundPatch,
} from "@/lib/validation";

const notFound = () => Response.json({ error: "Round not found" }, { status: 404 });

export const dynamic = "force-dynamic";

// PATCH /api/rounds/[id] — update one interview round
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
    const validated = validateRoundPatch(parsed.value);
    if (!validated.ok) return badRequest(validated.error);
    const updates = validated.value;

    if (Object.keys(updates).length === 0) {
      return badRequest("No valid fields to update");
    }

    const { data, error } = await supabase
      .from("interview_rounds")
      .update(updates)
      .eq("id", id)
      .eq("clerk_user_id", userId)
      .select("*")
      .single();

    if (error) {
      if (error.code === "PGRST116") {
        return notFound();
      }
      throw new Error(error.message);
    }

    return Response.json({ round: data });
  } catch (err) {
    console.error("PATCH /api/rounds/[id] error:", err);
    return Response.json({ error: "Internal server error" }, { status: 500 });
  }
}

// DELETE /api/rounds/[id] — permanently delete one interview round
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
      .from("interview_rounds")
      .delete()
      .eq("id", id)
      .eq("clerk_user_id", userId);

    if (error) throw new Error(error.message);

    return Response.json({ success: true });
  } catch (err) {
    console.error("DELETE /api/rounds/[id] error:", err);
    return Response.json({ error: "Internal server error" }, { status: 500 });
  }
}
