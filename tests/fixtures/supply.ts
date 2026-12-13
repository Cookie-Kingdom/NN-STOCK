import {
  centralPlace,
  inventoryItems,
  mutate,
  type Database,
  type Values,
} from "@/lib/store";

const owner = { role: "owner" as const };

/** `db` with seller `name` (credit `creditDays`) added to Settings on `date`. */
export const withSeller = (
  db: Database,
  name: string,
  creditDays = "",
  date = "2026-11-01",
) =>
  mutate(
    db,
    owner,
    "config",
    {
      suppliers: JSON.stringify([
        ...JSON.parse(db.config.suppliers || "[]"),
        { id: `sup-${name}`, name, creditDays },
      ]),
    },
    "",
    date,
  );

/** The first packaging item of `db`. */
export const firstMaterial = (db: Database) =>
  inventoryItems(db).find((i) => i.group === "material" && i.code)!;

/** A supply PO of `seller` to the central warehouse on `ordered`, received in full on
 *  `received`; returns the database and the PO's id. */
export function receivedPo(
  db: Database,
  seller: string,
  lines: Values[],
  ordered: string,
  received: string,
) {
  db = mutate(
    db,
    owner,
    "supplyOrder",
    { supplier: seller, to: centralPlace, lines: JSON.stringify(lines) },
    "",
    ordered,
  );
  const id = db.entries.at(-1)!.id;
  db = mutate(
    db,
    owner,
    "supplyReceive",
    {
      orderId: id,
      lines: JSON.stringify(lines.map(({ item, qty }) => ({ item, qty }))),
    },
    "",
    received,
  );
  return { db, id };
}
