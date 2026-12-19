import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { createServer, loadEnv } from "vite";

// shortcut: SO output or empty default-box recipe only; branch/product consolidation needs a reviewed per-entry plan.
const args = process.argv.slice(2);
assert(
  args.every(
    (a) =>
      ["--apply", "--dry-run", "--map-default-box"].includes(a) ||
      a.startsWith("--plan="),
  ),
  "Unknown argument",
);
assert(
  !(args.includes("--apply") && args.includes("--dry-run")),
  "Choose apply or dry-run",
);
assert(
  args.filter((a) => a.startsWith("--plan=")).length <= 1,
  "One plan only",
);
const apply = args.includes("--apply");
const mapDefaultBox = args.includes("--map-default-box");
const planPath = args.find((a) => a.startsWith("--plan="))?.slice(7);
assert(!apply || planPath, "--apply requires an explicit plan");
assert(
  !mapDefaultBox || planPath,
  "--map-default-box requires an explicit plan with cookedId and revision",
);
const plan = planPath ? JSON.parse(fs.readFileSync(planPath, "utf8")) : null;
const env = { ...loadEnv("production", process.cwd(), ""), ...process.env };
const host = new URL(env.NEXT_PUBLIC_SUPABASE_URL).hostname;
assert.equal(
  host,
  "myyogfdspwwoupklaesi.supabase.co",
  "Unexpected database host",
);
const client = createClient(
  env.NEXT_PUBLIC_SUPABASE_URL,
  env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  {
    auth: { persistSession: false, autoRefreshToken: false },
  },
);
function checked(result) {
  if (result.error)
    throw new Error(
      `Database operation failed (${result.error.code || "unknown"})`,
    );
  return result.data;
}
checked(
  await client.auth.signInWithPassword({
    email: env.OWNER_EMAIL,
    password: env.OWNER_PASSWORD,
  }),
);
const row = checked(await client.rpc("load_app_state"))[0];
assert.equal(row.payload.version, 9);
const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  resolve: { alias: { "@": path.resolve("src") } },
});
try {
  const store = await server.ssrLoadModule("/src/lib/store.ts");
  const { productMeatKg } = await server.ssrLoadModule(
    "/src/lib/store/model.ts",
  );
  const before = row.payload;
  const types = store.meatTypes(before.config);
  const live = store.liveEntries(before);
  const cookedId = "meat-mx4eaojp";
  assert.equal(
    types.find((t) => t.id === cookedId)?.code,
    "CM-0001",
    "Existing cooked identity changed",
  );
  assert.equal(
    types.find((t) => t.id === cookedId)?.stage ?? "cooked",
    "cooked",
    "Selected CM identity is not cooked",
  );
  const rawIds = types
    .filter(
      (t) =>
        (t.stage ?? (t.code.startsWith("CM-") ? "cooked" : "raw")) === "raw",
    )
    .map((t) => t.id);
  const auditDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const branchRefs = live.filter(
    (e) =>
      [
        "daily",
        "opening",
        "receive",
        "transfer",
        "stockAdjust",
        "pay",
      ].includes(e.kind) &&
      Object.entries(e.values).some(([key, value]) =>
        rawIds.some(
          (id) =>
            key.endsWith(`.${id}`) ||
            value === id ||
            value === types.find((t) => t.id === id)?.code,
        ),
      ),
  );
  const shipments = store.shipments(before);
  console.log(
    JSON.stringify(
      {
        mode: apply ? "apply requested" : "dry-run",
        revision: row.revision,
        entryCount: before.entries.length,
        liveKinds: Object.fromEntries(
          [...new Set(live.map((e) => e.kind))].map((k) => [
            k,
            live.filter((e) => e.kind === k).length,
          ]),
        ),
        shipments: shipments.map((l) => ({
          lotId: l.id,
          input: l.values.meatType || "meat",
          output: l.values.outputMeatType || null,
        })),
        rawReferenceCandidates: branchRefs.map((e) => ({
          id: e.id,
          kind: e.kind,
          branch: e.branch,
          date: e.date,
        })),
        stock: types.map((t) => ({
          id: t.id,
          code: t.code,
          central: store.centralMeatStock(before, t.id).value,
          branches: store.branches.map((branch) => ({
            branch,
            remaining: store.branchItem(before, branch, t.id, auditDate)
              .remaining.value,
          })),
        })),
        implicitRawBoxRecipe:
          !store.products(before.config).find((p) => p.id === "box")?.items
            .size && Number(before.config.packKg) > 0,
      },
      null,
      2,
    ),
  );
  if (plan) {
    assert.deepEqual(Object.keys(plan).sort(), [
      "cookedId",
      "date",
      "expectedRevision",
      "shipments",
    ]);
    assert.equal(plan.cookedId, cookedId);
    assert.equal(
      plan.expectedRevision,
      row.revision,
      "Stale plan; audit and review again",
    );
    assert.match(plan.date, /^\d{4}-\d{2}-\d{2}$/);
    assert(plan.date <= auditDate, "Future migration date");
    assert(Array.isArray(plan.shipments));
    assert.equal(
      new Set(plan.shipments.map((s) => s.lotId)).size,
      plan.shipments.length,
      "Duplicate lot",
    );
    const pending = shipments.filter((l) => !l.values.outputMeatType);
    assert.deepEqual(
      plan.shipments.map((s) => s.lotId).sort(),
      pending.map((l) => l.id).sort(),
      "Map every live legacy SO, and no deleted SO",
    );
    if (!plan.shipments.length && !mapDefaultBox) {
      console.log(
        JSON.stringify({ validated: true, changes: 0, saved: false }),
      );
    } else {
      assert.equal(
        branchRefs.length,
        0,
        "Legacy raw references require a separate per-entry branch mapping",
      );
      let next = before;
      if (mapDefaultBox) {
        assert.equal(
          shipments.length,
          0,
          "Default box mapping requires no live SO",
        );
        assert.equal(
          store.entries(before, "smokeOrder").length,
          0,
          "Active SO notes require review",
        );
        assert.equal(
          plan.shipments.length,
          0,
          "Default box mapping cannot be combined with SO edits",
        );
        assert(
          !live.some(
            (e) =>
              e.role === "branch" ||
              [
                "receive",
                "daily",
                "opening",
                "sale",
                "influencerBox",
                "transfer",
                "transferReceive",
              ].includes(e.kind),
          ),
          "Active branch history requires explicit mapping",
        );
        assert.deepEqual(
          JSON.parse(before.config.products || "[]"),
          [],
          "Only the legacy default box is supported",
        );
        assert.deepEqual(
          JSON.parse(before.config.boxRecipe || "[]"),
          [],
          "Existing box recipe must not be replaced",
        );
        const box = store.products(before.config).find((p) => p.id === "box");
        assert(
          box && ![...box.items.keys()].some((id) => store.isMeatItem(id)),
          "Box already has an explicit meat component",
        );
        const kg = Number(before.config.packKg);
        assert(
          Number.isFinite(kg) && kg > 0 && Number.isFinite(kg * 1000),
          "Invalid default packKg",
        );
        assert.equal(
          productMeatKg(before.config, box),
          kg,
          "Unexpected default-box fallback",
        );
        const recipe = [{ id: cookedId, qty: kg * 1000 }];
        next = store.mutate(
          next,
          { role: "owner" },
          "config",
          { boxRecipe: JSON.stringify(recipe) },
          "",
          plan.date,
        );
        assert.deepEqual(JSON.parse(next.config.boxRecipe), recipe);
        const mappedBox = store
          .products(next.config)
          .find((p) => p.id === "box");
        assert.equal(
          productMeatKg(next.config, mappedBox),
          kg,
          "Box meat weight changed",
        );
        assert.equal(productMeatKg(next.config, mappedBox, cookedId), kg);
        for (const id of rawIds)
          assert.equal(productMeatKg(next.config, mappedBox, id), 0);
        console.log(
          JSON.stringify({
            candidateConfig: { boxRecipe: recipe },
            packKg: kg,
            grams: kg * 1000,
          }),
        );
      } else {
        assert.equal(
          typeof store.rawMeatTypeOf,
          "function",
          "Deploy raw/cooked domain contract first",
        );
        assert(
          !store
            .products(before.config)
            .some((p) =>
              rawIds.some((id) => productMeatKg(before.config, p, id) > 0),
            ),
          "Raw product recipe (including packKg fallback) requires explicit product mapping",
        );
      }
      for (const mapping of plan.shipments) {
        assert.deepEqual(Object.keys(mapping).sort(), [
          "entryId",
          "lotId",
          "rawId",
        ]);
        const lot = shipments.find((l) => l.id === mapping.lotId);
        assert(lot && rawIds.includes(mapping.rawId));
        const notes = store.entries(before, "smokeOrder", lot.id);
        assert.equal(notes.length, 1, "Multiple SO notes need manual review");
        assert.equal(notes[0].id, mapping.entryId);
        assert.equal(store.rawMeatTypeOf(lot), mapping.rawId);
        next = store.mutate(
          next,
          { role: "owner" },
          "entryEdit",
          {
            targetId: mapping.entryId,
            values: JSON.stringify({ outputMeatType: cookedId }),
            reason: "Classify legacy SO output as CM-0001; preserve raw input",
          },
          "",
          plan.date,
        );
        const migrated = next.lots.find((l) => l.id === lot.id);
        assert.equal(store.rawMeatTypeOf(migrated), mapping.rawId);
        assert.equal(
          migrated.values.outputMeatType,
          cookedId,
          "SO output missing from lot cache",
        );
        assert.equal(store.meatTypeOf(migrated), cookedId);
      }
      assert.deepEqual(
        next.entries.slice(0, before.entries.length),
        before.entries,
        "History changed",
      );
      assert.equal(
        next.entries.length - before.entries.length,
        plan.shipments.length + Number(mapDefaultBox),
      );
      assert.deepEqual(
        mapDefaultBox
          ? { ...next.config, boxRecipe: before.config.boxRecipe }
          : next.config,
        before.config,
      );
      for (const lot of before.lots) {
        const changed = next.lots.find((l) => l.id === lot.id);
        if (!plan.shipments.some((s) => s.lotId === lot.id))
          assert.deepEqual(changed, lot);
        else {
          const values = { ...changed.values };
          delete values.outputMeatType;
          assert.deepEqual(
            { ...changed, values },
            lot,
            "Unexpected lot change",
          );
        }
      }
      for (const lot of store.purchaseLots(before))
        assert.deepEqual(
          store.poInfo(next, lot.id),
          store.poInfo(before, lot.id),
        );
      for (const lot of shipments) {
        const oldInfo = { ...store.lotInfo(before, lot.id) };
        const newInfo = { ...store.lotInfo(next, lot.id) };
        delete oldInfo.lot;
        delete newInfo.lot;
        assert.deepEqual(newInfo, oldInfo, "SO quantities or costs changed");
      }
      assert.deepEqual(
        store.productCosts(next),
        store.productCosts(before),
        "Product costing changed",
      );
      assert.deepEqual(
        store.supplierBalances(next),
        store.supplierBalances(before),
      );
      for (const month of new Set(
        before.entries.map((e) => e.date.slice(0, 7)),
      ))
        assert.deepEqual(
          store.monthPl(next, month),
          store.monthPl(before, month),
          "Monthly totals changed",
        );
      const close = (a, b) =>
        assert(
          Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= 1e-8,
          "Stock changed",
        );
      close(
        types.reduce((n, t) => n + store.centralMeatStock(next, t.id).value, 0),
        types.reduce(
          (n, t) => n + store.centralMeatStock(before, t.id).value,
          0,
        ),
      );
      if (mapDefaultBox)
        for (const type of types)
          close(
            store.centralMeatStock(next, type.id).value,
            store.centralMeatStock(before, type.id).value,
          );
      const dates = new Set([
        ...before.entries.map((e) => e.date),
        plan.date,
        auditDate,
      ]);
      for (const branch of store.branches)
        for (const date of dates) {
          for (const key of [
            "opening",
            "autoReceived",
            "received",
            "used",
            "sold",
            "adjusted",
            "waste",
            "remaining",
          ]) {
            const total = (db) =>
              types.reduce(
                (n, t) =>
                  n + store.branchItem(db, branch, t.id, date)[key].value,
                0,
              );
            close(total(next), total(before));
          }
          for (const sheet of ["meat", "materials"])
            for (const item of store.sheetItems(before, sheet)) {
              if (mapDefaultBox || !types.some((t) => t.id === item.id))
                assert.deepEqual(
                  store.branchItem(next, branch, item.id, date),
                  store.branchItem(before, branch, item.id, date),
                );
            }
        }
      assert(
        Buffer.byteLength(JSON.stringify(next)) <= 2097152,
        "Payload exceeds RPC limit",
      );
      console.log(
        JSON.stringify({
          validated: true,
          changes: plan.shipments.length + Number(mapDefaultBox),
          saved: false,
        }),
      );
      if (apply) {
        const fresh = checked(await client.rpc("load_app_state"))[0];
        assert.equal(
          fresh.revision,
          row.revision,
          "Concurrent write; do not retry automatically",
        );
        assert.deepEqual(fresh.payload, before);
        fs.mkdirSync("artifacts", { recursive: true });
        const backup = `artifacts/cooked-meat-before-revision-${row.revision}.json`;
        fs.writeFileSync(
          backup,
          JSON.stringify({ ...row, migrationPlan: plan, mapDefaultBox }),
          { flag: "wx", mode: 0o600 },
        );
        assert.deepEqual(
          JSON.parse(fs.readFileSync(backup, "utf8")).payload,
          before,
        );
        checked(
          await client.rpc("save_app_state", {
            p_payload: next,
            p_expected_revision: row.revision,
          }),
        );
        const after = checked(await client.rpc("load_app_state"))[0];
        assert.deepEqual(
          after.payload,
          next,
          "Readback differs; inspect revision history before any further action",
        );
        assert.equal(Number(after.revision), Number(row.revision) + 1);
        console.log(
          JSON.stringify({ saved: true, revision: after.revision, backup }),
        );
      }
    }
  }
} finally {
  await server.close();
  await client.auth.signOut({ scope: "local" });
}
