import { Badge } from "@/components/atoms/Badge";
import { qty } from "@/lib/format";
import {
  meatTypes,
  stockStatuses,
  type Database,
  type InventoryGroup,
  type InventoryItem,
  type StockStatus,
} from "@/lib/store";

/** The Inventory page's four kinds of item. */
export const groupLabels: Record<InventoryGroup, string> = {
  meat: "เนื้อ",
  cooked: "เนื้อปรุงสุก",
  ingredient: "วัตถุดิบ",
  material: "วัสดุบรรจุภัณฑ์",
};

/** A quantity in the item's unit: "12.5 กก." (a −0 of a rounding as 0). */
export const amount = (n: number, unit: string) =>
  `${qty(n || 0)}${unit ? ` ${unit}` : ""}`;

/** How many days it lasts, to one decimal; "—" with no use. */
export const daysText = (days: number | null) =>
  days === null ? "—" : `${qty(Math.round(days * 10) / 10)} วัน`;

/** The code the item goes by: its MAT- / ING- code, or a meat's RM- / CM- code. */
export const codeOf = (db: Database, item: InventoryItem) =>
  item.code ||
  meatTypes(db.config).find((type) => type.id === item.id)?.code ||
  "";

const statusTones = {
  out: "danger",
  low: "warning",
  ok: "success",
} as const;

/** หมด red, ต่ำกว่าขั้นต่ำ amber, พอ green. */
export const StatusBadge = ({ status }: { status: StockStatus }) => (
  <Badge tone={statusTones[status]}>{stockStatuses[status]}</Badge>
);
