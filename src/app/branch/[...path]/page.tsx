import { notFound, redirect } from "next/navigation";
import { movedTo, navFor, pathsOf, tabAt } from "@/lib/nav";

const account = { path: "/branch", role: "branch" } as const;

/* Only `<project slug>/<project page>` exists; anything else is a 404. The build lists the
 * delivery project's (the branches'); another slug is rendered on its first visit. No
 * build-time list in `next dev` on purpose (each page is rendered on its first visit and then
 * served static): with one, `next dev` rewrites .next/prerender-manifest.json as it first
 * resolves each page, and the sidebar's concurrent prefetches read it half-written
 * ("Unexpected end of JSON input"). */
export const generateStaticParams = () =>
  process.env.NODE_ENV === "production"
    ? navFor(account).flatMap((tab) =>
        pathsOf(account, tab).map((path) => ({
          path: path.split("/").slice(2),
        })),
      )
    : [];

// ponytail: renders nothing, the layout's workspace reads the page from the URL.
export default async function BranchPage({
  params,
}: PageProps<"/branch/[...path]">) {
  const path = (await params).path.join("/");
  if (tabAt(account, `/branch/${path}`)) return null;
  // An address from before (/branch/sales, /branch/nn-x-lm/daily-log).
  const moved = movedTo(account, path);
  if (moved) redirect(moved);
  notFound();
}
