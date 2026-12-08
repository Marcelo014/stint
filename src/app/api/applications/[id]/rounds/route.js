import { auth } from "@clerk/nextjs/server";
import { ensureProfile } from "@/lib/profile";
import { getSupabaseAdmin } from "@/lib/supabase";
import { ROUND_TYPES } from "@/lib/rounds";
import {
  badRequest,
  isUuid,
  readJsonObject,
  validateRoundCreate,
} from "@/lib/validation";

const notFound = () =>
  Response.json({ error: "Application not found" }, { status: 404 });

export const dynamic = "force-dynamic";

// GET /api/applications/[id]/rounds — interview rounds for one application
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
      .from("interview_rounds")
      .select("*")
      .eq("application_id", id)
      .eq("clerk_user_id", userId)
      .order("sort_order", { ascending: true });

    if (error) throw new Error(error.message);

    return Response.json({ rounds: data || [] });
  } catch (err) {
    console.error("GET /api/applications/[id]/rounds error:", err);
    return Response.json({ error: "Internal server error" }, { status: 500 });
  }
}

// POST /api/applications/[id]/rounds — append a round to the timeline
export async function POST(request, { params }) {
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

    const validated = validateRoundCreate(parsed.value);
    if (!validated.ok) return badRequest(validated.error);
    const fields = validated.value;

    // The application must belong to this user before we attach anything to it
    const { data: application, error: appError } = await supabase
      .from("applications")
      .select("id")
      .eq("id", id)
      .eq("clerk_user_id", userId)
      .single();

    if (appError || !application) return notFound();

    const roundType = fields.round_type ?? ROUND_TYPES[0];

    // sort_order is max + 1 so new rounds land at the end of the timeline
    const { data: last } = await supabase
      .from("interview_rounds")
      .select("sort_order")
      .eq("application_id", id)
      .eq("clerk_user_id", userId)
      .order("sort_order", { ascending: false })
      .limit(1)
      .maybeSingle();

    const nextSortOrder = (last?.sort_order ?? -1) + 1;

    const { data: round, error } = await supabase
      .from("interview_rounds")
      .insert({
        application_id: id,
        clerk_user_id: userId,
        round_type: roundType,
        scheduled_date: fields.scheduled_date ?? null,
        notes: fields.notes ?? null,
        is_completed: fields.is_completed ?? false,
        sort_order: nextSortOrder,
      })
      .select("*")
      .single();

    if (error) throw new Error(error.message);

    return Response.json({ round }, { status: 201 });
  } catch (err) {
    console.error("POST /api/applications/[id]/rounds error:", err);
    return Response.json({ error: "Internal server error" }, { status: 500 });
  }
}
