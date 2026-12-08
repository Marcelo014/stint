import Link from "next/link";

/** The one site-wide footer: a quiet line with the privacy link. */
export default function SiteFooter() {
  return (
    <footer className="border-t border-border bg-bg px-4 py-6 sm:px-6">
      <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-text-subtle">
        <span>Stint</span>
        <Link
          href="/privacy"
          className="inline-flex min-h-9 items-center underline-offset-2 transition hover:text-text hover:underline"
        >
          Privacy
        </Link>
      </div>
    </footer>
  );
}
