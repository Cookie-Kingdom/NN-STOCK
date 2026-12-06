import { redirect } from "next/navigation";
import { pagePath } from "@/lib/nav";

export default function BranchIndex() {
  // A branch signs in to its Stock page (`homeTab` in lib/accounts.ts).
  redirect(pagePath({ path: "/branch" }, "meatStock"));
}
