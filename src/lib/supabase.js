import { createClient } from "@supabase/supabase-js";

/**
 * Server-side Supabase client using the service role key.
 *
 * The service role key bypasses Row Level Security, which is intentional —
 * all of Stint's writes go through Next.js API routes that validate the
 * Clerk user before touching the database. Never import this from client
 * components.
 *
 * Cached as a module-level singleton so we don't reinstantiate the client
 * on every request.
 */

let cachedClient = null;

export function getSupabaseAdmin() {
  if (cachedClient) return cachedClient;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    throw new Error(
      "Missing Supabase environment variables. Check .env.local for NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY."
    );
  }

  cachedClient = createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  return cachedClient;
}
/** Rows per request when paging. Supabase's default per-request cap. */
const PAGE_SIZE = 1000;

/**
 * Hard ceiling for fetchAllRows. Past this, something is wrong (or an account
 * is far beyond what stats were designed for), and failing loudly beats
 * returning numbers computed from a silently truncated set.
 */
const FETCH_ALL_MAX_ROWS = 200000;

/**
 * Reads EVERY row a query matches, paging with .range().
 *
 * Supabase caps a single response (1000 rows by default) regardless of
 * .limit(), so a plain select silently truncates. This keeps requesting the
 * next page until one comes back empty, advancing by the number of rows
 * actually returned — which stays correct even if the project's max-rows
 * setting is lower than PAGE_SIZE.
 *
 * @param {() => object} buildQuery - returns a fresh filtered query each call,
 *   e.g. () => supabase.from("t").select("a, b").eq("clerk_user_id", id)
 * @param {object} [opts]
 * @param {string} [opts.orderBy] - a unique column, so pages don't overlap
 * @returns {Promise<object[]>}
 */
export async function fetchAllRows(buildQuery, { orderBy = "id" } = {}) {
  const rows = [];

  for (;;) {
    const { data, error } = await buildQuery()
      .order(orderBy, { ascending: true })
      .range(rows.length, rows.length + PAGE_SIZE - 1);

    if (error) throw new Error(error.message);
    if (!data || data.length === 0) break;

    rows.push(...data);

    if (rows.length > FETCH_ALL_MAX_ROWS) {
      throw new Error(
        `fetchAllRows: more than ${FETCH_ALL_MAX_ROWS} rows; refusing to continue`
      );
    }
  }

  return rows;
}
