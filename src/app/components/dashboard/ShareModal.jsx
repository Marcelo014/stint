"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import Modal from "@/app/components/ui/Modal";
import { SHARE_FIELDS } from "@/lib/shareFields";

/**
 * Share-card controls: per-field toggles, copy, regenerate, disable.
 *
 * The share row is created lazily on first open, so a user who never opens
 * this modal never has a public_shares row at all.
 */
export default function ShareModal({ onClose, returnFocusRef }) {
  const [share, setShare] = useState(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);
  const copiedTimeout = useRef(null);
  const linkRef = useRef(null);
  const regenerateRef = useRef(null);
  // Set when the inline confirm closes, so focus lands back on "Regenerate
  // link" instead of falling to <body> when the Yes/Cancel buttons unmount.
  const refocusRegenerate = useRef(false);

  const id = useId();
  const titleId = `${id}-title`;
  const descId = `${id}-desc`;
  const linkId = `${id}-link`;

  const shareUrl = share ? `${window.location.origin}/share/${share.share_id}` : "";

  useEffect(() => {
    let cancelled = false;

    // POST is idempotent — it returns the existing row if there is one.
    fetch("/api/shares", { method: "POST" })
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        if (d.share) setShare(d.share);
        else setLoadFailed(true);
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // The share loads after the dialog opens, so the first field doesn't exist
  // at mount. Move focus to it once it appears — unless the user has already
  // moved on (e.g. tabbed to Close).
  const shareLoaded = share !== null;
  useEffect(() => {
    if (!shareLoaded) return;
    if (document.activeElement?.getAttribute("role") === "dialog") {
      linkRef.current?.focus();
    }
  }, [shareLoaded]);

  useEffect(() => {
    if (!confirmRegenerate && refocusRegenerate.current) {
      refocusRegenerate.current = false;
      regenerateRef.current?.focus();
    }
  }, [confirmRegenerate]);

  function closeConfirm() {
    refocusRegenerate.current = true;
    setConfirmRegenerate(false);
  }

  // Escape backs out of the regenerate confirm before it closes the modal.
  function handleEscape() {
    if (!confirmRegenerate) return false;
    closeConfirm();
    return true;
  }

  useEffect(() => {
    return () => {
      if (copiedTimeout.current) clearTimeout(copiedTimeout.current);
    };
  }, []);

  const patch = useCallback(async (updates) => {
    setSaving(true);
    try {
      const res = await fetch("/api/shares", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
      });
      if (!res.ok) return;
      const data = await res.json();
      setShare(data.share);
    } catch (err) {
      console.error("Share update failed:", err);
    } finally {
      setSaving(false);
    }
  }, []);

  async function regenerate() {
    closeConfirm();
    setSaving(true);
    try {
      const res = await fetch("/api/shares/regenerate", { method: "POST" });
      if (!res.ok) return;
      const data = await res.json();
      setShare(data.share);
      setCopied(false);
    } catch (err) {
      console.error("Regenerate failed:", err);
    } finally {
      setSaving(false);
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      if (copiedTimeout.current) clearTimeout(copiedTimeout.current);
      copiedTimeout.current = setTimeout(() => setCopied(false), 2500);
    } catch (err) {
      console.error("Copy failed:", err);
    }
  }

  return (
    <Modal
      onClose={onClose}
      onEscape={handleEscape}
      labelledBy={titleId}
      describedBy={descId}
      returnFocusRef={returnFocusRef}
    >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id={titleId} className="text-lg font-semibold text-text">
              Share your stats
            </h2>
            <p id={descId} className="mt-1 text-sm text-text-muted">
              A read-only card at an unguessable link. You choose what&apos;s on it.
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="-mr-2 -mt-2 flex h-11 w-11 shrink-0 items-center justify-center text-text-subtle transition hover:text-text"
          >
            ✕
          </button>
        </div>

        {loadFailed ? (
          <p role="alert" className="mt-5 text-sm text-text-muted">
            Couldn&apos;t load your share settings. Try again.
          </p>
        ) : !share ? (
          <div className="mt-5 space-y-2" aria-busy="true" aria-label="Loading share settings">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="h-9 animate-pulse rounded-lg bg-bg" />
            ))}
          </div>
        ) : (
          <>
            {/* Link */}
            <div className="mt-5">
              <label htmlFor={linkId} className="mb-1.5 block text-xs font-medium text-text-muted">
                Your link
              </label>
              <div className="flex items-center gap-2">
                <input
                  ref={linkRef}
                  id={linkId}
                  readOnly
                  value={shareUrl}
                  onFocus={(e) => e.target.select()}
                  className={`min-h-11 min-w-0 flex-1 rounded-lg border border-border bg-bg px-3 text-xs ${
                    share.is_enabled ? "text-text" : "text-text-subtle line-through"
                  }`}
                />
                <button
                  onClick={copyLink}
                  disabled={!share.is_enabled}
                  className="min-h-11 shrink-0 rounded-lg bg-accent px-4 text-xs font-medium text-accent-fg transition hover:bg-accent-hover disabled:opacity-50"
                >
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
              {!share.is_enabled && (
                <p className="mt-1.5 text-xs text-text-subtle">
                  Sharing is off — this link returns a 404.
                </p>
              )}
            </div>

            {/* Toggles */}
            <div
              className={`mt-5 border-t border-border pt-4 ${
                share.is_enabled ? "" : "opacity-50"
              }`}
            >
              <p className="mb-2 text-xs font-medium text-text-muted">
                What&apos;s on the card
              </p>
              <div className="space-y-1">
                {SHARE_FIELDS.map((field) => (
                  <label
                    key={field.column}
                    className="flex min-h-11 cursor-pointer items-center justify-between rounded-lg px-2 transition hover:bg-bg"
                  >
                    <span className="text-sm text-text">{field.label}</span>
                    <input
                      type="checkbox"
                      checked={share[field.column] === true}
                      disabled={!share.is_enabled || saving}
                      onChange={(e) => patch({ [field.column]: e.target.checked })}
                      className="h-5 w-5 rounded border-border accent-accent"
                    />
                  </label>
                ))}
              </div>
              <p className="mt-2 px-2 text-xs text-text-subtle">
                Anything switched off is left out of the response entirely.
              </p>
            </div>

            {/* Destructive controls */}
            <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-border pt-4">
              <button
                onClick={() => patch({ is_enabled: !share.is_enabled })}
                disabled={saving}
                className="min-h-11 rounded-lg border border-border bg-bg px-3 text-xs font-medium text-text-muted transition hover:border-accent hover:text-text disabled:opacity-50"
              >
                {share.is_enabled ? "Disable sharing" : "Enable sharing"}
              </button>

              {!confirmRegenerate ? (
                <button
                  ref={regenerateRef}
                  onClick={() => setConfirmRegenerate(true)}
                  disabled={saving}
                  className="min-h-11 px-1 text-xs text-text-subtle transition hover:text-danger disabled:opacity-50"
                >
                  Regenerate link
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-text-muted">
                    Breaks the old link. Sure?
                  </span>
                  <button
                    onClick={regenerate}
                    className="min-h-9 rounded-md bg-danger px-3 text-xs font-medium text-danger-fg transition hover:brightness-90"
                  >
                    Yes
                  </button>
                  <button
                    // Focus lands on the SAFE choice, so a stray Enter
                    // doesn't break the link.
                    autoFocus
                    onClick={closeConfirm}
                    className="min-h-9 px-2 text-xs text-text-muted transition hover:text-text"
                  >
                    Cancel
                  </button>
                </div>
              )}

              <a
                href={shareUrl}
                target="_blank"
                rel="noreferrer"
                className="ml-auto text-xs font-medium text-accent transition hover:text-accent-hover"
              >
                Preview →
              </a>
            </div>
          </>
        )}
    </Modal>
  );
}
