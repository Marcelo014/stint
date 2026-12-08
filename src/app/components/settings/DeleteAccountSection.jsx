"use client";

import { useId, useRef, useState } from "react";
import { useClerk } from "@clerk/nextjs";
import Modal from "@/app/components/ui/Modal";

const CONFIRM_WORD = "DELETE";
const DONE_URL = "/?account_deleted=1";

/**
 * Settings → Delete account. A separated danger zone whose button opens a
 * confirm dialog: the user types DELETE, then the account and all its data
 * are removed by POST /api/account/delete, and they're signed out.
 *
 * @param {object} props
 * @param {boolean} [props.pending] - an earlier deletion removed the data but
 *   not the sign-in account; this offers to finish it
 */
export default function DeleteAccountSection({ pending = false }) {
  const { signOut } = useClerk();
  const ids = useId();
  const openButtonRef = useRef(null);
  const cancelRef = useRef(null);

  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");

  const confirmed = typed.trim() === CONFIRM_WORD;

  function openDialog() {
    setTyped("");
    setError("");
    setOpen(true);
  }

  // Can't be dismissed mid-request: the outcome must be seen.
  function close() {
    if (running) return;
    setOpen(false);
  }

  async function deleteAccount() {
    if (!confirmed || running) return;
    setRunning(true);
    setError("");

    let res = null;
    let data = {};
    try {
      res = await fetch("/api/account/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: CONFIRM_WORD }),
      });
      data = await res.json().catch(() => ({}));
    } catch {
      // handled below
    }

    if (!res?.ok) {
      setError(
        data.error ||
          (res
            ? "Couldn't delete your account. Try again."
            : "Couldn't reach Stint. Check your connection and try again.")
      );
      setRunning(false);
      return;
    }

    // The Clerk user is already gone, so ending the session may itself
    // error; the hard navigation below is the fallback either way.
    try {
      await signOut({ redirectUrl: DONE_URL });
    } catch {
      // A full reload on purpose: it drops Clerk's in-memory session state,
      // which a client-side router push would keep.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign(DONE_URL);
    }
  }

  return (
    <section
      aria-labelledby={`${ids}-heading`}
      className="mt-10 rounded-xl border border-danger/40 bg-card p-4 sm:p-6"
    >
      <h2 id={`${ids}-heading`} className="text-lg font-semibold text-danger">
        {pending ? "Finish deleting your account" : "Delete account"}
      </h2>
      {pending ? (
        <p className="mt-1 text-sm text-text-muted">
          Your data was already deleted, but your sign-in account wasn&apos;t
          removed. Delete it now to finish.
        </p>
      ) : (
        <div className="mt-1 space-y-2 text-sm text-text-muted">
          <p>
            Permanently deletes your Stint account and everything in it:
            applications, interview rounds, reminders, markers, statuses,
            status history, your profile and your share card. You&apos;ll be
            signed out, and the extension will stop working until you sign up
            again.
          </p>
          <p>This can&apos;t be undone.</p>
        </div>
      )}
      <button
        ref={openButtonRef}
        onClick={openDialog}
        className="mt-4 min-h-11 rounded-lg border border-danger px-4 text-sm font-medium text-danger transition hover:bg-danger hover:text-danger-fg"
      >
        Delete account…
      </button>

      {open && (
        <Modal
          onClose={close}
          onEscape={() => running}
          labelledBy={`${ids}-title`}
          describedBy={`${ids}-desc`}
          initialFocusRef={cancelRef}
          returnFocusRef={openButtonRef}
        >
          <h2 id={`${ids}-title`} className="text-lg font-semibold text-text">
            Delete your account?
          </h2>
          <p id={`${ids}-desc`} className="mt-2 text-sm text-text-muted">
            All your applications and settings are removed from Stint right
            away, and you&apos;re signed out. This can&apos;t be undone.
          </p>

          <label
            htmlFor={`${ids}-confirm`}
            className="mt-5 mb-1 block text-sm font-medium text-text-muted"
          >
            Type <span className="font-mono font-semibold text-text">{CONFIRM_WORD}</span> to confirm
          </label>
          <input
            id={`${ids}-confirm`}
            type="text"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") deleteAccount();
            }}
            disabled={running}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? `${ids}-error` : undefined}
            className="min-h-11 w-full rounded-lg border border-border bg-bg px-3 text-sm text-text transition focus:border-accent disabled:opacity-60"
          />

          {error && (
            <p id={`${ids}-error`} role="alert" className="mt-3 text-sm text-danger">
              {error}
            </p>
          )}

          <div className="mt-6 flex flex-wrap justify-end gap-3">
            <button
              ref={cancelRef}
              onClick={close}
              disabled={running}
              className="min-h-11 rounded-lg px-4 text-sm font-medium text-text-muted transition hover:text-text disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              onClick={deleteAccount}
              disabled={!confirmed || running}
              className="min-h-11 rounded-lg bg-danger px-4 text-sm font-medium text-danger-fg transition hover:brightness-90 disabled:opacity-50"
            >
              {running ? "Deleting…" : "Delete my account"}
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
