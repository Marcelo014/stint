"use client";

import { useEffect, useRef } from "react";

const FOCUSABLE = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

const FIELD = "input:not([disabled]):not([type='hidden']), select:not([disabled]), textarea:not([disabled])";

function focusables(root) {
  return [...root.querySelectorAll(FOCUSABLE)].filter(
    (el) => !el.closest("[hidden]") && el.getClientRects().length > 0
  );
}

/**
 * The one modal shell. Every dialog in the app goes through this, so focus
 * behaviour can't drift between them:
 *
 *   - on open, focus `initialFocusRef`, else the first form field, else the
 *     dialog itself (so screen readers announce it);
 *   - Tab and Shift+Tab wrap inside the dialog;
 *   - Escape calls `onEscape` first (return true if it handled it, e.g. to
 *     back out of an inline confirm), otherwise closes;
 *   - on close, focus goes back to whatever opened it — or to
 *     `returnFocusRef` when it was opened by a keyboard shortcut and nothing
 *     was focused;
 *   - the page behind doesn't scroll, and the backdrop dims in both themes.
 *
 * @param {object} props
 * @param {() => void} props.onClose
 * @param {string} props.labelledBy - id of the visible heading
 * @param {string} [props.describedBy]
 * @param {React.RefObject} [props.initialFocusRef]
 * @param {React.RefObject} [props.returnFocusRef]
 * @param {() => boolean} [props.onEscape]
 * @param {string} [props.className] - extra classes for the panel
 */
export default function Modal({
  onClose,
  labelledBy,
  describedBy,
  initialFocusRef,
  returnFocusRef,
  onEscape,
  className = "",
  children,
}) {
  const dialogRef = useRef(null);

  // Read the latest callbacks inside the mount-only effect without re-running it.
  const latest = useRef({ onClose, onEscape });
  useEffect(() => {
    latest.current = { onClose, onEscape };
  });

  useEffect(() => {
    const dialog = dialogRef.current;
    const opener = document.activeElement;
    const fallback = returnFocusRef?.current;

    const target =
      initialFocusRef?.current || dialog.querySelector(FIELD) || dialog;
    target.focus();

    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = overflow;
      const back =
        opener && opener !== document.body && opener.isConnected ? opener : fallback;
      back?.focus?.();
    };
    // Mount/unmount only: refs are stable and focus must not jump on re-render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleKeyDown(event) {
    if (event.key === "Escape") {
      // Keep the dashboard's own Escape handling out of it.
      event.stopPropagation();
      if (latest.current.onEscape?.()) return;
      latest.current.onClose();
      return;
    }

    if (event.key !== "Tab") return;

    const items = focusables(dialogRef.current);
    if (items.length === 0) {
      event.preventDefault();
      dialogRef.current.focus();
      return;
    }

    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;

    if (event.shiftKey && (active === first || active === dialogRef.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-overlay/50 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        tabIndex={-1}
        onKeyDown={handleKeyDown}
        className={`max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-xl border border-border bg-card p-5 shadow-lg focus:outline-none sm:p-6 ${className}`}
      >
        {children}
      </div>
    </div>
  );
}
