/**
 * Canonical form of a job posting URL, so the same job saved twice compares
 * equal: the extension normalises before it shows or sends a URL, and the
 * server normalises before it stores or looks one up.
 *
 * Dependency-free on purpose: the extension bundle imports this file too.
 *
 * What it does:
 *   - LinkedIn: every way of pointing at a job (/jobs/view/123,
 *     /jobs/view/some-title-123, /jobs/search?currentJobId=123,
 *     /jobs/collections/...?currentJobId=123, any country subdomain) becomes
 *     https://www.linkedin.com/jobs/view/123
 *   - Drops tracking parameters (utm_*, gclid, fbclid, LinkedIn's trk/refId,
 *     Greenhouse's gh_src, Lever's lever-source, ...). Parameters that
 *     identify the job — gh_jid, Workday's, any board's own ids — are kept,
 *     since for some boards the job lives in the query string.
 *   - Lowercases the host, drops the #fragment and a trailing slash, sorts the
 *     remaining parameters.
 *
 * Anything that isn't an http(s) URL is returned unchanged.
 */

const TRACKING_PARAMS = new Set([
  "gclid",
  "gclsrc",
  "dclid",
  "fbclid",
  "msclkid",
  "twclid",
  "li_fat_id",
  "igshid",
  "mc_cid",
  "mc_eid",
  "_hsenc",
  "_hsmi",
  "ref",
  "referrer",
  "refid",
  "trk",
  "trkinfo",
  "trackingid",
  "gh_src",
  "lever-source",
  "lever-origin",
  "source",
  "src",
]);

function isTrackingParam(name) {
  const key = name.toLowerCase();
  return key.startsWith("utm_") || TRACKING_PARAMS.has(key);
}

/** The numeric LinkedIn job id a URL points at, if any. */
function linkedInJobId(url) {
  const fromQuery = url.searchParams.get("currentJobId");
  if (fromQuery && /^\d+$/.test(fromQuery)) return fromQuery;

  // /jobs/view/123 or /jobs/view/software-engineer-at-acme-123
  const match = url.pathname.match(/\/jobs\/view\/(?:[^/]*?-)?(\d+)\/?$/);
  return match ? match[1] : null;
}

/**
 * @param {string|null|undefined} raw
 * @returns {string|null|undefined} the canonical URL, or `raw` as given if it
 *   isn't an http(s) URL
 */
export function normalizeJobUrl(raw) {
  if (typeof raw !== "string") return raw;
  const trimmed = raw.trim();

  let url;
  try {
    url = new URL(trimmed);
  } catch {
    return raw;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return raw;

  url.hostname = url.hostname.toLowerCase();
  url.hash = "";

  if (url.hostname === "linkedin.com" || url.hostname.endsWith(".linkedin.com")) {
    const id = linkedInJobId(url);
    if (id) return `https://www.linkedin.com/jobs/view/${id}`;
  }

  const kept = [...url.searchParams.entries()]
    .filter(([name]) => !isTrackingParam(name))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  url.search = "";
  for (const [name, value] of kept) url.searchParams.append(name, value);

  if (url.pathname.length > 1 && url.pathname.endsWith("/")) {
    url.pathname = url.pathname.replace(/\/+$/, "");
  }

  return url.toString();
}
