"use client";

import { useState, useEffect, useId, useRef } from "react";
import { useRouter } from "next/navigation";
import Navbar from "@/app/components/Navbar";
import { ROUND_TYPES } from "@/lib/rounds";
import { CARD_SIZE_OPTIONS, resolveCardSize } from "@/lib/cardSize";
import { isHiredStatus } from "@/lib/statuses";
import HiredCelebration from "@/app/components/HiredCelebration";
import RemindersSection from "./RemindersSection";
import SaveIndicator from "@/app/components/ui/SaveIndicator";
import useSaveStatus, { errorFrom } from "@/app/components/ui/useSaveStatus";
import {
  localInputToTimestamp,
  timestampToLocalInput,
} from "@/lib/reminders";

const NEW_STATUS_COLOR = "#7A8C5E";
const NEW_STATUS_OPTION = "__new_status__";

const SOURCES = ["LinkedIn", "Handshake", "Referral", "Company site", "Cold email", "Other"];

/** null is a real choice here: "follow the profile default". */
const CARD_SIZE_OPTIONS_WITH_DEFAULT = [
  { value: null, label: "Default" },
  ...CARD_SIZE_OPTIONS,
];

/**
 * Columns the server derives from a field we PATCH, which must travel with it:
 * a status change brings back the joined status row, archiving stamps
 * archived_at/reason.
 */
const DERIVED_FIELDS = {
  status_id: ["statuses"],
  is_archived: ["archived_at", "archived_reason"],
};

/** `fields` plus their derived columns, picked from `row`. */
function pickFields(row, fields) {
  const out = {};
  for (const field of fields) {
    out[field] = row[field];
    for (const extra of DERIVED_FIELDS[field] || []) out[extra] = row[extra];
  }
  return out;
}

function omitKeys(obj, keys) {
  const next = { ...obj };
  for (const key of keys) delete next[key];
  return next;
}

const MARKER_CONFIG = {
  exclamation: { icon: "!", label: "Urgent", active: "bg-danger text-danger-fg", inactive: "bg-card-hover text-text-subtle" },
  star: { icon: "★", label: "Favorite", active: "bg-status-applied text-status-fg", inactive: "bg-card-hover text-text-subtle" },
  pin: { icon: "📌", label: "Pinned", active: "bg-accent text-accent-fg", inactive: "bg-card-hover text-text-subtle" },
  clock: { icon: "⏱", label: "Follow up", active: "bg-status-oa text-white", inactive: "bg-card-hover text-text-subtle" },
};

