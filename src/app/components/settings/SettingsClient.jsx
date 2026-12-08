"use client";

import { useState, useEffect, useId, useRef } from "react";
import Link from "next/link";
import Navbar from "@/app/components/Navbar";
import ProfileSection from "./ProfileSection";
import NotificationsSection from "./NotificationsSection";
import AutoArchiveSection from "./AutoArchiveSection";
import AppearanceSection from "./AppearanceSection";
import DeleteAccountSection from "./DeleteAccountSection";
import { SHORTCUTS } from "@/lib/shortcuts";
import SaveIndicator from "@/app/components/ui/SaveIndicator";
import useSaveStatus, { errorFrom } from "@/app/components/ui/useSaveStatus";

const DEFAULT_NEW_COLOR = "#7A8C5E";

export default function SettingsClient({ initialProfile }) {
  const [statuses, setStatuses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [newName, setNewName] = useState("");
  const [newColor, setNewColor] = useState(DEFAULT_NEW_COLOR);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const saveStatus = useSaveStatus();
  const newStatusId = useId();

  // include_hidden so hidden statuses can still be managed here
  useEffect(() => {
    fetch("/api/statuses?include_hidden=true")
      .then((r) => r.json())
      .then((d) => {
        setStatuses(d.statuses || []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  // Resolves true on success so a row can roll back on failure.
  function patchStatus(id, updates) {
    return saveStatus.track(async () => {
      const res = await fetch(`/api/statuses/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
      });
      if (!res.ok) return { ok: false, error: await errorFrom(res) };
      const data = await res.json();
      setStatuses((prev) => prev.map((s) => (s.id === id ? data.status : s)));
    });
  }

  // Sends the full ordered id list, so sort_order is renumbered 0..n with
  // no chance of colliding with rows left out of the request.
  function moveStatus(index, direction) {
    const target = index + direction;
    if (target < 0 || target >= statuses.length) return;

    const reordered = [...statuses];
    [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
    const previous = statuses;
    setStatuses(reordered);

    saveStatus.track(async () => {
      const res = await fetch("/api/statuses/reorder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: reordered.map((s) => s.id) }),
      });
      if (!res.ok) {
        setStatuses(previous);
        return { ok: false, error: await errorFrom(res) };
      }
      const data = await res.json();
      setStatuses(data.statuses);
    });
  }

  async function createStatus() {
    const name = newName.trim();
    if (!name) return;

    setCreating(true);
    setCreateError("");
    try {
      const res = await fetch("/api/statuses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, color_hex: newColor }),
      });
      const data = await res.json();
      if (res.ok) {
        setStatuses((prev) => [...prev, data.status]);
        setNewName("");
        setNewColor(DEFAULT_NEW_COLOR);
      } else {
        setCreateError(data.error || "Could not create status");
      }
    } catch (err) {
      console.error("Create status failed:", err);
      setCreateError("Could not create status");
    } finally {
      setCreating(false);
    }
  }

  async function deleteStatus(id) {
    try {
      const res = await fetch(`/api/statuses/${id}`, { method: "DELETE" });
      if (res.ok) {
        setStatuses((prev) => prev.filter((s) => s.id !== id));
        return null;
      }
      return await errorFrom(res, "Couldn't delete this status. Try again.");
    } catch (err) {
      console.error("Delete status failed:", err);
      return "Couldn't reach Stint. Check your connection and try again.";
    }
  }

  return (
    <>
      <Navbar />
      <main className="min-h-screen bg-bg px-4 py-6 sm:px-6 sm:py-8">
        <div className="mx-auto max-w-3xl">
          <h1 className="text-xl font-semibold tracking-tight text-text sm:text-2xl">
            Settings
          </h1>

          <ProfileSection initialProfile={initialProfile} />

          {/* Status Management */}
          <section className="mt-6 rounded-xl border border-border bg-card p-4 sm:p-6">
            <h2 className="text-lg font-semibold text-text">Statuses</h2>
            <p className="mt-1 text-sm text-text-muted">
              Manage preset and custom statuses. Presets can be hidden but not
              deleted.
            </p>
            {loading ? (
              <div className="mt-4 space-y-2">
                {[...Array(5)].map((_, i) => (
                  <div
                    key={i}
                    className="h-10 animate-pulse rounded-lg bg-bg"
                  />
                ))}
              </div>
            ) : (
              <div className="mt-4 space-y-2">
                {statuses.map((s, i) => (
                  <StatusRow
                    key={s.id}
                    status={s}
                    isFirst={i === 0}
                    isLast={i === statuses.length - 1}
                    onPatch={patchStatus}
                    onMoveUp={() => moveStatus(i, -1)}
                    onMoveDown={() => moveStatus(i, 1)}
                    onDelete={() => deleteStatus(s.id)}
                  />
                ))}
              </div>
            )}

            {/* New status */}
            <div className="mt-5 border-t border-border pt-5">
              <label
                htmlFor={newStatusId}
                className="mb-2 block text-sm font-medium text-text-muted"
              >
                New status
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="color"
                  value={newColor}
                  onChange={(e) => setNewColor(e.target.value)}
                  aria-label="New status color"
                  className="h-11 w-11 shrink-0 cursor-pointer rounded-md border border-border bg-bg p-1"
                />
                <input
                  id={newStatusId}
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") createStatus();
                  }}
                  aria-invalid={Boolean(createError)}
                  aria-describedby={createError ? `${newStatusId}-error` : undefined}
                  placeholder="e.g. Take-home"
                  className="min-h-11 min-w-0 flex-1 rounded-lg border border-border bg-bg px-3 text-sm text-text placeholder-text-subtle transition focus:border-accent"
                />
                <button
                  onClick={createStatus}
                  disabled={creating || !newName.trim()}
                  className="min-h-11 rounded-lg bg-accent px-4 text-sm font-medium text-accent-fg transition hover:bg-accent-hover disabled:opacity-50"
                >
                  {creating ? "Adding..." : "Add status"}
                </button>
              </div>
              {createError && (
                <p id={`${newStatusId}-error`} role="alert" className="mt-2 text-xs text-danger">
                  {createError}
                </p>
              )}
            </div>

            <SaveIndicator status={saveStatus} className="mt-4" />
          </section>

          <AppearanceSection initialProfile={initialProfile} />

          <NotificationsSection initialProfile={initialProfile} />

          <AutoArchiveSection initialProfile={initialProfile} />

          {/* Keyboard Shortcuts — rendered from SHORTCUTS, the same constant the
              dashboard bindings are documented against, so this list can't
              drift from what the keys actually do. */}
          <section className="mt-6 rounded-xl border border-border bg-card p-4 sm:p-6">
            <h2 className="text-lg font-semibold text-text">
              Keyboard Shortcuts
            </h2>
            <p className="mt-1 text-sm text-text-muted">
              Active on the dashboard. They never fire while you&apos;re typing
              in a field.
            </p>
            <div className="mt-4 space-y-2">
              {SHORTCUTS.map((shortcut) => (
                <div
                  key={shortcut.keys}
                  className="flex items-center justify-between gap-3"
                >
                  <span className="text-sm text-text-muted">
                    {shortcut.description}
                  </span>
                  <kbd className="shrink-0 rounded border border-border bg-bg px-2 py-0.5 text-xs font-mono text-text">
                    {shortcut.keys}
                  </kbd>
                </div>
              ))}
            </div>
          </section>

          <p className="mt-6 text-sm text-text-muted">
            What Stint stores and how to delete it:{" "}
            <Link
              href="/privacy"
              className="font-medium text-accent underline-offset-2 hover:text-accent-hover hover:underline"
            >
              Privacy policy
            </Link>
          </p>

          <DeleteAccountSection />
        </div>
      </main>
    </>
  );
}

function StatusRow({ status, isFirst, isLast, onPatch, onMoveUp, onMoveDown, onDelete }) {
  const [name, setName] = useState(status.name);
  const [color, setColor] = useState(status.color_hex);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const deleteRef = useRef(null);
  const refocusDelete = useRef(false);

  function cancelDelete() {
    refocusDelete.current = true;
    setConfirmDelete(false);
    setDeleteError("");
  }

  // Escape cancels the inline confirm; focus goes back to "Delete".
  useEffect(() => {
    if (!confirmDelete) {
      if (refocusDelete.current) {
        refocusDelete.current = false;
        deleteRef.current?.focus();
      }
      return;
    }
    function handleKey(e) {
      if (e.key !== "Escape") return;
      refocusDelete.current = true;
      setConfirmDelete(false);
      setDeleteError("");
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [confirmDelete]);

  // A rejected rename keeps the typed name in the box (the error is shown by
  // the section's indicator), so it can be corrected and blurred again.
  function saveName() {
    const trimmed = name.trim();
    if (!trimmed) {
      setName(status.name);
      return;
    }
    if (trimmed !== status.name) onPatch(status.id, { name: trimmed });
  }

  // A colour that failed to save snaps back to the stored one: unlike a name,
  // there's nothing to correct, and leaving it would misreport the status.
  async function saveColor() {
    if (color === status.color_hex) return;
    const ok = await onPatch(status.id, { color_hex: color });
    if (!ok) setColor(status.color_hex);
  }

  async function handleDelete() {
    setDeleting(true);
    setDeleteError("");
    const error = await onDelete();
    if (error) setDeleteError(error);
    setDeleting(false);
  }

  return (
    <div
      className={`flex flex-wrap items-center gap-3 rounded-lg bg-bg px-4 py-2.5 ${
        status.is_hidden ? "opacity-60" : ""
      }`}
    >
      {/* Reorder */}
      <div className="flex flex-col">
        <button
          onClick={onMoveUp}
          disabled={isFirst}
          aria-label={`Move ${status.name} up`}
          className="min-h-6 min-w-8 px-2 py-1 text-xs leading-none text-text-subtle transition hover:text-text disabled:opacity-30"
        >
          ▲
        </button>
        <button
          onClick={onMoveDown}
          disabled={isLast}
          aria-label={`Move ${status.name} down`}
          className="min-h-6 min-w-8 px-2 py-1 text-xs leading-none text-text-subtle transition hover:text-text disabled:opacity-30"
        >
          ▼
        </button>
      </div>

      <input
        type="color"
        value={color}
        onChange={(e) => setColor(e.target.value)}
        onBlur={saveColor}
        aria-label={`${status.name} color`}
        className="h-10 w-10 shrink-0 cursor-pointer rounded-md border border-border bg-card p-1"
      />

      {/* Presets keep their names; only custom statuses can be renamed */}
      {status.is_preset ? (
        <span className="min-w-0 flex-1 truncate text-sm font-medium text-text">
          {status.name}
        </span>
      ) : (
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={saveName}
          aria-label={`${status.name} name`}
          className="min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-2 py-1 text-sm font-medium text-text transition hover:border-border focus:border-accent"
        />
      )}

      {status.is_hidden && (
        <span className="rounded-full bg-card-hover px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-text-subtle">
          Hidden
        </span>
      )}

      <span className="text-xs text-text-subtle">
        {status.is_preset ? "Preset" : "Custom"}
      </span>

      <button
        onClick={() => onPatch(status.id, { is_hidden: !status.is_hidden })}
        className="min-h-9 px-1 text-xs font-medium text-accent transition hover:text-accent-hover"
      >
        {status.is_hidden ? "Show" : "Hide"}
      </button>

      {/* Presets can only be hidden, so no delete control for them */}
      {!status.is_preset &&
        (!confirmDelete ? (
          <button
            ref={deleteRef}
            onClick={() => setConfirmDelete(true)}
            className="min-h-9 px-1 text-xs text-text-subtle transition hover:text-danger"
          >
            Delete
          </button>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-text-muted">
              Delete? Its applications move to Applied.
            </span>
            <button
              onClick={handleDelete}
              disabled={deleting}
              className="min-h-9 rounded-md bg-danger px-3 text-xs font-medium text-danger-fg transition hover:brightness-90 disabled:opacity-50"
            >
              {deleting ? "Deleting..." : "Yes"}
            </button>
            <button
              autoFocus
              onClick={cancelDelete}
              className="min-h-9 px-2 text-xs text-text-muted transition hover:text-text"
            >
              Cancel
            </button>
            {deleteError && (
              <p role="alert" className="w-full text-xs text-danger">
                {deleteError}
              </p>
            )}
          </div>
        ))}
    </div>
  );
}
