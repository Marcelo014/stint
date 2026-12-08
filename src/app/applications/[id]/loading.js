import PageSkeleton from "@/app/components/ui/PageSkeleton";

// The detail page waits on the profile plus four queries before rendering.
export default function Loading() {
  return <PageSkeleton label="Loading application…" rows={8} variant="form" />;
}
