import { auth } from "@clerk/nextjs/server";
import { ensureProfile } from "@/lib/profile";
import { fetchAllRows, getSupabaseAdmin } from "@/lib/supabase";
import { computeStats } from "@/lib/stats";

export const dynamic = "force-dynamic";

// GET /api/stats — derived numbers for the dashboard summary and /stats.
// ?view=summary returns only the summary block (the dashboard refetches it
// on every card change, and doesn't need the chart payloads).
export async function GET(request) {
  const { userId } = await auth();
  if (!userId) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    await ensureProfile(userId);
    const supabase = getSupabaseAdmin();

    const { searchParams } = new URL(request.url);
    const summaryOnly = searchParams.get("view") === "summary";

    // Applications and events are paged to completion — Supabase caps a
    // single response at 1000 rows, and stats must never silently undercount.
    const [applications, events, statusesResult] = await Promise.all([
      fetchAllRows(() =>
        supabase
          .from("applications")
          .select(
            "id, company_name, job_title, status_id, date_applied, source, is_archived, interview_rounds(id, is_completed)"
          )
          .eq("clerk_user_id", userId)
      ),
      fetchAllRows(() =>
        supabase
          .from("status_events")
          .select("id, application_id, status_id, changed_at")
          .eq("clerk_user_id", userId)
      ),
      supabase
        .from("statuses")
        .select("id, name, color_hex, sort_order")
        .eq("clerk_user_id", userId)
        .order("sort_order", { ascending: true }),
    ]);

    if (statusesResult.error) throw new Error(statusesResult.error.message);

    const stats = computeStats({
      applications,
      events,
      statuses: statusesResult.data,
    });

    if (summaryOnly) {
      return Response.json({ summary: stats.summary });
    }

    return Response.json(stats);
  } catch (err) {
    console.error("GET /api/stats error:", err);
    return Response.json({ error: "Internal server error" }, { status: 500 });
  }
}
