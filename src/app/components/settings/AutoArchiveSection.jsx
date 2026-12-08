"use client";

import { useId, useState } from "react";
import SaveIndicator from "@/app/components/ui/SaveIndicator";
import useSaveStatus, { errorFrom } from "@/app/components/ui/useSaveStatus";

const PRESETS = [30, 60, 90];
const MIN_DAYS = 1;
const MAX_DAYS = 365;

export default function AutoArchiveSection({ initialProfile }) {
  const [profile, setProfile] = useState(initialProfile);
  const saveStatus = useSaveStatus();
  // Local validation message (out of range). Server errors go through the
  // shared indicator.
  const [error, setError] = useState("");
  const customId = useId();

  // Whether the custom field is showing is UI state, not a stored value: a
  // saved 45 is "custom", a saved 60 is a preset.
  const savedDays = initialProfile.auto_archive_days;
  const savedIsCustom = Boolean(savedDays) && !PRESETS.includes(savedDays);
  const [customOpen, setCustomOpen] = useState(savedIsCustom);
  const [customValue, setCustomValue] = useState(savedIsCustom ? String(savedDays) : "");

  function save(days) {
    setError("");
    return saveStatus.track(async () => {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ auto_archive_days: days }),
      });
      if (!res.ok) return { ok: false, error: await errorFrom(res) };
      const data = await res.json();
      setProfile(data.profile);
    });
  }

  function selectOff() {
    setCustomOpen(false);
    setCustomValue("");
    if (profile.auto_archive_days !== null) save(null);
  }

  function selectPreset(days) {
    setCustomOpen(false);
    setCustomValue("");
    if (profile.auto_archive_days !== days) save(days);
  }

  function openCustom() {
    setCustomOpen(true);
    setCustomValue(
      profile.auto_archive_days ? String(profile.auto_archive_days) : ""
    );
  }

  // Auto-save on blur, only if the value actually changed.
  function saveCustom() {
    const trimmed = customValue.trim();
    if (trimmed === "") return;

    const days = Number(trimmed);
    if (!Number.isInteger(days) || days < MIN_DAYS || days > MAX_DAYS) {
      setError(`Enter a whole number of days between ${MIN_DAYS} and ${MAX_DAYS}`);
      return;
    }
    setError("");
    if (days !== profile.auto_archive_days) save(days);
  }

  const current = profile?.auto_archive_days ?? null;
  const isOff = current === null;
  const activePreset = !customOpen && PRESETS.includes(current) ? current : null;

  return (
    <section className="mt-6 rounded-xl border border-border bg-card p-4 sm:p-6">
      <h2 className="text-lg font-semibold text-text">Auto-Archive</h2>
      <p className="mt-1 text-sm text-text-muted">
        Quietly archive applications with no activity for a while. Nothing is
        deleted, and anything with an upcoming interview is left alone.
      </p>

      {(
        <>
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <Choice label="Off" active={isOff && !customOpen} onClick={selectOff} />
            {PRESETS.map((days) => (
              <Choice
                key={days}
                label={`${days} days`}
                active={activePreset === days}
                onClick={() => selectPreset(days)}
              />
            ))}
            <Choice label="Custom" active={customOpen} onClick={openCustom} />
          </div>

          {customOpen && (
            <div className="mt-3 flex items-center gap-2">
              <input
                id={customId}
                type="number"
                min={MIN_DAYS}
                max={MAX_DAYS}
                value={customValue}
                onChange={(e) => {
                  setCustomValue(e.target.value);
                  setError("");
                }}
                onBlur={saveCustom}
                aria-describedby={`${customId}-unit${error ? ` ${customId}-error` : ""}`}
                aria-invalid={Boolean(error)}
                aria-label="Custom auto-archive days"
                className="min-h-11 w-24 rounded-lg border border-border bg-bg px-3 py-2 text-sm text-text transition focus:border-accent"
              />
              <span id={`${customId}-unit`} className="text-sm text-text-muted">
                days of no activity
              </span>
            </div>
          )}

          <p className="mt-3 text-xs text-text-subtle">
            {isOff
              ? "Auto-archive is off — nothing will be archived for you."
              : `Applications with no activity for ${current} days get archived on the next daily run.`}
          </p>

          {error && (
            <p id={`${customId}-error`} role="alert" className="mt-2 text-xs text-danger">
              {error}
            </p>
          )}

          <SaveIndicator status={saveStatus} className="mt-4" />
        </>
      )}
    </section>
  );
}

function Choice({ label, active, onClick }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={`min-h-11 rounded-lg px-3.5 text-sm font-medium transition ${
        active
          ? "bg-accent text-accent-fg"
          : "border border-border bg-bg text-text-muted hover:border-accent hover:text-text"
      }`}
    >
      {label}
    </button>
  );
}
