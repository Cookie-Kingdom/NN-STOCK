import { notFound } from "next/navigation";
import { navFor, pagePath, tabAt } from "@/lib/nav";

const account = { path: "/manager", role: "manager" } as const;

// No build-time list in `next dev`: see src/app/owner/[...path]/page.tsx.
export const generateStaticParams = () =>
  process.env.NODE_ENV === "production"
    ? navFor(account).map((tab) => ({
        path: pagePath(account, tab).split("/").slice(2),
      }))
    : [];

// Renders nothing: the layout's workspace reads the page from the URL.
export default async function ManagerPage({
  params,
}: PageProps<"/manager/[...path]">) {
  if (tabAt(account, `/manager/${(await params).path.join("/")}`)) return null;
  notFound();
}
