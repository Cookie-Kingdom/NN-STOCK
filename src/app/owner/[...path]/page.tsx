import { notFound, redirect } from "next/navigation";
import { movedTo, navFor, pagePath, pathsOf, tabAt } from "@/lib/nav";

const account = { path: "/owner", role: "owner" } as const;

/* Only the pages in the nav exist; anything else is a 404. No build-time list in `next dev`
 * on purpose (each page is rendered on its first visit and then served static): with one,
 * `next dev` rewrites .next/prerender-manifest.json as it first resolves each page, and the
 * sidebar's concurrent prefetches read it half-written ("Unexpected end of JSON input"). */
export const generateStaticParams = () =>
  process.env.NODE_ENV === "production"
    ? navFor(account).flatMap((tab) =>
        pathsOf(account, tab).map((path) => ({
          path: path.split("/").slice(2),
        })),
      )
    : [];

// ponytail: renders nothing, the layout's workspace reads the page from the URL.
export default async function OwnerPage({
  params,
}: PageProps<"/owner/[...path]">) {
  const path = (await params).path.join("/");
  if (tabAt(account, `/owner/${path}`)) return null;
  // An address from before the Phase 2 menu (/owner/log, /owner/nn-x-lm/lots).
  const old = movedTo(account, path);
  if (old) redirect(pagePath(account, old));
  notFound();
}
