import { auth } from "@clerk/nextjs/server";
import { ensureProfile } from "@/lib/profile";
import { getSupabaseAdmin } from "@/lib/supabase";
import { createApplication } from "@/lib/applications";
import { validateUrl } from "@/lib/profileFields";
import { normalizeJobUrl } from "@/lib/jobUrl";
import { badRequest, readJsonObject } from "@/lib/validation";

export const dynamic = "force-dynamic";

/** What the extension stamps on cards it creates, when it sends no source. */
const DEFAULT_SOURCE = "Extension";

/** The shape the extension needs back — never more than this. */
function summarize(application) {
  return {
    id: application.id,
    company_name: application.company_name,
    job_title: application.job_title,
  };
}

/**
 * Validates and canonicalises an incoming job URL (see src/lib/jobUrl.js).
 * Returns the canonical URL plus the URL as typed, for matching rows stored
 * before normalisation existed.
 */
function parseJobUrl(raw) {
  const result = validateUrl(raw);
  if (!result.ok) return result;
  if (result.value === null) return { ok: true, value: null, variants: [] };
  const canonical = normalizeJobUrl(result.value);
  return {
    ok: true,
    value: canonical,
    variants: [...new Set([canonical, result.value])],
  };
}

/**
 * Finds this user's existing card for a job URL, if any. Compares canonical
 * forms (LinkedIn's ?currentJobId=123 and /jobs/view/123 are one job;
 * utm_* and similar are ignored) — the same normalisation applied when a card
 * is stored, by both this route and the web form.
 */
async function findByJobUrl({ supabase, userId, variants }) {
  if (variants.length === 0) return null;
  const { data, error } = await supabase
    .from("applications")
    .select("id, company_name, job_title")
    .eq("clerk_user_id", userId)
    .in("job_url", variants)
    .limit(1)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return data || null;
}

/**
 * GET /api/extension/applications?job_url=... — duplicate check.
 *
 * The popup calls this on open so it can say "already saved" before the user
 * clicks anything, rather than after.
 */
export async function GET(request) {
  const { userId } = await auth();
  if (!userId) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    await ensureProfile(userId);
    const supabase = getSupabaseAdmin();

    const { searchParams } = new URL(request.url);
    const rawUrl = searchParams.get("job_url")?.trim();

    if (!rawUrl) {
      return Response.json({ error: "job_url is required" }, { status: 400 });
    }

    // A URL that can't be stored can't already be saved.
    const urlResult = parseJobUrl(rawUrl);
    if (!urlResult.ok) return Response.json({ application: null });

    const existing = await findByJobUrl({
      supabase,
      userId,
      variants: urlResult.variants,
    });

    return Response.json({ application: existing ? summarize(existing) : null });
  } catch (err) {
    console.error("GET /api/extension/applications error:", err);
    return Response.json({ error: "Internal server error" }, { status: 500 });
  }
}

/**
 * POST /api/extension/applications — create a card from the browser extension.
 *
 * Auth is the same auth() as every other protected route: clerkMiddleware
 * reads the `Authorization: Bearer <session token>` header, so this needs no
 * extension-specific auth code. The extension gets that token from the user's
 * existing web session via Clerk's sync host.
 *
 * It's a separate route from POST /api/applications so the extension's payload
 * can be shaped and defaulted independently of the web form. The row itself is
 * created by the shared helper, so both produce identical cards.
 *
 * Returns 409 with the existing card when the job URL is already tracked,
 * unless the caller passes allow_duplicate — which the popup does once the
 * user has seen the warning and chosen to save anyway.
 */
export async function POST(request) {
  const { userId } = await auth();
  if (!userId) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    await ensureProfile(userId);
    const supabase = getSupabaseAdmin();
    const parsed = await readJsonObject(request);
    if (!parsed.ok) return badRequest(parsed.error);
    const body = parsed.value;

    // Normalised the same way createApplication stores it, so the duplicate
    // check compares like with like.
    const urlResult = parseJobUrl(body.job_url);
    if (!urlResult.ok) return badRequest(`Job URL: ${urlResult.error}`);
    const jobUrl = urlResult.value;

    // Re-checked here and not only in the popup: the GET is advisory, and two
    // windows saving the same posting would otherwise both get through.
    if (jobUrl && body.allow_duplicate !== true) {
      const existing = await findByJobUrl({
        supabase,
        userId,
        variants: urlResult.variants,
      });
      if (existing) {
        return Response.json(
          {
            error: "You've already saved this job",
            duplicate: true,
            application: summarize(existing),
          },
          { status: 409 }
        );
      }
    }

    const result = await createApplication({
      userId,
      input: {
        ...body,
        source:
          (typeof body.source === "string" && body.source.trim()) || DEFAULT_SOURCE,
      },
    });

    if (!result.ok) {
      return Response.json({ error: result.error }, { status: result.status });
    }

    return Response.json(
      { application: summarize(result.application) },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/extension/applications error:", err);
    return Response.json({ error: "Internal server error" }, { status: 500 });
  }
}
