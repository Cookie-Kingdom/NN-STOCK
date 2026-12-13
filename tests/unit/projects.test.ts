import { describe, expect, it } from "vitest";

import { accountById } from "@/lib/accounts";
import { fields } from "@/lib/forms";
import {
  inventoryOverview,
  mutate,
  purgeBlock,
  purgeConfigRow,
  salesChannels,
  seed,
  type Database,
} from "@/lib/store";
import {
  paragonProject,
  placeName,
  placesOf,
  pointOf,
  pointOpen,
  points,
  projectEnded,
  projectName,
  projectOfPoint,
  projects,
  shopProject,
} from "@/lib/store/model";
import { projectChoices } from "@/lib/store/ledger";
import { sampleData } from "@/lib/store/demo";

const owner = accountById("owner")!;
const on = "2026-12-10";
const save = (db: Database, list: unknown) =>
  mutate(db, owner, "config", { projects: JSON.stringify(list) }, "", on);
const stored = (db: Database) =>
  JSON.parse(db.config.projects) as {
    id: string;
    slug: string;
    points: { id: string }[];
  }[];
const booth = {
  name: "Nerdnuea x ICONSIAM",
  slug: "iconsiam",
  type: "booth",
  points: [
    {
      name: "บูธ ICONSIAM ชั้น G",
      from: "2026-12-20",
      to: "2026-12-27",
      channels: ["sales.cash", "sales.qr"],
    },
  ],
};