export default function ApplicationDetail({
  application: initial,
  statuses: initialStatuses,
  rounds: initialRounds,
  reminders: initialReminders,
  defaultCardSize,
}) {
  const router = useRouter();
  const [app, setApp] = useState(initial);
  const [markers, setMarkers] = useState(initial.card_markers || []);
  const [rounds, setRounds] = useState(initialRounds || []);
  const [statuses, setStatuses] = useState(initialStatuses || []);
  const [creatingStatus, setCreatingStatus] = useState(false);
  const [newStatusName, setNewStatusName] = useState("");
  const [newStatusColor, setNewStatusColor] = useState(NEW_STATUS_COLOR);
  const [statusError, setStatusError] = useState("");
  const [savingStatus, setSavingStatus] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [addingRound, setAddingRound] = useState(false);
  // Flipped only by a status change that lands on Hired, never by the row's
  // current value — otherwise every visit to a hired card would set it off.
  const [celebrate, setCelebrate] = useState(false);

  const saveStatus = useSaveStatus();
  // Per-field server error, shown next to the field. The field keeps what the
  // user typed so they can correct it.
  const [fieldErrors, setFieldErrors] = useState({});

  // Out-of-order protection. Every save takes the next number and stamps it
  // on each field it writes; a response may only touch fields whose newest
  // stamp is still its own. So a slow, older save of a field can't overwrite
  // a newer one — whichever order the responses arrive in.
  const saveSeq = useRef(0);
  const latestSeqByField = useRef({});
  // The row as the server last confirmed it, per field. Rollback target.
  const confirmed = useRef(initial);

  const deleteButtonRef = useRef(null);
  const refocusDelete = useRef(false);
  const fieldId = useId();

  const [companyName, setCompanyName] = useState(app.company_name);
  const [jobTitle, setJobTitle] = useState(app.job_title);
  const [dateApplied, setDateApplied] = useState(app.date_applied);
  const [jobUrl, setJobUrl] = useState(app.job_url || "");
  const [deadline, setDeadline] = useState(app.deadline || "");
  const [salary, setSalary] = useState(app.salary || "");
  const [recruiterName, setRecruiterName] = useState(app.recruiter_name || "");
  const [recruiterEmail, setRecruiterEmail] = useState(app.recruiter_email || "");
  const [source, setSource] = useState(app.source || "");
  const [notes, setNotes] = useState(app.notes || "");

  /**
   * PATCHes `updates` and applies the response, field by field.
   *
   * On failure, every field this save still owns rolls back to its last
   * confirmed value in `app` (which is what the status select and the card
   * size buttons render), and gets the server's message as a field error.
   * Text inputs have their own local state, so the typed value stays put.
   */
  function save(updates) {
    const fields = Object.keys(updates);
    const seq = ++saveSeq.current;
    for (const field of fields) latestSeqByField.current[field] = seq;
    const owned = () => fields.filter((f) => latestSeqByField.current[f] === seq);

    setFieldErrors((prev) => omitKeys(prev, fields));

    return saveStatus.track(async () => {
      let res = null;
      try {
        res = await fetch(`/api/applications/${app.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(updates),
        });
      } catch {
        // Network failure: handled as a failed response below.
      }

      if (!res?.ok) {
        const message = res
          ? await errorFrom(res)
          : "Couldn't reach Stint. Check your connection and try again.";
        const mine = owned();
        // Superseded by a newer save of the same field(s): this failure is
        // moot, and that newer save reports its own outcome.
        if (mine.length === 0) return true;

        setApp((prev) => ({ ...prev, ...pickFields(confirmed.current, mine) }));
        setFieldErrors((prev) => ({
          ...prev,
          ...Object.fromEntries(mine.map((f) => [f, message])),
        }));
        return { ok: false, error: message };
      }

      const data = await res.json();
      const mine = owned();
      if (mine.length === 0) return true;

      const fresh = {
        ...pickFields(data.application, mine),
        updated_at: data.application.updated_at,
      };
      confirmed.current = { ...confirmed.current, ...fresh };
      setApp((prev) => ({ ...prev, ...fresh }));
    });
  }

  // Rounds are their own rows — saving one never touches the application,
  // so changing a round can't move the application's status. Same
  // newest-wins rule, keyed by round and field.
  function saveRound(roundId, updates) {
    const fields = Object.keys(updates);
    const seq = ++saveSeq.current;
    const key = (f) => `round:${roundId}:${f}`;
    for (const field of fields) latestSeqByField.current[key(field)] = seq;
    const owned = () => fields.filter((f) => latestSeqByField.current[key(f)] === seq);

    return saveStatus.track(async () => {
      const res = await fetch(`/api/rounds/${roundId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
      });
      if (!res.ok) {
        if (owned().length === 0) return true;
        return { ok: false, error: await errorFrom(res) };
      }
      const data = await res.json();
      const mine = owned();
      if (mine.length === 0) return true;
      setRounds((prev) =>
        prev.map((r) => (r.id === roundId ? { ...r, ...pickFields(data.round, mine) } : r))
      );
    });
  }

  async function addRound() {
    setAddingRound(true);
    try {
      const res = await fetch(`/api/applications/${app.id}/rounds`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (res.ok) {
        const data = await res.json();
        setRounds((prev) => [...prev, data.round]);
      }
    } catch (err) {
      console.error("Add round failed:", err);
    } finally {
      setAddingRound(false);
    }
  }

  async function deleteRound(roundId) {
    try {
      const res = await fetch(`/api/rounds/${roundId}`, { method: "DELETE" });
      if (res.ok) setRounds((prev) => prev.filter((r) => r.id !== roundId));
    } catch (err) {
      console.error("Delete round failed:", err);
    }
  }

  // Compared against the last saved value, so a value that failed to save is
  // retried on the next blur even if it wasn't edited again.
  function handleBlur(field, value, original) {
    const trimmed = typeof value === "string" ? value.trim() : value;
    if (trimmed !== (original || "")) {
      save({ [field]: trimmed || null });
    }
  }

  /** onChange that also clears the field's error once the user edits it. */
  function editing(field, setter) {
    return (e) => {
      setter(e.target.value);
      if (fieldErrors[field]) setFieldErrors((prev) => omitKeys(prev, [field]));
    };
  }

  async function toggleMarker(markerType) {
    setMarkers((prev) => {
      const exists = prev.some((m) => m.marker_type === markerType);
      if (exists) return prev.filter((m) => m.marker_type !== markerType);
      return [...prev, { marker_type: markerType }];
    });

    try {
      const res = await fetch(`/api/applications/${app.id}/markers`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ marker_type: markerType }),
      });
      if (res.ok) {
        const data = await res.json();
        setMarkers(data.markers);
      }
    } catch (err) {
      console.error("Toggle marker failed:", err);
    }
  }

  async function createAndAssignStatus() {
    const name = newStatusName.trim();
    if (!name) return;

    setSavingStatus(true);
    setStatusError("");
    try {
      const res = await fetch("/api/statuses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, color_hex: newStatusColor }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusError(data.error || "Could not create status");
        return;
      }
      setStatuses((prev) => [...prev, data.status]);
      setCreatingStatus(false);
      setNewStatusName("");
      setNewStatusColor(NEW_STATUS_COLOR);
      // save() writes the PATCH response back, so app.statuses updates too
      save({ status_id: data.status.id });
    } catch (err) {
      console.error("Create status failed:", err);
      setStatusError("Could not create status");
    } finally {
      setSavingStatus(false);
    }
  }

  function handleStatusSelect(value) {
    if (value === NEW_STATUS_OPTION) {
      setStatusError("");
      setCreatingStatus(true);
      return;
    }
    const newStatus = statuses.find((s) => s.id === value);
    if (isHiredStatus(newStatus) && app.status_id !== value) setCelebrate(true);
    setApp((prev) => ({
      ...prev,
      status_id: value,
      statuses: newStatus || prev.statuses,
    }));
    save({ status_id: value });
  }

  useEffect(() => {
    if (!creatingStatus) return;
    function handleKey(e) {
      if (e.key === "Escape") setCreatingStatus(false);
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [creatingStatus]);

  async function handleDelete() {
    setDeleting(true);
    setDeleteError("");
    try {
      const res = await fetch(`/api/applications/${app.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        router.push("/");
        return;
      }
      setDeleteError(await errorFrom(res, "Couldn't delete this application. Try again."));
    } catch (err) {
      console.error("Delete failed:", err);
      setDeleteError("Couldn't reach Stint. Check your connection and try again.");
    }
    // Only reached on failure: the button has to work again.
    setDeleting(false);
  }

  function closeDeleteConfirm() {
    refocusDelete.current = true;
    setShowDeleteConfirm(false);
    setDeleteError("");
  }

  // Escape cancels the inline confirm; closing it puts focus back on the
  // "Delete this application" button instead of dropping it to <body>.
  useEffect(() => {
    if (!showDeleteConfirm) {
      if (refocusDelete.current) {
        refocusDelete.current = false;
        deleteButtonRef.current?.focus();
      }
      return;
    }
    function handleKey(e) {
      if (e.key !== "Escape") return;
      refocusDelete.current = true;
      setShowDeleteConfirm(false);
      setDeleteError("");
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [showDeleteConfirm]);

  const status = app.statuses;
  const orderedRounds = [...rounds].sort((a, b) => a.sort_order - b.sort_order);

  // The assigned status may be hidden, and hidden statuses aren't in the
  // list — fold it in so the select still shows what's actually set.
  const statusOptions = statuses.some((s) => s.id === app.status_id)
    ? statuses
    : [...statuses, status].filter(Boolean);

  return (
    <>
      <Navbar />
      <main className="min-h-screen bg-bg px-4 py-6 sm:px-6 sm:py-8">
        <div className="mx-auto max-w-3xl">
          <button
            onClick={() => router.push("/")}
            className="flex min-h-11 items-center text-sm text-text-muted transition hover:text-text"
          >
            ← Back to dashboard
          </button>

          {/* Company + Job Title */}
          <div className="mt-6">
            {/* Inline-edit headings: no visible label, so they're named for
                screen readers; the focus ring comes from the global
                :focus-visible rule. */}
            <input
              type="text"
              aria-label="Company name"
              aria-invalid={Boolean(fieldErrors.company_name)}
              aria-describedby={fieldErrors.company_name ? `${fieldId}-company_name-error` : undefined}
              value={companyName}
              onChange={editing("company_name", setCompanyName)}
              onBlur={() => handleBlur("company_name", companyName, app.company_name)}
              className="w-full rounded-md bg-transparent text-xl font-semibold text-text placeholder-text-subtle sm:text-2xl"
              placeholder="Company name"
            />
            <FieldError id={`${fieldId}-company_name-error`} message={fieldErrors.company_name} />
            <input
              type="text"
              aria-label="Job title"
              aria-invalid={Boolean(fieldErrors.job_title)}
              aria-describedby={fieldErrors.job_title ? `${fieldId}-job_title-error` : undefined}
              value={jobTitle}
              onChange={editing("job_title", setJobTitle)}
              onBlur={() => handleBlur("job_title", jobTitle, app.job_title)}
              className="mt-1 w-full rounded-md bg-transparent text-base text-text-muted placeholder-text-subtle sm:text-lg"
              placeholder="Job title"
            />
            <FieldError id={`${fieldId}-job_title-error`} message={fieldErrors.job_title} />
          </div>

          {app.is_archived && (
            <div className="mt-4 flex items-center gap-3 rounded-lg border border-dashed border-border bg-card px-4 py-3">
              <span className="rounded-full bg-card-hover px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-text-subtle">
                {app.archived_reason === "auto" ? "Auto-archived" : "Archived"}
              </span>
              <p className="text-sm text-text-muted">
                {app.archived_reason === "auto"
                  ? "Archived automatically after a spell of no activity. Restoring it brings it straight back."
                  : "This application is archived and hidden from your active list."}
              </p>
            </div>
          )}

          {/* Status + Markers row */}
          <div className="mt-6 flex flex-wrap items-center gap-4">
            {/* relative: the celebration is positioned against this control */}
            <div className="relative flex items-center gap-3">
              {status && (
                <span
                  className="inline-block h-3 w-3 shrink-0 rounded-full"
                  style={{ backgroundColor: status.color_hex }}
                />
              )}
              <HiredCelebration
                active={celebrate}
                onDone={() => setCelebrate(false)}
              />
              <select
                value={app.status_id || ""}
                onChange={(e) => handleStatusSelect(e.target.value)}
                aria-label="Status"
                aria-invalid={Boolean(fieldErrors.status_id)}
                aria-describedby={fieldErrors.status_id ? `${fieldId}-status_id-error` : undefined}
                className="min-h-11 rounded-lg border border-border bg-card px-3 text-sm text-text transition focus:border-accent"
              >
                {statusOptions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                    {s.is_hidden ? " (hidden)" : ""}
                  </option>
                ))}
                <option value={NEW_STATUS_OPTION}>+ New status</option>
              </select>
            </div>

            {/* Markers */}
            <div className="flex flex-wrap items-center gap-2">
              {Object.entries(MARKER_CONFIG).map(([type, config]) => {
                const active = markers.some((m) => m.marker_type === type);
                return (
                  <button
                    key={type}
                    onClick={() => toggleMarker(type)}
                    aria-pressed={active}
                    className={`min-h-9 rounded-full px-2.5 py-1 text-xs font-medium transition ${
                      active ? config.active : config.inactive
                    } hover:opacity-80`}
                    title={config.label}
                  >
                    {config.icon} {config.label}
                  </button>
                );
              })}
            </div>
          </div>

          <FieldError id={`${fieldId}-status_id-error`} message={fieldErrors.status_id} />

          {creatingStatus && (
            <div className="mt-3 rounded-lg border border-border bg-card p-3">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="color"
                  value={newStatusColor}
                  onChange={(e) => setNewStatusColor(e.target.value)}
                  aria-label="New status color"
                  className="h-9 w-10 cursor-pointer rounded-md border border-border bg-bg p-1"
                />
                <input
                  type="text"
                  value={newStatusName}
                  onChange={(e) => setNewStatusName(e.target.value)}
                  aria-label="New status name"
                  placeholder="New status name"
                  className="min-w-0 flex-1 rounded-lg border border-border bg-bg px-3 py-2 text-sm text-text placeholder-text-subtle transition focus:border-accent"
                />
                <button
                  onClick={createAndAssignStatus}
                  disabled={savingStatus || !newStatusName.trim()}
                  className="min-h-11 rounded-lg bg-accent px-4 text-sm font-medium text-accent-fg transition hover:bg-accent-hover disabled:opacity-50"
                >
                  {savingStatus ? "Creating..." : "Create & assign"}
                </button>
                <button
                  onClick={() => setCreatingStatus(false)}
                  className="min-h-11 px-2 text-sm text-text-muted transition hover:text-text"
                >
                  Cancel
                </button>
              </div>
              {statusError && (
                <p role="alert" className="mt-2 text-xs text-danger">{statusError}</p>
              )}
            </div>
          )}

          {/* Card size — "Default" is card_size = null, which keeps following
              Settings -> Default Card Size rather than pinning a value. */}
          <div className="mt-6">
            <p id={`${fieldId}-card-size`} className="mb-1.5 text-sm font-medium text-text-muted">
              Card size on the dashboard
            </p>
            <div
              role="group"
              aria-labelledby={`${fieldId}-card-size`}
              className="inline-flex flex-wrap rounded-lg border border-border bg-card p-1"
            >
              {CARD_SIZE_OPTIONS_WITH_DEFAULT.map((option) => {
                const selected = (app.card_size ?? null) === option.value;
                return (
                  <button
                    key={option.label}
                    onClick={() => save({ card_size: option.value })}
                    aria-pressed={selected}
                    className={`min-h-11 rounded-md px-3 text-sm font-medium transition ${
                      selected
                        ? "bg-accent text-accent-fg"
                        : "text-text-muted hover:text-text"
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 text-xs text-text-subtle">
              {app.card_size
                ? `This card is pinned to ${app.card_size}.`
                : `Following your default (${resolveCardSize(null, defaultCardSize)}).`}
            </p>
            <FieldError id={`${fieldId}-card_size-error`} message={fieldErrors.card_size} />
          </div>

          {/* Fields grid */}
          <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2">
            <Field label="Date Applied" error={fieldErrors.date_applied}>
              {(a11y) => (
                <input
                  {...a11y}
                  type="date"
                  value={dateApplied}
                  onChange={editing("date_applied", setDateApplied)}
                  onBlur={() => handleBlur("date_applied", dateApplied, app.date_applied)}
                  className="min-h-11 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-text transition focus:border-accent"
                />
              )}
            </Field>

            <Field label="Deadline" error={fieldErrors.deadline}>
              {(a11y) => (
                <input
                  {...a11y}
                  type="date"
                  value={deadline}
                  onChange={editing("deadline", setDeadline)}
                  onBlur={() => handleBlur("deadline", deadline, app.deadline)}
                  className="min-h-11 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-text transition focus:border-accent"
                />
              )}
            </Field>

            <Field label="Salary" error={fieldErrors.salary}>
              {(a11y) => (
                <input
                  {...a11y}
                  type="text"
                  value={salary}
                  onChange={editing("salary", setSalary)}
                  onBlur={() => handleBlur("salary", salary, app.salary)}
                  placeholder="e.g. $25/hr or $80,000"
                  className="min-h-11 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-text placeholder-text-subtle transition focus:border-accent"
                />
              )}
            </Field>

            <Field label="Source" error={fieldErrors.source}>
              {(a11y) => (
                <select
                  {...a11y}
                  value={source}
                  onChange={(e) => {
                    setSource(e.target.value);
                    save({ source: e.target.value || null });
                  }}
                  className="min-h-11 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-text transition focus:border-accent"
                >
                  <option value="">— Select —</option>
                  {SOURCES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              )}
            </Field>

            <Field label="Job URL" error={fieldErrors.job_url}>
              {(a11y) => (
                <input
                  {...a11y}
                  type="url"
                  value={jobUrl}
                  onChange={editing("job_url", setJobUrl)}
                  onBlur={() => handleBlur("job_url", jobUrl, app.job_url)}
                  placeholder="https://..."
                  className="min-h-11 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-text placeholder-text-subtle transition focus:border-accent"
                />
              )}
            </Field>

            <Field label="Recruiter Name" error={fieldErrors.recruiter_name}>
              {(a11y) => (
                <input
                  {...a11y}
                  type="text"
                  value={recruiterName}
                  onChange={editing("recruiter_name", setRecruiterName)}
                  onBlur={() => handleBlur("recruiter_name", recruiterName, app.recruiter_name)}
                  placeholder="e.g. Jane Smith"
                  className="min-h-11 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-text placeholder-text-subtle transition focus:border-accent"
                />
              )}
            </Field>

            <Field label="Recruiter Email" error={fieldErrors.recruiter_email}>
              {(a11y) => (
                <input
                  {...a11y}
                  type="email"
                  value={recruiterEmail}
                  onChange={editing("recruiter_email", setRecruiterEmail)}
                  onBlur={() => handleBlur("recruiter_email", recruiterEmail, app.recruiter_email)}
                  placeholder="e.g. jane@company.com"
                  className="min-h-11 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-text placeholder-text-subtle transition focus:border-accent"
                />
              )}
            </Field>
          </div>

          {/* Notes */}
          <div className="mt-8">
            <Field label="Notes" error={fieldErrors.notes}>
              {(a11y) => (
            <textarea
              {...a11y}
              value={notes}
              onChange={editing("notes", setNotes)}
              onBlur={() => handleBlur("notes", notes, app.notes)}
              rows={5}
              placeholder="Anything you want to remember about this application..."
              className="w-full resize-y rounded-lg border border-border bg-card px-3 py-2 text-sm text-text placeholder-text-subtle transition focus:border-accent"
            />
              )}
            </Field>
          </div>

          {/* Interview timeline */}
          <div className="mt-10">
            <h2 className="text-base font-semibold text-text">Interview timeline</h2>

            {orderedRounds.length === 0 ? (
              <p className="mt-2 text-sm text-text-subtle">
                No rounds yet — add one to start tracking this loop.
              </p>
            ) : (
              <ol className="mt-4 space-y-3">
                {orderedRounds.map((round, i) => (
                  <RoundRow
                    key={round.id}
                    round={round}
                    position={i + 1}
                    onSave={saveRound}
                    onDelete={() => deleteRound(round.id)}
                  />
                ))}
              </ol>
            )}

            <button
              onClick={addRound}
              disabled={addingRound}
              className="mt-4 min-h-11 rounded-lg border border-border bg-card px-4 text-sm font-medium text-text-muted transition hover:border-accent hover:text-text disabled:opacity-50"
            >
              {addingRound ? "Adding..." : "+ Add round"}
            </button>
          </div>

          <RemindersSection
            applicationId={app.id}
            reminders={initialReminders}
          />

          {/* Save indicator + Delete */}
          <div className="mt-12 flex flex-col gap-4 border-t border-border pt-6 sm:flex-row sm:items-center sm:justify-between">
            {/* Pinned to the viewport: the field being edited can be a long
                way above this footer, especially on a phone. */}
            <SaveIndicator status={saveStatus} floating />
            <div className="flex flex-wrap items-center gap-4 sm:ml-auto">
              <button
                onClick={() => save({ is_archived: !app.is_archived })}
                className="min-h-11 text-sm font-medium text-accent transition hover:text-accent-hover"
              >
                {app.is_archived ? "Restore to active" : "Archive"}
              </button>
              {!showDeleteConfirm ? (
                <button
                  ref={deleteButtonRef}
                  onClick={() => setShowDeleteConfirm(true)}
                  className="min-h-11 text-sm text-danger transition hover:brightness-90"
                >
                  Delete this application
                </button>
              ) : (
                <div className="flex flex-col items-start gap-2">
                  <div className="flex flex-wrap items-center gap-3">
                    <p className="text-sm text-text-muted">Permanently delete?</p>
                    <button
                      onClick={handleDelete}
                      disabled={deleting}
                      className="min-h-11 rounded-lg bg-danger px-4 text-sm font-medium text-danger-fg transition hover:brightness-90 disabled:opacity-50"
                    >
                      {deleting ? "Deleting..." : "Yes, delete"}
                    </button>
                    <button
                      // The safe choice takes focus, so a stray Enter can't delete.
                      autoFocus
                      onClick={closeDeleteConfirm}
                      className="min-h-11 px-2 text-sm text-text-muted transition hover:text-text"
                    >
                      Cancel
                    </button>
                  </div>
                  {deleteError && (
                    <p role="alert" className="text-sm text-danger">
                      {deleteError}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </main>
    </>
  );
}

/**
 * A labelled field. `children` is a render function handed the props that tie
 * the control to its label and error: spread them onto the input.
 */
function Field({ label, error, children }) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-text-muted">
        {label}
      </label>
      {children({
        id,
        "aria-invalid": Boolean(error),
        "aria-describedby": error ? errorId : undefined,
      })}
      <FieldError id={errorId} message={error} />
    </div>
  );
}

/** A field's save error. role="alert" so it's read out when it appears. */
function FieldError({ id, message }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="mt-1 text-xs text-danger">
      {message}
    </p>
  );
}

function RoundRow({ round, position, onSave, onDelete }) {
  // scheduled_date is TIMESTAMPTZ, so the input is datetime-local and the
  // value is converted both ways through the browser's own zone. Feeding a
  // raw ISO string to the input (or sending one back) is what shifts an
  // evening US-Eastern interview onto the following day.
  const [scheduledDate, setScheduledDate] = useState(
    round.scheduled_date ? timestampToLocalInput(round.scheduled_date) : ""
  );
  const [notes, setNotes] = useState(round.notes || "");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const removeRef = useRef(null);
  const refocusRemove = useRef(false);

  function cancelDelete() {
    refocusRemove.current = true;
    setConfirmDelete(false);
  }

  // Escape cancels; either way focus returns to "Remove".
  useEffect(() => {
    if (!confirmDelete) {
      if (refocusRemove.current) {
        refocusRemove.current = false;
        removeRef.current?.focus();
      }
      return;
    }
    function handleKey(e) {
      if (e.key !== "Escape") return;
      refocusRemove.current = true;
      setConfirmDelete(false);
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [confirmDelete]);

  function handleBlur(field, value, original) {
    const trimmed = typeof value === "string" ? value.trim() : value;
    if (trimmed !== (original || "")) {
      onSave(round.id, { [field]: trimmed || null });
    }
  }

  // Compared as instants, not strings: the same moment has many valid string
  // forms, and only a real change should trigger a save.
  function saveScheduledDate() {
    const next = scheduledDate ? localInputToTimestamp(scheduledDate) : null;
    const current = round.scheduled_date
      ? new Date(round.scheduled_date).getTime()
      : null;
    const nextMs = next ? new Date(next).getTime() : null;
    if (nextMs === current) return;
    onSave(round.id, { scheduled_date: next });
  }

  async function handleDelete() {
    setDeleting(true);
    await onDelete();
    setDeleting(false);
  }

  return (
    <li className="rounded-lg border border-border bg-card p-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-xs font-medium text-text-subtle">{position}</span>

        <select
          value={round.round_type || ROUND_TYPES[0]}
          onChange={(e) => onSave(round.id, { round_type: e.target.value })}
          aria-label={`Round ${position} type`}
          className="min-h-11 w-full rounded-lg border border-border bg-card px-3 text-sm text-text transition focus:border-accent sm:w-auto"
        >
          {ROUND_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>

        <input
          type="datetime-local"
          value={scheduledDate}
          onChange={(e) => setScheduledDate(e.target.value)}
          onBlur={saveScheduledDate}
          aria-label={`Round ${position} date and time`}
          className="min-h-11 w-full rounded-lg border border-border bg-card px-3 text-sm text-text transition focus:border-accent sm:w-auto"
        />

        <label className="flex min-h-11 items-center gap-2 text-sm text-text-muted">
          <input
            type="checkbox"
            checked={round.is_completed || false}
            onChange={(e) => onSave(round.id, { is_completed: e.target.checked })}
            className="h-4 w-4 rounded border-border accent-accent"
          />
          Completed
        </label>

        <div className="sm:ml-auto">
          {!confirmDelete ? (
            <button
              ref={removeRef}
              onClick={() => setConfirmDelete(true)}
              className="min-h-11 px-1 text-xs text-text-subtle transition hover:text-danger"
            >
              Remove
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-xs text-text-muted">Remove this round?</span>
              <button
                onClick={handleDelete}
                disabled={deleting}
                className="min-h-9 rounded-md bg-danger px-3 text-xs font-medium text-danger-fg transition hover:brightness-90 disabled:opacity-50"
              >
                {deleting ? "Removing..." : "Yes"}
              </button>
              <button
                autoFocus
                onClick={cancelDelete}
                className="min-h-9 px-2 text-xs text-text-muted transition hover:text-text"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      <textarea
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        onBlur={() => handleBlur("notes", notes, round.notes)}
        rows={2}
        aria-label={`Notes for round ${position}`}
        placeholder="Notes for this round..."
        className="mt-3 w-full resize-y rounded-lg border border-border bg-bg px-3 py-2 text-sm text-text placeholder-text-subtle transition focus:border-accent"
      />
    </li>
  );
}