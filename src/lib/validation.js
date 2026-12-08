import { validateUrl } from "./profileFields";
import { normalizeJobUrl } from "./jobUrl";
import { isValidDate, isValidTimestamp } from "./reminders";
import { ROUND_TYPES } from "./rounds";
import { CARD_SIZES, isValidCardSize } from "./cardSize";

/**
 * Shared request validation for the application and interview-round routes.
 *
 * Every validator returns a tagged result — { ok: true, value } or
 * { ok: false, error } — and never throws, so a bad body becomes a 400 with a
 * readable message instead of a database error surfacing as a 500.
 */

/** Character caps, applied after trimming. */
export const TEXT_LIMITS = {
  company_name: 200,
  job_title: 200,
  salary: 100,
  recruiter_name: 200,
  recruiter_email: 254,
  source: 100,
  notes: 5000,
};

/** Search box input. Longer than this is not a real company or title. */
export const SEARCH_MAX = 200;

/** Rounds per application ever need far fewer than this. */
const SORT_ORDER_MAX = 10000;

const ARCHIVED_REASONS = ["manual", "auto"];

const FIELD_LABELS = {
  company_name: "Company name",
  job_title: "Job title",
  status_id: "Status",
  date_applied: "Date applied",
  job_url: "Job URL",
  deadline: "Deadline",
  salary: "Salary",
  recruiter_name: "Recruiter name",
  recruiter_email: "Recruiter email",
  source: "Source",
  notes: "Notes",
  card_size: "Card size",
  is_archived: "is_archived",
  archived_reason: "archived_reason",
  round_type: "Round type",
  scheduled_date: "Scheduled date",
  is_completed: "is_completed",
  sort_order: "sort_order",
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Deliberately loose: one @, something on each side, a dot in the domain.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const ok = (value) => ({ ok: true, value });
const fail = (error) => ({ ok: false, error });
const label = (field) => FIELD_LABELS[field] || field;

export function isUuid(value) {
  return typeof value === "string" && UUID_RE.test(value);
}

/**
 * Parses a JSON object body. Malformed JSON, arrays and primitives are a 400,
 * not a crash.
 *
 * @returns {Promise<{ ok: true, value: object } | { ok: false, error: string }>}
 */
export async function readJsonObject(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Request body must be valid JSON");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return fail("Request body must be a JSON object");
  }
  return ok(body);
}

/** A 400 response carrying the validator's message. */
export function badRequest(error) {
  return Response.json({ error }, { status: 400 });
}

/** Optional text: string or null/undefined/"" (-> null), trimmed, capped. */
function optionalText(field, raw) {
  if (raw === null || raw === undefined) return ok(null);
  if (typeof raw !== "string") return fail(`${label(field)} must be text`);
  const value = raw.trim();
  if (value === "") return ok(null);
  const max = TEXT_LIMITS[field];
  if (max && value.length > max) {
    return fail(`${label(field)} must be ${max} characters or fewer`);
  }
  return ok(value);
}

/** Required text: same as optionalText but empty is an error. */
function requiredText(field, raw) {
  const result = optionalText(field, raw);
  if (result.ok && result.value === null) {
    return fail(`${label(field)} is required`);
  }
  return result;
}

/** Optional "YYYY-MM-DD"; "" and null clear it. */
function optionalDate(field, raw) {
  if (raw === null || raw === undefined || raw === "") return ok(null);
  if (!isValidDate(raw)) return fail(`${label(field)} must be a date (YYYY-MM-DD)`);
  return ok(raw);
}

function optionalBoolean(field, raw) {
  if (typeof raw !== "boolean") return fail(`${label(field)} must be true or false`);
  return ok(raw);
}

/**
 * Per-field rules for applications. Each takes the raw value and returns a
 * tagged result. Only fields listed here can ever be written.
 */
const APPLICATION_RULES = {
  company_name: (v) => requiredText("company_name", v),
  job_title: (v) => requiredText("job_title", v),
  status_id: (v) => {
    if (v === null || v === undefined || v === "") return ok(null);
    return isUuid(v) ? ok(v) : fail("Status is not valid");
  },
  date_applied: (v) => {
    // NOT NULL in the schema: it can be changed, never cleared.
    if (v === null || v === undefined || v === "") {
      return fail("Date applied is required");
    }
    return isValidDate(v) ? ok(v) : fail("Date applied must be a date (YYYY-MM-DD)");
  },
  // Stored canonical, so the extension's duplicate check (which normalises
  // the same way) finds cards created from the web form too.
  job_url: (v) => {
    const result = validateUrl(v);
    if (!result.ok) return fail(`Job URL: ${result.error}`);
    return ok(result.value === null ? null : normalizeJobUrl(result.value));
  },
  deadline: (v) => optionalDate("deadline", v),
  salary: (v) => optionalText("salary", v),
  recruiter_name: (v) => optionalText("recruiter_name", v),
  recruiter_email: (v) => {
    const result = optionalText("recruiter_email", v);
    if (!result.ok || result.value === null) return result;
    return EMAIL_RE.test(result.value)
      ? result
      : fail("Recruiter email doesn't look like an email address");
  },
  source: (v) => optionalText("source", v),
  notes: (v) => optionalText("notes", v),
  // null hands the card back to profiles.default_card_size.
  card_size: (v) =>
    v === null || isValidCardSize(v)
      ? ok(v)
      : fail(`card_size must be null, or one of ${CARD_SIZES.join(", ")}`),
  is_archived: (v) => optionalBoolean("is_archived", v),
  archived_reason: (v) =>
    v === null || ARCHIVED_REASONS.includes(v)
      ? ok(v)
      : fail(`archived_reason must be null, or one of ${ARCHIVED_REASONS.join(", ")}`),
};

