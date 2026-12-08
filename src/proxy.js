import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { buildAuthorizedParties } from "@/lib/authorizedParties";

/**
 * Route protection for Stint.
 *
 * Public routes are accessible without authentication. Everything else
 * requires a signed-in user — unauthenticated requests to API routes
 * return 401, and page requests redirect to /sign-in.
 *
 * Public routes:
 *   - / (marketing/landing page)
 *   - /privacy (privacy policy — linked from the Web Store listing)
 *   - /sign-in/*, /sign-up/* (Clerk auth flows)
 *   - /share/* (public shareable stats cards)
 *   - /api/share/* (data for public stats cards)
 *   - /api/cron/* (no Clerk session on a cron request; the route checks
 *     Authorization: Bearer CRON_SECRET itself)
 *
 * Everything else is gated.
 *
 * Note the trailing slashes on the share matchers. "/api/share(.*)" would
 * also match /api/shares — the OWNER-facing endpoint that manages toggles and
 * regenerates the link — and silently make it public.
 */

const isPublicRoute = createRouteMatcher([
  "/",
  "/privacy",
  "/sign-in(.*)",
  "/sign-up(.*)",
  "/share/(.*)",
  "/api/share/(.*)",
  "/api/cron(.*)",
]);

/**
 * Origins allowed to present a session token, checked against the token's
 * `azp` claim. Without this, a token minted for Stint could be replayed from
 * another origin on the same device.
 *
 * Built from APP_BASE_URL and EXTENSION_ORIGINS — see
 * src/lib/authorizedParties.js. Computed once per server instance.
 */
const authorizedParties = buildAuthorizedParties();

const isApiRoute = createRouteMatcher(["/api(.*)"]);

export default clerkMiddleware(
  async (auth, req) => {
    if (isPublicRoute(req)) return;

    // API callers (the web app's fetches, the extension) need a status code,
    // not a redirect to an HTML sign-in page: auth.protect() answers every
    // non-page request with a 307, which fetch() follows silently. A 401
    // lets the extension show its sign-in view and the web app fail cleanly.
    if (isApiRoute(req)) {
      const { userId } = await auth();
      if (!userId) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      return;
    }

    await auth.protect();
  },
  { authorizedParties }
);

export const config = {
  matcher: [
    // Run on all routes except static files and Next.js internals
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // Always run on API routes
    "/(api|trpc)(.*)",
  ],
};
