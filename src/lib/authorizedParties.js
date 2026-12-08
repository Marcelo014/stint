/**
 * Builds Clerk's `authorizedParties` list from the environment.
 *
 *   APP_BASE_URL       the web app's origin, e.g. https://stint.example.com
 *   EXTENSION_ORIGINS  comma-separated chrome-extension://<id> origins
 *
 * Clerk skips the azp check entirely when the list is EMPTY, which would let a
 * token minted for any origin through. So a missing or invalid APP_BASE_URL
 * never produces an empty list: in production it logs an error and fails
 * closed (no web origin is accepted); in development it falls back to
 * http://localhost:3000 with a warning.
 *
 * Pure apart from console output, so it can be exercised without Next.
 */

/** Never a real origin — keeps the list non-empty when failing closed. */
export const FAIL_CLOSED_PARTY = "invalid://app-base-url-not-configured";

const DEV_FALLBACK_ORIGIN = "http://localhost:3000";

/** Chrome extension ids are 32 chars from a–p. */
const EXTENSION_ORIGIN_RE = /^chrome-extension:\/\/[a-p]{32}$/;

/** "https://x.com/" or "https://x.com/path" -> "https://x.com"; null if invalid. */
function toHttpOrigin(raw) {
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.origin;
  } catch {
    return null;
  }
}

/**
 * @param {object} [env] - defaults to process.env
 * @param {object} [log] - defaults to console
 * @returns {string[]} never empty
 */
export function buildAuthorizedParties(env = process.env, log = console) {
  const isProduction = env.NODE_ENV === "production";
  const parties = [];

  const rawBase = env.APP_BASE_URL?.trim();
  const baseOrigin = rawBase ? toHttpOrigin(rawBase) : null;

  if (baseOrigin) {
    parties.push(baseOrigin);
  } else if (isProduction) {
    log.error(
      `[auth] APP_BASE_URL is ${rawBase ? "not a valid http(s) URL" : "not set"}. ` +
        "No web origin is authorized, so every signed-in web request will be " +
        "treated as signed out. Set APP_BASE_URL to the deployed origin."
    );
    parties.push(FAIL_CLOSED_PARTY);
  } else {
    log.warn(
      `[auth] APP_BASE_URL is ${rawBase ? "invalid" : "not set"}; ` +
        `authorizing ${DEV_FALLBACK_ORIGIN} for development.`
    );
    parties.push(DEV_FALLBACK_ORIGIN);
  }

  for (const entry of (env.EXTENSION_ORIGINS || "").split(",")) {
    const origin = entry.trim().replace(/\/+$/, "");
    if (!origin) continue;
    if (!EXTENSION_ORIGIN_RE.test(origin)) {
      log.warn(`[auth] Ignoring invalid EXTENSION_ORIGINS entry: ${origin}`);
      continue;
    }
    if (!parties.includes(origin)) parties.push(origin);
  }

  return parties;
}
