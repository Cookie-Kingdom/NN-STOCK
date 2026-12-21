import { notFound, redirect } from "next/navigation";
import { navFor, oldProjectPath, pagePath, pages, tabAt } from "@/lib/nav";

const account = { path: "/manager", role: "manager" } as const;

// No build-time list in `next dev`: see src/app/owner/[...path]/page.tsx.
export const generateStaticParams = () =>
  process.env.NODE_ENV === "production"
    ? navFor(account)
        // A project's Finance is at any project's slug: rendered on its first visit.
        .filter((tab) => pages[tab].group !== "project")
        .map((tab) => ({ path: pagePath(account, tab).split("/").slice(2) }))
    : [];

// Renders nothing: the layout's workspace reads the page from the URL.
export default async function ManagerPage({
  params,
}: PageProps<"/manager/[...path]">) {
  const at = `/manager/${(await params).path.join("/")}`;
  if (tabAt(account, at)) return null;
  // Nerdnuea x Delivery's address when it was Nerdnuea x LINE MAN (/manager/nn-x-lm/lots).
  if (oldProjectPath(at) !== at) redirect(oldProjectPath(at));
  notFound();
}
