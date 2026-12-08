/**
 * Placeholder blocks for a page whose server data is still loading. Purely
 * presentational, so it renders on the server inside a route's loading.js.
 *
 * @param {object} props
 * @param {string} props.label - what's loading, for screen readers
 * @param {number} [props.rows]
 * @param {"list"|"form"} [props.variant]
 */
export default function PageSkeleton({ label, rows = 5, variant = "list" }) {
  return (
    <main
      className="min-h-screen bg-bg px-4 py-6 sm:px-6 sm:py-8"
      aria-busy="true"
    >
      <p role="status" className="sr-only">
        {label}
      </p>
      <div className="mx-auto max-w-3xl" aria-hidden="true">
        <div className="h-7 w-48 animate-pulse rounded-lg bg-card-hover" />
        <div className="mt-3 h-4 w-32 animate-pulse rounded bg-card-hover" />
        <div
          className={`mt-8 ${
            variant === "form" ? "grid grid-cols-1 gap-5 sm:grid-cols-2" : "space-y-3"
          }`}
        >
          {Array.from({ length: rows }, (_, i) => (
            <div
              key={i}
              className={`animate-pulse rounded-lg border border-border bg-card ${
                variant === "form" ? "h-11" : "h-20"
              }`}
            />
          ))}
        </div>
      </div>
    </main>
  );
}
