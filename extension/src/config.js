/**
 * Stint extension configuration — injected by extension/build.mjs at build
 * time. Nothing in the extension hardcodes a URL or key; see build.mjs for
 * where each value comes from (dev defaults vs. --prod requirements).
 */

/* global __STINT_SITE_URL__, __STINT_CLERK_PUBLISHABLE_KEY__, __STINT_CLERK_SYNC_HOST__ */

/** Stint's origin, e.g. "http://localhost:3002" or "https://stint.example.com". */
export const API_BASE_URL = __STINT_SITE_URL__;

/** Clerk publishable key. Public by design — it ships in the web app too. */
export const CLERK_PUBLISHABLE_KEY = __STINT_CLERK_PUBLISHABLE_KEY__;

/**
 * Where the extension reads the existing Stint sign-in from (Clerk's
 * "sync host"). Derived from the key by build.mjs: a development instance
 * keeps its session on the site's own host; a production instance on its
 * Clerk Frontend API host (clerk.<your-domain>).
 */
export const CLERK_SYNC_HOST = __STINT_CLERK_SYNC_HOST__;

/** Where to send someone who isn't signed in. */
export const SIGN_IN_URL = `${API_BASE_URL}/sign-in`;
