import { describe, expect, it } from "vitest";
import { scopeDatabase } from "@/lib/role-scope";
import {
  adjustStock,
  branchSalesSummary,
  entries,
  finishedPrefix,
  giftBoxes,
  ingredientList,
  ledgerRows,
  mutate,
  pieces,
  plBetween,
  productCosts,
  productMoney,
  seed,
  soldItems,
  type Actor,
  type Database,
  type Values,
} from "@/lib/store";
import { skuBalance } from "@/lib/store/derived";
import { Quantity } from "@/lib/units";

/* Finished goods (PD-): rows of `ingredientList` under codes of their own, sold and given away
 * beside the products. */
const owner: Actor = { role: "owner" };
const minburi: Actor = { role: "branch", branch: "มีนบุรี" };
const day = "2026-12-01";
const box = finishedPrefix + "box";
const jar = finishedPrefix + "jar";
const config = (db: Database, values: Values) =>
  mutate(db, owner, "config", values, "", day);
const stocked = config(structuredClone(seed), {
  ingredientList: JSON.stringify([
    { id: "ing-rice", name: "ข้าวเหนียวดิบ", unit: "กก." },
    { id: box, name: "น้ำพริกกล่อง", unit: "กล่อง" },
    { id: jar, name: "น้ำพริกขวด", unit: "ขวด" },
  ]),
  productMoney: JSON.stringify([{ id: box, price: "59" }]),
});
const jot = (db: Database, kind: "sale" | "influencerBox", values: Values) =>
  mutate(db, minburi, kind, values, "", day);
const last = (db: Database) => db.entries.at(-1)!.values;

describe("finished goods", () => {
  it("run on PD codes of their own, and a rename keeps the code", () => {
    expect(ingredientList(stocked.config).map((i) => i.sku)).toEqual([
      "ING-0001",
      "PD-0001",
      "PD-0002",
    ]);
    const renamed = config(stocked, {
      ingredientList: JSON.stringify([
        ...ingredientList(stocked.config).map((i) =>
          i.id === box ? { ...i, name: "น้ำพริกตลับ" } : i,
        ),
        { id: finishedPrefix + "new", name: "ซอส", unit: "ขวด" },
        { id: "ing-salt", name: "เกลือ", unit: "กก." },
      ]),
    });
    expect(ingredientList(renamed.config).map((i) => [i.sku, i.name])).toEqual([
      ["ING-0001", "ข้าวเหนียวดิบ"],
      ["PD-0001", "น้ำพริกตลับ"],
      ["PD-0002", "น้ำพริกขวด"],
      ["PD-0003", "ซอส"],
      ["ING-0002", "เกลือ"],
    ]);
  });

  it("have a price that is a figure, which no branch is sent", () => {
    expect(productMoney(stocked.config, box).price).toBe(59);
    expect(() =>
      config(stocked, {
        productMoney: JSON.stringify([{ id: box, price: "แพง" }]),
      }),
    ).toThrow("ราคาขาย");
    const copy = scopeDatabase(stocked, ["มีนบุรี"]);
    expect(copy.config.productMoney).toBeUndefined();
    expect(soldItems(copy.config).map((p) => p.name)).toEqual(
      soldItems(stocked.config).map((p) => p.name),
    );
  });

  it("count in a sale, the branch's summary and a gift, whose cost is then not known", () => {
    const sold = jot(stocked, "sale", {
      [`product.${box}`]: "3",
      boxes: "2",
      lineMan: "877",
    });
    expect(last(sold).missing ?? "").not.toContain("boxes");
    expect(pieces(soldItems(sold.config), last(sold))).toEqual(
      Quantity.of(5, "ชิ้น"),
    );
    expect(plBetween(sold, day, day).boxes).toEqual(Quantity.of(5, "ชิ้น"));
    expect(
      JSON.stringify(branchSalesSummary(sold, "2026-12", "day")),
    ).toContain(box);
    // A gift of a finished good alone lacks no box.
    const given = jot(sold, "influencerBox", {
      influencer: "@a",
      shippingFee: "0",
      [`product.${jar}`]: "1",
    });
    expect(last(given).missing ?? "").not.toContain("boxes");
    expect(giftBoxes(given, "2026-12").boxes).toEqual(Quantity.of(1, "ชิ้น"));
    expect(productCosts(given).find((p) => p.id === jar)).toMatchObject({
      meat: null,
    });
  });

  it("bought on Accounting go into คลังกลาง under their PD code, a new name under the next one", () => {
    const buy = (db: Database, by: Actor, item: string) =>
      mutate(
        db,
        by,
        "expense",
        {
          itemType: "สินค้าสำเร็จรูป",
          item,
          qty: "10",
          amount: "590",
          purpose: "company",
          warehouse: "central",
        },
        "",
        day,
      );
    const known = buy(stocked, owner, "น้ำพริกกล่อง");
    expect(last(known).sku).toBe("PD-0001");
    expect(ingredientList(known.config)).toHaveLength(3);
    const held = (db: Database, sku: string) =>
      skuBalance(db, sku, "central", day);
    expect(held(known, "PD-0001")).toEqual(Quantity.of(10, "กล่อง"));
    // The Manager may add the row a purchase needs.
    const added = buy(known, { role: "manager" }, "ซอส");
    expect(last(added).sku).toBe("PD-0003");
    const row = ingredientList(added.config).at(-1)!;
    expect(row).toMatchObject({ sku: "PD-0003", name: "ซอส" });
    expect(row.id.startsWith(finishedPrefix)).toBe(true);
    expect(held(added, "PD-0003")).toEqual(Quantity.of(10, "ชิ้น"));
    // It costs the month as goods do.
    expect(plBetween(added, day, day)).toEqual(
      plBetween(
        ["น้ำพริกกล่อง", "ซอส"].reduce(
          (db, item) =>
            mutate(
              db,
              owner,
              "expense",
              {
                itemType: "วัตถุดิบ",
                item,
                qty: "10",
                amount: "590",
                purpose: "company",
                warehouse: "central",
              },
              "",
              day,
            ),
          stocked,
        ),
        day,
        day,
      ),
    );
  });

  it("follow a balance set, a move, its edit and its delete, none of which is money", () => {
    const at = (db: Database) =>
      ["central", "nn-x-prg"].map(
        (place) => skuBalance(db, "PD-0001", place, day).value,
      );
    const move = (db: Database, from: string, to: string, qty: string) =>
      mutate(
        db,
        owner,
        "transfer",
        { from, to, item: "น้ำพริกกล่อง", qty },
        "",
        day,
      );
    const set = adjustStock(
      stocked,
      owner,
      { sku: "PD-0001", place: "central", qty: "1000", note: "นับจริง" },
      day,
    );
    const sent = move(set, "central", "nn-x-prg", "100");
    const back = move(sent, "nn-x-prg", "central", "5");
    expect(at(back)).toEqual([905, 95]);
    const targetId = entries(back, "transfer").at(-1)!.id;
    const edited = mutate(
      back,
      owner,
      "entryEdit",
      { targetId, values: JSON.stringify({ qty: "10" }) },
      "",
      day,
    );
    expect(at(edited)).toEqual([910, 90]);
    expect(at(mutate(edited, owner, "void", { targetId }, "", day))).toEqual([
      900, 100,
    ]);
    // More back than the project holds is refused.
    expect(() =>
      mutate(
        back,
        owner,
        "entryEdit",
        { targetId, values: JSON.stringify({ qty: "101" }) },
        "",
        day,
      ),
    ).toThrow("ไม่พอ");
    expect(ledgerRows(edited)).toEqual(ledgerRows(stocked));
  });
});
