"use client";

import { useId, useState } from "react";
import Modal from "@/app/components/ui/Modal";
import { todayLocalDate } from "@/lib/reminders";

const INPUT_CLASS =
  "min-h-11 w-full rounded-lg border border-border bg-bg px-3 text-sm text-text placeholder-text-subtle transition focus:border-accent";

export default function CreateCardModal({ statuses, onClose, onCreated, returnFocusRef }) {
  const [companyName, setCompanyName] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  // The user's own calendar day. toISOString() would be the UTC day, which is
  // already "tomorrow" on a US evening.
  const [dateApplied, setDateApplied] = useState(() => todayLocalDate());
  const [statusId, setStatusId] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const id = useId();
  const ids = {
    title: `${id}-title`,
    company: `${id}-company`,
    job: `${id}-job`,
    date: `${id}-date`,
    status: `${id}-status`,
    error: `${id}-error`,
  };

  // Defaults to the Applied preset until the user picks something else.
  // Derived rather than synced into state, so there's no cascading render.
  const defaultStatusId =
    statuses.find((s) => s.name === "Applied" && s.is_preset)?.id || "";
  const selectedStatusId = statusId || defaultStatusId;

  async function handleSubmit() {
    setError("");

    if (!companyName.trim() || !jobTitle.trim()) {
      setError("Company name and job title are required");
      return;
    }

    setSaving(true);

    try {
      const res = await fetch("/api/applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // No card_size: a new card follows the profile default until the
        // user pins one on the detail page.
        body: JSON.stringify({
          company_name: companyName.trim(),
          job_title: jobTitle.trim(),
          date_applied: dateApplied,
          status_id: selectedStatusId || undefined,
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(data.error || "Something went wrong");
        return;
      }

      onCreated(data.application);
    } catch {
      setError("Network error — try again");
    } finally {
      setSaving(false);
    }
  }

  // Enter in a text field submits, as a form would (the app has no <form>s).
  function submitOnEnter(e) {
    if (e.key === "Enter" && !saving) {
      e.preventDefault();
      handleSubmit();
    }
  }

  const describedBy = error ? ids.error : undefined;

  return (
    <Modal onClose={onClose} labelledBy={ids.title} returnFocusRef={returnFocusRef}>
      <h2 id={ids.title} className="text-lg font-semibold text-text">
        New Application
      </h2>

      <div className="mt-5 flex flex-col gap-4">
        <div>
          <label htmlFor={ids.company} className="mb-1 block text-sm font-medium text-text-muted">
            Company <span aria-hidden="true">*</span>
          </label>
          <input
            id={ids.company}
            type="text"
            required
            aria-required="true"
            aria-invalid={Boolean(error) && !companyName.trim()}
            aria-describedby={describedBy}
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            onKeyDown={submitOnEnter}
            placeholder="e.g. Google"
            className={INPUT_CLASS}
          />
        </div>

        <div>
          <label htmlFor={ids.job} className="mb-1 block text-sm font-medium text-text-muted">
            Job Title <span aria-hidden="true">*</span>
          </label>
          <input
            id={ids.job}
            type="text"
            required
            aria-required="true"
            aria-invalid={Boolean(error) && !jobTitle.trim()}
            aria-describedby={describedBy}
            value={jobTitle}
            onChange={(e) => setJobTitle(e.target.value)}
            onKeyDown={submitOnEnter}
            placeholder="e.g. Software Engineering Intern"
            className={INPUT_CLASS}
          />
        </div>

        <div>
          <label htmlFor={ids.date} className="mb-1 block text-sm font-medium text-text-muted">
            Date Applied
          </label>
          <input
            id={ids.date}
            type="date"
            value={dateApplied}
            onChange={(e) => setDateApplied(e.target.value)}
            className={INPUT_CLASS}
          />
        </div>

        <div>
          <label htmlFor={ids.status} className="mb-1 block text-sm font-medium text-text-muted">
            Status
          </label>
          <select
            id={ids.status}
            value={selectedStatusId}
            onChange={(e) => setStatusId(e.target.value)}
            className={INPUT_CLASS}
          >
            {statuses.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        {error && (
          <p id={ids.error} role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}

        <div className="mt-2 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 rounded-lg px-4 text-sm font-medium text-text-muted transition hover:text-text"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={saving}
            className="min-h-11 rounded-lg bg-accent px-5 text-sm font-medium text-accent-fg transition hover:bg-accent-hover disabled:opacity-50"
          >
            {saving ? "Saving..." : "Create"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
