import { auth } from "@clerk/nextjs/server";
import { ensureProfile } from "@/lib/profile";
import { getSupabaseAdmin } from "@/lib/supabase";
import { badRequest, isUuid, readJsonObject } from "@/lib/validation";

export const dynamic = "force-dynamic";

const VALID_MARKERS = ["exclamation", "star", "pin", "clock"];

const notFound = () =>
  Response.json({ error: "Application not found" }, { status: 404 });

// POST /api/applications/[id]/markers — toggle a marker on/off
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
    const { marker_type } = parsed.value;

    if (!VALID_MARKERS.includes(marker_type)) {
      return badRequest("Invalid marker type");
    }

    // The application must belong to this user before we touch its markers.
    // Card queries join markers by application_id alone, so without this a
    // known id would let one user flag another user's card.
    const { data: application, error: appError } = await supabase
      .from("applications")
      .select("id")
      .eq("id", id)
      .eq("clerk_user_id", userId)
      .maybeSingle();

    if (appError) throw new Error(appError.message);
    if (!application) return notFound();

    const { data: existing, error: existingError } = await supabase
      .from("card_markers")
      .select("id")
      .eq("application_id", id)
      .eq("clerk_user_id", userId)
      .eq("marker_type", marker_type)
      .maybeSingle();

    if (existingError) throw new Error(existingError.message);

    if (existing) {
      const { error: deleteError } = await supabase
        .from("card_markers")
        .delete()
        .eq("id", existing.id)
        .eq("clerk_user_id", userId);

      if (deleteError) throw new Error(deleteError.message);
    } else {
      const { error: insertError } = await supabase.from("card_markers").insert({
        application_id: id,
        clerk_user_id: userId,
        marker_type,
      });

      // 23505: a concurrent toggle already added it (unique on
      // application_id + marker_type). The end state is "on" either way.
      if (insertError && insertError.code !== "23505") {
        throw new Error(insertError.message);
      }
    }

    // Return updated markers for this application
    const { data: markers, error: markersError } = await supabase
      .from("card_markers")
      .select("id, marker_type")
      .eq("application_id", id)
      .eq("clerk_user_id", userId);

    if (markersError) throw new Error(markersError.message);

    return Response.json({ markers: markers || [] });
  } catch (err) {
    console.error("POST /api/applications/[id]/markers error:", err);
    return Response.json({ error: "Internal server error" }, { status: 500 });
  }
}
