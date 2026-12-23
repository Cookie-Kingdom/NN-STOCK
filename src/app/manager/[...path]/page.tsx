import { notFound } from "next/navigation";
import { navFor, pagePath, tabAt, takesProject } from "@/lib/nav";

const account = { path: "/manager", role: "manager" } as const;

// No build-time list in `next dev`: see src/app/owner/[...path]/page.tsx.
export const generateStaticParams = () =>
  process.env.NODE_ENV === "production"
    ? navFor(account)
        // A page of any project is at that project's slug: rendered on its first visit.
        .filter((tab) => !takesProject(tab))
        .map((tab) => ({ path: pagePath(account, tab).split("/").slice(2) }))
    : [];

// Renders nothing: the layout's workspace reads the page from the URL.
export default async function ManagerPage({
  params,
}: PageProps<"/manager/[...path]">) {
  const at = `/manager/${(await params).path.join("/")}`;
  if (tabAt(account, at)) return null;
  notFound();
}
