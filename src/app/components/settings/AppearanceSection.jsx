"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "@/app/components/theme/ThemeProvider";
import { THEME_OPTIONS } from "@/lib/theme";
import { CARD_SIZE_OPTIONS, resolveCardSize } from "@/lib/cardSize";
import SaveIndicator from "@/app/components/ui/SaveIndicator";
import useSaveStatus, { errorFrom } from "@/app/components/ui/useSaveStatus";

/**
 * Appearance and Default Card Size.
 *
 * One component for two sections because both write to /api/profile and share
 * the save indicator. The profile itself is read once, by the settings page.
 *
 * The theme control reads its current value from ThemeProvider rather than
 * from the fetch below: the provider was already seeded with the server value
 * server-side, so the segmented control is correct on first paint.
 */
export default function AppearanceSection({ initialProfile }) {
  const router = useRouter();
  const { preference, setPreference } = useTheme();

  const [profile, setProfile] = useState(initialProfile);
  const saveStatus = useSaveStatus();

  // Segmented controls and selects save on change, not on blur.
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

  // A new default resizes every card without its own size. Dropping the
  // client router cache means the dashboard is re-rendered with it on the
  // next visit, rather than served from a copy made before the change.
  async function chooseDefaultCardSize(value) {
    if (await save({ default_card_size: value })) router.refresh();
  }

  // Apply locally first — the theme flips instantly and the write catches up.
  // A failed PATCH leaves this browser on the new theme and the stored value
  // behind, which beats making the user wait on a round trip to see a colour.
  function chooseTheme(value) {
    setPreference(value);
    save({ dark_mode_preference: value });
  }

  const defaultCardSize = resolveCardSize(null, profile?.default_card_size);

  return (
    <>
      <section className="mt-6 rounded-xl border border-border bg-card p-4 sm:p-6">
        <h2 className="text-lg font-semibold text-text">Appearance</h2>
        <p className="mt-1 text-sm text-text-muted">
          System follows your device&apos;s light or dark setting and changes
          with it.
        </p>

        <div
          role="radiogroup"
          aria-label="Theme"
          className="mt-4 inline-flex flex-wrap rounded-lg border border-border bg-bg p-1"
        >
          {THEME_OPTIONS.map((option) => {
            const selected = preference === option.value;
            return (
              <button
                key={option.value}
                role="radio"
                aria-checked={selected}
                onClick={() => chooseTheme(option.value)}
                className={`min-h-11 rounded-md px-4 text-sm font-medium transition ${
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

        {saveStatus.state === "error" && (
          <p className="mt-3 text-xs text-text-subtle">
            Your choice still applies on this device until you reload.
          </p>
        )}

        <SaveIndicator status={saveStatus} className="mt-4" />
      </section>

      <section className="mt-6 rounded-xl border border-border bg-card p-4 sm:p-6">
        <h2 className="text-lg font-semibold text-text">Default Card Size</h2>
        <p className="mt-1 text-sm text-text-muted">
          Every card that doesn&apos;t have its own size set uses this one. Pin
          a single card to a different size from its detail page.
        </p>
        <div className="mt-4">
          <select
            value={defaultCardSize}
            onChange={(e) => chooseDefaultCardSize(e.target.value)}
            aria-label="Default card size"
            className="min-h-11 w-full rounded-lg border border-border bg-bg px-3 text-sm text-text transition focus:border-accent sm:w-auto"
          >
            {CARD_SIZE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <dl className="mt-4 space-y-1.5 text-xs">
          {[
            ["Small", "Company, job title and status."],
            ["Medium", "Adds markers, reminders, round progress and dates."],
            ["Large", "Adds a notes preview, recruiter and deadline."],
          ].map(([size, shows]) => (
            <div key={size} className="flex gap-2">
              <dt className="w-16 shrink-0 font-medium text-text-muted">
                {size}
              </dt>
              <dd className="text-text-subtle">{shows}</dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  );
}
