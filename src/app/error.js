"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";

/**
 * Shown when a page throws while rendering. The real error is logged here
 * (and server-side); the user only gets a way forward.
 */
export default function Error({ error, reset }) {
  const headingRef = useRef(null);

  useEffect(() => {
    console.error(error);
    // Move focus here so keyboard and screen-reader users land on the message.
    headingRef.current?.focus();
  }, [error]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-bg px-4">
      <div className="max-w-md text-center">
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="text-2xl font-semibold tracking-tight text-text focus:outline-none"
        >
          Something went wrong
        </h1>
        <p className="mt-3 text-sm text-text-muted">
          This page couldn&apos;t load. Your data is safe. Try again, and if
          it keeps happening, reload the page.
        </p>
        {error?.digest && (
          <p className="mt-2 text-xs text-text-subtle">Reference: {error.digest}</p>
        )}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            onClick={() => reset()}
            className="min-h-11 rounded-lg bg-accent px-5 text-sm font-medium text-accent-fg transition hover:bg-accent-hover"
          >
            Try again
          </button>
          <Link
            href="/"
            className="flex min-h-11 items-center rounded-lg border border-border bg-card px-5 text-sm font-medium text-text-muted transition hover:text-text"
          >
            Back to dashboard
          </Link>
        </div>
      </div>
    </main>
  );
}
