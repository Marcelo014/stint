"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const SAVED_VISIBLE_MS = 2500;
const NETWORK_ERROR = "Couldn't reach Stint. Check your connection and try again.";

/**
 * The server's own message from a failed response ({ error: "..." }), so the
 * user sees "Job URL: That doesn't look like a valid link" rather than a
 * generic failure.
 */
export async function errorFrom(res, fallback = "Couldn't save. Try again.") {
  try {
    const data = await res.json();
    if (typeof data?.error === "string" && data.error) return data.error;
  } catch {
    // Not JSON — use the fallback.
  }
  return fallback;
}

/**
 * State for the shared "Saving… / ✓ Saved / couldn't save" indicator.
 *
 * `track(request)` runs one save. `request` resolves to:
 *   - anything else (undefined/true)   → success
 *   - false                            → failure, generic message
 *   - { ok: false, error: "message" }  → failure with that message
 * A thrown error counts as a network failure. `track` resolves true on
 * success, false on failure, so callers can roll back.
 *
 * Overlapping saves are counted: "✓ Saved" only shows once all of them have
 * finished, and an error stays up until the next save starts.
 */
export default function useSaveStatus() {
  const [state, setState] = useState("idle"); // idle | saving | saved | error
  const [error, setError] = useState(null);
  const pending = useRef(0);
  const timer = useRef(null);

  useEffect(() => () => clearTimeout(timer.current), []);

  const track = useCallback(async (request) => {
    pending.current += 1;
    clearTimeout(timer.current);
    setError(null);
    setState("saving");

    let result;
    try {
      result = await request();
    } catch (err) {
      console.error("Save failed:", err);
      result = { ok: false, error: NETWORK_ERROR };
    }

    pending.current -= 1;
    const failed = result === false || result?.ok === false;

    if (failed) {
      setError(result?.error || "Couldn't save. Try again.");
      setState("error");
      return false;
    }

    if (pending.current === 0) {
      setState((current) => (current === "error" ? current : "saved"));
      timer.current = setTimeout(() => {
        setState((current) => (current === "saved" ? "idle" : current));
      }, SAVED_VISIBLE_MS);
    }
    return true;
  }, []);

  return { state, error, track };
}
