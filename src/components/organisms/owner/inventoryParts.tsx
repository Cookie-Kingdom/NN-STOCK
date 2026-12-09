import {
  meatTypes,
  type Database,
  type InventoryGroup,
  type InventoryItem,
} from "@/lib/store";

/** The Inventory page's four kinds of item. */
export const groupLabels: Record<InventoryGroup, string> = {
  meat: "เนื้อ",
  cooked: "เนื้อปรุงสุก",
  ingredient: "วัตถุดิบ",
  material: "วัสดุบรรจุภัณฑ์",
};

/** The code the item goes by: its MAT- / ING- code, or a meat's RM- / CM- code. */
export const codeOf = (db: Database, item: InventoryItem) =>
  item.code ||
  meatTypes(db.config).find((type) => type.id === item.id)?.code ||
  "";