describe("Projects and points of sale (config.projects)", () => {
  it("seeds the delivery project with the branches and the Paragon booth", () => {
    const list = projects(seed.config);
    expect(list.map((p) => [p.id, p.name, p.slug, p.type])).toEqual([
      [shopProject, "เนิร์ดเนื้อ Delivery", "delivery", "delivery"],
      [paragonProject, "Nerdnuea x Paragon", "paragon", "booth"],
    ]);
    expect(list[0].points.map((pt) => [pt.id, pt.channels])).toEqual([
      ["ศาลาแดง", ["lineMan", "sales.grab"]],
      ["มีนบุรี", ["lineMan", "sales.grab"]],
    ]);
    expect(pointOf(seed.config, "pt-1")).toMatchObject({
      name: "บูธ Paragon Food Hall",
      from: "2026-12-01",
      to: "2026-12-14",
      project: paragonProject,
    });
    expect(placesOf(seed.config)).toEqual([
      "central",
      "ศาลาแดง",
      "มีนบุรี",
      "pt-1",
    ]);
    expect(projectOfPoint(seed.config, "มีนบุรี")?.id).toBe(shopProject);
    expect(projectName(seed.config, shopProject)).toBe("เนิร์ดเนื้อ Delivery");
    expect(projectName(seed.config, "อื่น")).toBe("อื่น");
    expect(placeName(seed.config, "pt-1")).toBe("บูธ Paragon Food Hall");
    expect(placeName(seed.config, "central")).toBe("คลังกลาง");
  });

  it("seeds four channels with how their money comes in", () => {
    expect(
      salesChannels(seed.config).map((c) => [c.key, c.gp, c.settle]),
    ).toEqual([
      ["lineMan", 10, "app"],
      ["sales.grab", 30, "app"],
      ["sales.cash", 0, "handover"],
      ["sales.qr", 0, "direct"],
    ]);
    // A row saved before settle reads as an app.
    expect(
      salesChannels({
        salesChannels: JSON.stringify([
          { key: "lineMan", name: "LM", gp: "5" },
        ]),
      })[0].settle,
    ).toBe("app");
  });

  it("tells open booths and ended projects by date", () => {
    const paragon = projects(seed.config)[1];
    expect(pointOpen(paragon.points[0], "2026-11-30")).toBe(false);
    expect(pointOpen(paragon.points[0], "2026-12-14")).toBe(true);
    expect(pointOpen({ from: "", to: "" }, "2020-01-01")).toBe(true);
    expect(projectEnded(paragon, "2026-12-14")).toBe(false);
    expect(projectEnded(paragon, "2026-12-15")).toBe(true);
    expect(projectEnded(projects(seed.config)[0], "2099-01-01")).toBe(false);
  });

  it("adds a project: its id is its slug, a new point gets the next pt- id", () => {
    const db = save(seed, [...stored(seed), booth]);
    const added = stored(db).at(-1)!;
    expect(added.id).toBe("iconsiam");
    expect(added.points[0].id).toBe("pt-2");
    expect(points(db.config).map((pt) => pt.id)).toContain("pt-2");
    // Saved back as read, the ids stay.
    const again = save(db, stored(db));
    expect(stored(again).at(-1)!.points[0].id).toBe("pt-2");
    // Offered to money and to stock.
    expect(projectChoices(db)).toContain("iconsiam");
    const purpose = fields("expense", db, owner).find(
      (f) => f.key === "purpose",
    );
    expect(purpose?.options).toContainEqual({
      value: "iconsiam",
      label: "Nerdnuea x ICONSIAM",
    });
    const warehouse = fields("expense", db, owner).find(
      (f) => f.key === "warehouse",
    );
    expect(warehouse?.options).toContainEqual({
      value: "pt-2",
      label: "บูธ ICONSIAM ชั้น G",
    });
    expect(inventoryOverview(db, on)[0]?.places.map((p) => p.place)).toEqual(
      placesOf(db.config),
    );
  });

  it("refuses a project it cannot read or route", () => {
    const list = stored(seed);
    const bad: [unknown, RegExp][] = [
      [[...list, { ...booth, slug: "ICON SIAM" }], /a-z 0-9/],
      [[...list, { ...booth, slug: "paragon" }], /ซ้ำ/],
      [[...list, { ...booth, slug: "inventory" }], /เป็นของหน้าอื่น/],
      [
        [...list, { ...booth, name: "nerdnuea x paragon" }],
        /มีรายการนี้อยู่แล้ว/,
      ],
      [[...list, { ...booth, type: "popup" }], /เลือกประเภท/],
      [
        [
          ...list,
          { ...booth, points: [{ ...booth.points[0], to: "2026-12-19" }] },
        ],
        /วันจบไม่ก่อนวันเริ่ม/,
      ],
      [
        [...list, { ...booth, points: [{ ...booth.points[0], from: "" }] }],
        /ต้องมีวันเริ่มและวันจบ/,
      ],
      [
        [...list, { ...booth, points: [{ ...booth.points[0], channels: [] }] }],
        /อย่างน้อย 1 ช่องทาง/,
      ],
      [
        [
          ...list,
          { ...booth, points: [{ ...booth.points[0], channels: ["x"] }] },
        ],
        /อย่างน้อย 1 ช่องทาง/,
      ],
      [
        [
          ...list,
          { ...booth, points: [{ ...booth.points[0], id: "ศาลาแดง" }] },
        ],
        /จุดขายอ่านรายการไม่ได้/,
      ],
      [[list[1]], /ศาลาแดง/],
    ];
    for (const [rows, message] of bad)
      expect(() => save(seed, rows)).toThrow(message);
  });

  it("keeps a point or a project a note names", () => {
    let db = save(seed, [...stored(seed), booth]);
    db = mutate(
      db,
      owner,
      "expense",
      {
        source: "transfer",
        itemType: "อื่นๆ",
        item: "ค่าเช่าบูธ",
        amount: "5000",
        purpose: "iconsiam",
        warehouse: "pt-2",
      },
      "",
      on,
    );
    const rows = stored(db);
    // Dropping the point, or the whole project.
    expect(() =>
      save(db, [...rows.slice(0, -1), { ...rows.at(-1), points: [] }]),
    ).toThrow(/มีบันทึก 1 รายการ/);
    expect(() => save(db, rows.slice(0, -1))).toThrow(/มีบันทึก 1 รายการ/);
    // Deleted (hidden) it may be; deleted for good it may not.
    db = save(db, [...rows.slice(0, -1), { ...rows.at(-1), removed: "1" }]);
    expect(projectChoices(db)).not.toContain("iconsiam");
    expect(purgeBlock(db, "projects", "iconsiam")).toMatch(/มีบันทึก 1 รายการ/);
    expect(purgeBlock(db, "projects", shopProject)).toBeTruthy();
    // An unused one goes for good.
    let empty = save(seed, [...stored(seed), { ...booth, removed: "1" }]);
    empty = purgeConfigRow(empty, owner, "projects", "iconsiam", on);
    expect(projects(empty.config).map((p) => p.id)).toEqual([
      shopProject,
      paragonProject,
    ]);
  });

  it("takes no hand-made id for a new project or point (review F1)", () => {
    const list = stored(seed);
    const bad: [unknown, RegExp][] = [
      [
        [...list, { ...booth, id: "company", slug: "company" }],
        /เป็นของหน้าอื่น/,
      ],
      [[...list, { ...booth, id: "other" }], /รหัสของ/],
      [
        [...list, { ...booth, points: [{ ...booth.points[0], id: "all" }] }],
        /รหัสจุดขาย/,
      ],
      [
        [
          ...list,
          { ...booth, points: [{ ...booth.points[0], id: "ไม่ระบุสาขา" }] },
        ],
        /รหัสจุดขาย/,
      ],
      ...["lots", "stock", "sales", "finance", "product", "log"].map(
        (slug): [unknown, RegExp] => [
          [...list, { ...booth, slug }],
          /เป็นของหน้าอื่น/,
        ],
      ),
    ];
    for (const [rows, message] of bad)
      expect(() => save(seed, rows)).toThrow(message);
    // A pt- id typed by hand is fine; held ids stay as they are.
    const db = save(seed, [
      ...list,
      { ...booth, points: [{ ...booth.points[0], id: "pt-9" }] },
    ]);
    expect(stored(db).at(-1)!.points[0].id).toBe("pt-9");
  });

  it("checks typed days on every point, a delivery's too (review A1)", () => {
    const list = stored(seed) as unknown as Record<string, unknown>[];
    const delivery = (pt: Record<string, string>) => [
      {
        ...list[0],
        points: [
          ...(list[0].points as object[]),
          { ...pt, channels: ["lineMan"] },
        ],
      },
      list[1],
    ];
    expect(() =>
      save(seed, delivery({ name: "ครัวใหม่", from: "2026-13-01" })),
    ).toThrow(/วันเริ่ม–วันจบ/);
    expect(() =>
      save(
        seed,
        delivery({ name: "ครัวใหม่", from: "2026-12-10", to: "2026-12-01" }),
      ),
    ).toThrow(/วันจบไม่ก่อนวันเริ่ม/);
    expect(() =>
      save(seed, delivery({ name: "ครัวใหม่", from: "2026-12-10" })),
    ).not.toThrow();
  });

  it("keeps a channel a point sells on (review A2)", () => {
    const db = mutate(
      seed,
      owner,
      "config",
      {
        salesChannels: JSON.stringify(
          JSON.parse(seed.config.salesChannels).map(
            (c: Record<string, string>) =>
              c.key === "sales.qr" ? { ...c, removed: "1" } : c,
          ),
        ),
      },
      "",
      on,
    );
    expect(purgeBlock(db, "salesChannels", "sales.qr")).toMatch(
      /มีจุดขาย 1 จุด/,
    );
  });

  it("keeps the branches' project, shown (review A3)", () => {
    const list = stored(seed);
    expect(() => save(seed, [{ ...list[0], removed: "1" }, list[1]])).toThrow(
      /โปรเจกต์ของสาขา/,
    );
  });

  it("names each point once over every project (review A4)", () => {
    const list = stored(seed);
    expect(() =>
      save(seed, [
        ...list,
        {
          ...booth,
          points: [{ ...booth.points[0], name: "บูธ paragon food hall" }],
        },
      ]),
    ).toThrow(/มีรายการนี้อยู่แล้ว/);
  });

  it("an edit keeps the removed project its note holds (review A5)", () => {
    let db = save(seed, [...stored(seed), booth]);
    db = mutate(
      db,
      owner,
      "expense",
      {
        source: "transfer",
        itemType: "อื่นๆ",
        item: "ค่าเช่าบูธ",
        amount: "5000",
        purpose: "iconsiam",
        warehouse: "central",
      },
      "",
      on,
    );
    const id = db.entries.at(-1)!.id;
    const rows = stored(db);
    db = save(db, [...rows.slice(0, -1), { ...rows.at(-1), removed: "1" }]);
    db = mutate(
      db,
      owner,
      "entryEdit",
      { targetId: id, values: JSON.stringify({ amount: "6000" }) },
      "",
      on,
    );
    expect(db.entries.at(-1)!.values["to.amount"]).toBe("6000");
  });

  it("the sample adds an ended Central World booth", () => {
    const db = sampleData("2026-09-09");
    const cw = projects(db.config).find((p) => p.id === "central-world")!;
    expect(cw.points[0]).toMatchObject({ id: "pt-2", rent: 15000 });
    expect(projectEnded(cw, "2026-09-09")).toBe(true);
  });
});
