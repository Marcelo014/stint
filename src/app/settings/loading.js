import PageSkeleton from "@/app/components/ui/PageSkeleton";

// Settings now reads the profile on the server before rendering.
export default function Loading() {
  return <PageSkeleton label="Loading settings…" rows={4} />;
}
