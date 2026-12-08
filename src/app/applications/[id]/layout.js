import { auth } from "@clerk/nextjs/server";
import { notFound } from "next/navigation";
import { getOwnedApplication } from "@/lib/applications";

/**
 * Ownership check for the detail route, done here rather than only in the
 * page: the page sits inside loading.js's Suspense boundary, and a notFound()
 * thrown after the skeleton has streamed can only return HTTP 200. A layout
 * renders outside that boundary, so a bad or foreign id gets a real 404.
 * The query is cached per request, so the page reuses this result.
 */
export default async function ApplicationLayout({ children, params }) {
  const { userId } = await auth();
  const { id } = await params;
  if (!(await getOwnedApplication(userId, id))) notFound();
  return children;
}
