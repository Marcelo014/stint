"use client";

/**
 * The one "Saving… / ✓ Saved / Couldn't save" line.
 *
 * Always mounted (only its text and opacity change), because a live region
 * that appears together with its first message is often not announced.
 *
 * @param {object} props
 * @param {{ state: string, error: string|null }} props.status - from useSaveStatus
 * @param {boolean} [props.floating] - pin to the bottom-right of the viewport,
 *   for long pages where the field being edited is far from the footer
 * @param {string} [props.className]
 */
export default function SaveIndicator({ status, floating = false, className = "" }) {
  const { state, error } = status;
  const visible = state !== "idle";

  const text =
    state === "saving"
      ? "Saving…"
      : state === "saved"
        ? "✓ Saved"
        : state === "error"
          ? `Couldn't save: ${error}`
          : "";

  const tone = state === "error" ? "text-danger" : "text-accent";

  const position = floating
    ? `fixed bottom-4 right-4 z-40 max-w-[calc(100vw-2rem)] rounded-lg border border-border bg-card px-3 py-2 shadow-lg sm:max-w-sm ${
        visible ? "" : "pointer-events-none"
      }`
    : "";

  return (
    <p
      role="status"
      aria-live="polite"
      className={`text-sm transition-opacity duration-500 ${tone} ${position} ${
        visible ? "opacity-100" : "opacity-0"
      } ${className}`}
    >
      {text}
    </p>
  );
}
