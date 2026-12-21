import { redirect } from "next/navigation";
import { pagePath } from "@/lib/nav";

export default function ManagerIndex() {
  redirect(pagePath({ path: "/manager" }, "accounting"));
}
