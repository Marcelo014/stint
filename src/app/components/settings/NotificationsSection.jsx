"use client";

import { useState } from "react";
import { LEAD_TIME_OPTIONS } from "@/lib/reminders";
import SaveIndicator from "@/app/components/ui/SaveIndicator";
import useSaveStatus, { errorFrom } from "@/app/components/ui/useSaveStatus";

function leadLabel(days) {
  if (days === 0) return "On the day";
  if (days === 1) return "1 day before";
  return `${days} days before`;
}

export default function NotificationsSection({ initialProfile }) {
  const [profile, setProfile] = useState(initialProfile);
  const saveStatus = useSaveStatus();

  // Selects and toggles save on change, not on blur. They render from
  // `profile` (the last saved row), so a failed save shows the old value.
  function save(updates) {
    return saveStatus.track(async () => {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
      });
      if (!res.ok) return { ok: false, error: await errorFrom(res) };
      const data = await res.json();
      setProfile(data.profile);
    });
  }

  const enabled = profile?.email_notifications_enabled === true;

  return (
    <section className="mt-6 rounded-xl border border-border bg-card p-4 sm:p-6">
      <h2 className="text-lg font-semibold text-text">Notifications</h2>
      <p className="mt-1 text-sm text-text-muted">
        One daily email with interviews, deadlines and reminders that need you.
      </p>

      {(
        <>
          <div className="mt-5 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p id="email-reminders-label" className="text-sm text-text">
                Email reminders
              </p>
              <p id="email-reminders-hint" className="mt-0.5 text-xs text-text-muted">
                Sent once a day, and only when there&apos;s something to say.
              </p>
            </div>
            <button
              onClick={() => save({ email_notifications_enabled: !enabled })}
              role="switch"
              aria-checked={enabled}
              aria-labelledby="email-reminders-label"
              aria-describedby="email-reminders-hint"
              className={`relative h-6 w-11 shrink-0 rounded-full transition ${
                enabled ? "bg-accent" : "bg-border"
              }`}
            >
              <span
                className={`absolute top-0.5 h-5 w-5 rounded-full bg-card transition-all ${
                  enabled ? "left-[22px]" : "left-0.5"
                }`}
              />
            </button>
          </div>

          <div
            className={`mt-5 grid gap-4 border-t border-border pt-5 sm:grid-cols-2 ${
              enabled ? "" : "opacity-50"
            }`}
          >
            <LeadTimeField
              id="interview-lead"
              label="Interview reminders"
              value={profile.interview_reminder_days}
              disabled={!enabled}
              onChange={(days) => save({ interview_reminder_days: days })}
            />
            <LeadTimeField
              id="deadline-lead"
              label="Deadline reminders"
              value={profile.deadline_reminder_days}
              disabled={!enabled}
              onChange={(days) => save({ deadline_reminder_days: days })}
            />
          </div>

          {!enabled && (
            <p className="mt-3 text-xs text-text-subtle">
              Turn email reminders on to use these.
            </p>
          )}

          <SaveIndicator status={saveStatus} className="mt-5" />
        </>
      )}
    </section>
  );
}

function LeadTimeField({ id, label, value, disabled, onChange }) {
  return (
    <div>
      <label
        htmlFor={id}
        className="mb-1.5 block text-xs font-medium text-text-muted"
      >
        {label}
      </label>
      <select
        id={id}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-text transition focus:border-accent disabled:cursor-not-allowed"
      >
        {LEAD_TIME_OPTIONS.map((days) => (
          <option key={days} value={days}>
            {leadLabel(days)}
          </option>
        ))}
      </select>
    </div>
  );
}