/** Fields a create may set. Archive state and size start at their defaults. */
const APPLICATION_CREATE_FIELDS = [
  "company_name",
  "job_title",
  "status_id",
  "date_applied",
  "job_url",
  "deadline",
  "salary",
  "recruiter_name",
  "recruiter_email",
  "source",
  "notes",
];

/** Every field a PATCH may touch. */
export const APPLICATION_PATCH_FIELDS = Object.keys(APPLICATION_RULES);

function applyRules(rules, fields, body) {
  const value = {};
  for (const field of fields) {
    if (!(field in body)) continue;
    const result = rules[field](body[field]);
    if (!result.ok) return result;
    value[field] = result.value;
  }
  return ok(value);
}

/**
 * Validates a new application. Company and title are required; everything
 * else is optional. date_applied is left out when absent so the caller can
 * default it.
 */
export function validateApplicationCreate(body) {
  const result = applyRules(APPLICATION_RULES, APPLICATION_CREATE_FIELDS, body);
  if (!result.ok) return result;

  for (const field of ["company_name", "job_title"]) {
    if (!(field in result.value)) return fail(`${label(field)} is required`);
  }
  return result;
}

/**
 * Validates an application PATCH. Only the fields present are checked and
 * returned; an empty result means the body had nothing writable.
 */
export function validateApplicationPatch(body) {
  return applyRules(APPLICATION_RULES, APPLICATION_PATCH_FIELDS, body);
}

const ROUND_RULES = {
  round_type: (v) =>
    ROUND_TYPES.includes(v)
      ? ok(v)
      : fail(`Round type must be one of ${ROUND_TYPES.join(", ")}`),
  scheduled_date: (v) => {
    if (v === null || v === undefined || v === "") return ok(null);
    if (!isValidTimestamp(v)) return fail("Scheduled date must be a date and time");
    return ok(new Date(v).toISOString());
  },
  notes: (v) => optionalText("notes", v),
  is_completed: (v) => optionalBoolean("is_completed", v),
  sort_order: (v) =>
    Number.isInteger(v) && v >= 0 && v <= SORT_ORDER_MAX
      ? ok(v)
      : fail(`sort_order must be a whole number from 0 to ${SORT_ORDER_MAX}`),
};

/** Every field a round PATCH may touch. */
export const ROUND_PATCH_FIELDS = Object.keys(ROUND_RULES);

/** A new round. sort_order is assigned by the server, so it isn't accepted. */
export function validateRoundCreate(body) {
  return applyRules(
    ROUND_RULES,
    ["round_type", "scheduled_date", "notes", "is_completed"],
    body
  );
}

export function validateRoundPatch(body) {
  return applyRules(ROUND_RULES, ROUND_PATCH_FIELDS, body);
}

/**
 * Safe limit/offset from a query string. Missing or junk values fall back to
 * the defaults; anything out of range is clamped rather than rejected, since
 * these come from the app's own UI.
 */
export function parsePagination(searchParams, { defaultLimit = 50, maxLimit = 100 } = {}) {
  const toInt = (raw) => (/^\d+$/.test(raw ?? "") ? Number(raw) : null);

  const limit = toInt(searchParams.get("limit"));
  const offset = toInt(searchParams.get("offset"));

  return {
    limit: Math.min(Math.max(limit ?? defaultLimit, 1), maxLimit),
    offset: Math.min(offset ?? 0, 1_000_000),
  };
}

/**
 * A PostgREST `.or()` filter matching `term` case-insensitively anywhere in
 * any of `columns`.
 *
 * Two layers of escaping:
 *   1. LIKE: % _ and \ in the user's text are escaped so they match literally
 *      instead of acting as wildcards.
 *   2. PostgREST: the pattern is double-quoted, so commas, parentheses and
 *      dots can't split or close the filter; " and \ inside it are
 *      backslash-escaped.
 */
export function buildIlikeOrFilter(columns, term) {
  const likeEscaped = term.replace(/[\\%_]/g, (c) => `\\${c}`);
  const pattern = `%${likeEscaped}%`;
  const quoted = `"${pattern.replace(/[\\"]/g, (c) => `\\${c}`)}"`;
  return columns.map((column) => `${column}.ilike.${quoted}`).join(",");
}

/**
 * Confirms a status id belongs to this user. Used on create and update so a
 * card can never point at someone else's status.
 *
 * @returns {Promise<boolean>}
 */
export async function isOwnStatus(supabase, userId, statusId) {
  const { data, error } = await supabase
    .from("statuses")
    .select("id")
    .eq("id", statusId)
    .eq("clerk_user_id", userId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return Boolean(data);
}
