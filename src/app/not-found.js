import Link from "next/link";

export const metadata = {
  title: "Not found — Stint",
};

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-bg px-4">
      <div className="max-w-md text-center">
        <p className="text-sm font-medium text-text-subtle">404</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-text">
          We couldn&apos;t find that page
        </h1>
        <p className="mt-3 text-sm text-text-muted">
          It may have been deleted, or the link is wrong.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex min-h-11 items-center rounded-lg bg-accent px-5 text-sm font-medium text-accent-fg transition hover:bg-accent-hover"
        >
          Back to Stint
        </Link>
      </div>
    </main>
  );
}
