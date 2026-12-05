import { mutate, skuCatalogue, type Database } from "@/lib/store";

/** Financial scenarios register their items through Product before recording expenses. */
export const withSku = (db: Database, name: string, date: string) =>
  mutate(
    db,
    { role: "owner" },
    "config",
    {
      skuNames: JSON.stringify([
        ...skuCatalogue(db).filter(
          (item) => !item.material && !item.ingredient,
        ),
        { sku: "", name },
      ]),
    },
    "",
    date,
  );
