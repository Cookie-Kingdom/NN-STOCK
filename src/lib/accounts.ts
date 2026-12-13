import { Beef, Building2, Store } from "lucide-react";
import type { ActingRole } from "@/lib/store";
import type { Tab } from "@/lib/nav";

/** A booth's point of sale (`pt-<n>` of config.projects) signs in as itself (2026-12-13). */
export type BoothId = `pt-${number}`;
export type AccountId = "owner" | "saladaeng" | "minburi" | BoothId;

export type Account = {
  id: AccountId;
  role: ActingRole;
  /** Set only for branch accounts — the point of sale (a branch, or a booth's `pt-<n>`) whose
   *  data this account may touch. */
  branch?: string;
  name: string;
  title: string;
  summary: string;
  path: string;
  homeTab: Tab;
  icon: typeof Beef;
};

const accounts: Account[] = [
  {
    id: "owner",
    role: "owner",
    name: "Owner",
    title: "เจ้าของร้าน",
    summary: "ดูสรุปของเดือน จดได้ทุกบันทึก และตั้งค่า",
    path: "/owner",
    homeTab: "overview",
    icon: Building2,
  },
  {
    id: "saladaeng",
    role: "branch",
    branch: "ศาลาแดง",
    name: "สาขาศาลาแดง",
    title: "ผู้ดูแลสาขา",
    summary: "จดยอดขาย รับของ และนับสต๊อกของสาขา",
    path: "/branch",
    homeTab: "sales",
    icon: Store,
  },
  {
    id: "minburi",
    role: "branch",
    branch: "มีนบุรี",
    name: "สาขามีนบุรี",
    title: "ผู้ดูแลสาขา",
    summary: "จดยอดขาย รับของ และนับสต๊อกของสาขา",
    path: "/branch",
    homeTab: "sales",
    icon: Store,
  },
];

const isBoothId = (id: string): id is BoothId => /^pt-\d+$/.test(id);

/** A branch, the Owner, or a booth point's account (`pt-<n>`: any point added in Settings; the
 *  server scopes it by its location's point_id). Its name until the profile's is read is the id:
 *  this file has no project list to look the point's name up in. */
export function accountById(id: string | null | undefined): Account | null {
  const fixed = accounts.find((account) => account.id === id);
  if (fixed || !id || !isBoothId(id)) return fixed ?? null;
  return {
    id,
    role: "branch",
    branch: id,
    name: `จุดขาย ${id}`,
    title: "พนักงานจุดขาย",
    summary: "จดยอดขาย รับของ และนับสต๊อกของจุดขาย",
    path: "/branch",
    homeTab: "sales",
    icon: Store,
  };
}
