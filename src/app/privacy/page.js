import Link from "next/link";

export const metadata = {
  title: "Privacy — Stint",
  description: "What Stint stores, who it shares it with, and how to delete it.",
};

const LAST_UPDATED = "December 8, 2026";

/**
 * Public privacy policy — no sign-in needed (see src/proxy.js). The contact
 * address comes from CONTACT_EMAIL so it can be set per deployment.
 */
export default function PrivacyPage() {
  // Unset: every mention of a contact address is left out, never a
  // placeholder.
  const contact = process.env.CONTACT_EMAIL?.trim() || null;

  return (
    <main className="min-h-screen bg-bg px-4 py-10 sm:px-6 sm:py-16">
      <article className="mx-auto max-w-2xl text-sm leading-relaxed text-text-muted sm:text-base">
        <Link href="/" className="text-sm font-medium text-text-muted transition hover:text-text">
          ← Stint
        </Link>
        <h1 className="mt-6 text-2xl font-semibold tracking-tight text-text sm:text-3xl">
          Privacy
        </h1>
        <p className="mt-2 text-xs text-text-subtle">Last updated {LAST_UPDATED}</p>

        <p className="mt-6">
          Stint is a job application tracker. This page explains, in plain
          language, what it keeps about you and why. The short version: it
          stores what you put in, uses it only to run Stint for you, and never
          sells it or shows you ads.
        </p>

        <Section title="What Stint stores">
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              <strong className="text-text">Your applications</strong> — company,
              job title, link, dates, salary, recruiter name and email, source,
              notes, markers, interview rounds, and a history of status changes.
            </li>
            <li>
              <strong className="text-text">Your statuses</strong> — the presets
              and any you create, with their colours and order.
            </li>
            <li>
              <strong className="text-text">Reminders</strong> — the dates and
              messages you set, and whether each one has been sent.
            </li>
            <li>
              <strong className="text-text">Your profile and settings</strong> —
              display name, username, the links you add, whether to hide your
              photo, theme, card size, email and auto-archive preferences.
            </li>
            <li>
              <strong className="text-text">Share settings</strong> — whether
              your public share card is on, which stats it shows, and its link.
              Only what you choose to show is visible to people with the link.
            </li>
          </ul>
        </Section>

        <Section title="Who handles it">
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              <strong className="text-text">Clerk</strong> handles sign-in. Your
              email address, password or Google sign-in, and account photo live
              with Clerk, not in Stint&apos;s database.
            </li>
            <li>
              <strong className="text-text">Supabase</strong> hosts the database
              that holds everything listed above.
            </li>
            <li>
              <strong className="text-text">Resend</strong> sends the daily
              reminder email, if you have it turned on. It receives your email
              address and the content of that email.
            </li>
            <li>
              <strong className="text-text">Vercel</strong> hosts the website and
              keeps standard server logs.
            </li>
          </ul>
          <p className="mt-3">
            These services process data only to provide their part of Stint.
          </p>
        </Section>

        <Section title="The Chrome extension">
          <p>
            The extension does nothing until you click its icon. Then it reads
            the job page in the tab you&apos;re on — title, company, salary,
            deadline and the page address — to fill in the save form. It
            doesn&apos;t read other tabs, your browsing history, or pages you
            don&apos;t save from. Nothing is sent to Stint until you press Save.
          </p>
          <p className="mt-3">
            It uses the browser&apos;s cookie permission for one thing: to pick
            up your existing Stint sign-in, so you don&apos;t have to sign in
            again inside the extension. It doesn&apos;t read any other
            site&apos;s cookies.
          </p>
        </Section>

        <Section title="What Stint doesn't do">
          <p>
            No selling or renting your data, no ads, no ad trackers, and no
            sharing with anyone beyond the services above.
          </p>
        </Section>

        <Section title="Deleting your data">
          <p>
            You can delete any application, reminder, status or link yourself
            at any time, and turn your share card off in Settings. To delete
            your whole account, go to Settings → Delete account. This
            immediately removes your account and everything in it from
            Stint&apos;s database and signs you out. Our hosting providers&apos;
            routine backups expire on their own schedule.
          </p>
        </Section>

        <Section title="Questions">
          <p>
            {contact && (
              <>
                Email{" "}
                <a
                  href={`mailto:${contact}`}
                  className="font-medium text-accent underline underline-offset-2 hover:text-accent-hover"
                >
                  {contact}
                </a>
                .{" "}
              </>
            )}
            If this policy changes, the date at the top will too.
          </p>
        </Section>
      </article>
    </main>
  );
}

function Section({ title, children }) {
  return (
    <section className="mt-8">
      <h2 className="mb-2 text-base font-semibold text-text sm:text-lg">{title}</h2>
      {children}
    </section>
  );
}
