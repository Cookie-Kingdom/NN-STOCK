import { beforeEach, expect, test, vi } from "vitest";
import {
  checkForUpdates,
  databaseLoaded,
  latestDatabase,
  resetDatabase,
  saveDatabase,
  saveDatabaseOrConflict,
  setSaveAppendOnly,
} from "@/lib/persistence";
import {
  seed,
  materialList,
  mutate,
  meatTypes,
  products,
  type Database,
  type Entry,
  type Values,
  type EntryKind,
} from "@/lib/store";
import { productMeatKg } from "@/lib/store/model";

const mocks = vi.hoisted(() => ({
  maybeSingle: vi.fn(),
  rpc: vi.fn(),
  authEvent: (() => {}) as (
    event: string,
    session?: { user: { id: string } },
  ) => void,
}));

vi.mock("@/lib/supabase/browser", () => ({
  createClient: () => ({
    /* Reads go through load_app_state / app_state_revision (the server scopes a branch's
     * copy); `maybeSingle` stands for the one app_state row they read. */
    rpc: async (name: string, args?: unknown) => {
      if (name === "load_app_state") {
        const result = await mocks.maybeSingle();
        return { ...result, data: result?.data ? [result.data] : [] };
      }
      if (name === "app_state_revision") {
        const result = await mocks.maybeSingle();
        return { ...result, data: result?.data?.revision ?? null };
      }
      return mocks.rpc(name, args);
    },
    auth: {
      getSession: async () => ({ data: { session: null } }),
      onAuthStateChange: (callback: typeof mocks.authEvent) => {
        mocks.authEvent = callback;
      },
    },
  }),
}));

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const entry = (values: Values, kind: EntryKind = "sale"): Entry => ({
  id: crypto.randomUUID(),
  kind,
  role: "branch",
  lotId: "",
  branch: "ศาลาแดง",
  date: "2026-09-09",
  at: "",
  values,
});
async function signInWithRow(row: unknown) {
  mocks.maybeSingle.mockResolvedValueOnce({ data: row, error: null });
  mocks.authEvent("SIGNED_IN");
  await settle();
}

beforeEach(() => {
  mocks.maybeSingle.mockReset();
  mocks.rpc.mockReset();
  mocks.authEvent("SIGNED_OUT");
});

test("nothing counts as loaded until a payload has landed", async () => {
  expect(databaseLoaded()).toBe(false);
  await signInWithRow({ revision: 1, payload: seed });
  expect(databaseLoaded()).toBe(true);
  mocks.authEvent("SIGNED_OUT");
  expect(databaseLoaded()).toBe(false);
});

test("loading a v9 payload keeps its history and fills missing settings from the seed", async () => {
  const sale = entry({ boxes: "2" });
  await signInWithRow({
    revision: 3,
    payload: {
      version: 9,
      lots: [
        {
          id: "S1",
          poId: "SH-1",
          kind: "shipment",
          values: {},
          config: {},
        },
      ],
      config: { boxPrice: "999" },
      entries: [sale],
    },
  });
  const db = latestDatabase();
  expect(db.version).toBe(9);
  expect(db.entries).toEqual([sale]);
  expect(db.lots[0].kind).toBe("shipment");
  expect(db.config).toEqual({
    ...seed.config,
    boxPrice: "999",
    boxRecipe: "[]",
    meatTypes: JSON.stringify([
      { id: "meat", code: "RM-0001", name: "เนื้อ", stage: "raw" },
    ]),
  });
});

test("legacy v9 missing recipe and meat types keeps raw packKg fallback, while an explicit new seed stays cooked", async () => {
  await signInWithRow({
    revision: 1,
    payload: { version: 9, lots: [], entries: [], config: { packKg: "0.25" } },
  });
  const legacy = latestDatabase();
  expect(meatTypes(legacy.config).map((row) => [row.id, row.stage])).toEqual([
    ["meat", "raw"],
  ]);
  expect(productMeatKg(legacy.config, products(legacy.config)[0], "meat")).toBe(
    0.25,
  );
  expect(
    productMeatKg(legacy.config, products(legacy.config)[0], "meat-cooked"),
  ).toBe(0);

  await signInWithRow({
    revision: 2,
    payload: { version: 9, lots: [], entries: [] },
  });
  expect(meatTypes(latestDatabase().config).map((row) => row.stage)).toEqual([
    "raw",
  ]);
  expect(latestDatabase().config.boxRecipe).toBe("[]");

  await signInWithRow({ revision: 3, payload: seed });
  const fresh = latestDatabase();
  expect(fresh.config).toEqual(seed.config);
  expect(
    productMeatKg(fresh.config, products(fresh.config)[0], "meat-cooked"),
  ).toBe(0.12);
  expect(productMeatKg(fresh.config, products(fresh.config)[0], "meat")).toBe(
    0,
  );
});

test("a payload from before v9 falls back to the seed", async () => {
  await signInWithRow({
    revision: 1,
    payload: { version: 9, lots: [], entries: [entry({ boxes: "1" })] },
  });
  expect(latestDatabase().entries).toHaveLength(1);
  await signInWithRow({
    revision: 2,
    payload: { version: 7, lots: [], entries: [entry({ boxes: "1" })] },
  });
  expect(latestDatabase()).toBe(seed);
});

test("a save on top of a pre-v9 payload sends the whole database, so the server refuses it", async () => {
  const old = entry({ boxes: "1" });
  await signInWithRow({
    revision: 4,
    payload: { version: 7, lots: [], entries: [old] },
  });
  mocks.rpc.mockResolvedValueOnce({ data: [{ revision: 5 }], error: null });
  const added = entry({ boxes: "2" });
  await saveDatabase({ ...latestDatabase(), entries: [added] });
  // Not spliced onto the v7 history: without `old` the append-only guard rejects it.
  expect(mocks.rpc.mock.lastCall![1].p_payload).toMatchObject({
    version: 9,
    entries: [added],
  });
});

test("the first sign-in creates the row from the seed", async () => {
  mocks.rpc.mockResolvedValueOnce({
    data: [{ payload: seed, revision: 1 }],
    error: null,
  });
  await signInWithRow(null);
  expect(mocks.rpc).toHaveBeenCalledWith("save_app_state", {
    p_payload: seed,
    p_expected_revision: null,
  });
});

test("saving strips attachment bytes, updates the cache first and sends the known revision", async () => {
  await signInWithRow({ revision: 7, payload: seed });
  mocks.rpc.mockResolvedValueOnce({ data: [{ revision: 8 }], error: null });
  mocks.rpc.mockResolvedValueOnce({ data: [{ revision: 9 }], error: null });
  const db: Database = {
    ...seed,
    entries: [
      entry({
        attachment: "inv.pdf",
        attachmentData: "data:application/pdf;base64,AA==",
      }),
    ],
  };
  const saved = saveDatabase(db);
  expect(latestDatabase().entries[0].values).toEqual({ attachment: "inv.pdf" });
  await settle();
  await expect(saved).resolves.toBe(true);
  expect(mocks.rpc).toHaveBeenLastCalledWith("save_app_state", {
    p_payload: latestDatabase(),
    p_expected_revision: 7,
  });
  saveDatabase(db);
  await settle();
  expect(mocks.rpc).toHaveBeenLastCalledWith(
    "save_app_state",
    expect.objectContaining({ p_expected_revision: 8 }),
  );
});

test("saving sends the stored history back untouched and appends only the new entries", async () => {
  const smoke = entry({ inputKg: "5", postSmokeKg: "4" }, "smoke");
  const config = { boxPrice: "999" };
  const payload = { version: 9, lots: [], entries: [smoke], config };
  await signInWithRow({ revision: 4, payload });
  const db = latestDatabase();
  expect(db.config).toEqual({
    ...seed.config,
    boxPrice: "999",
    boxRecipe: "[]",
    meatTypes: JSON.stringify([
      { id: "meat", code: "RM-0001", name: "เนื้อ", stage: "raw" },
    ]),
  });
  mocks.rpc.mockResolvedValueOnce({ data: [{ revision: 5 }], error: null });
  const added = entry({ boxes: "1", attachmentData: "data:x" });
  await expect(
    saveDatabase({ ...db, entries: [...db.entries, added] }),
  ).resolves.toBe(true);
  expect(latestDatabase().entries.map((item) => item.values)).toEqual([
    smoke.values,
    { boxes: "1" },
  ]);
  // The stored config goes back as it was, not with the seed defaults normalize() filled in.
  expect(mocks.rpc).toHaveBeenLastCalledWith("save_app_state", {
    p_payload: expect.objectContaining({
      entries: [smoke, { ...added, values: { boxes: "1" } }],
      config,
    }),
    p_expected_revision: 4,
  });
});

test("a non-owner save sends only its new entries and changed lots to append_entries", async () => {
  const old = entry({ boxes: "2" });
  const lot = { id: "S1", poId: "SH-1", values: {}, config: {} };
  const other = { ...lot, id: "S2", poId: "SH-2" };
  await signInWithRow({
    revision: 7,
    payload: { version: 9, lots: [lot, other], entries: [old], config: {} },
  });
  mocks.rpc.mockResolvedValueOnce({ data: 8, error: null });
  const added = entry({ boxes: "1", attachmentData: "data:x" });
  const moved = { ...lot, values: { receivedKg: "49" } };
  setSaveAppendOnly(true);
  try {
    await expect(
      saveDatabase({
        ...latestDatabase(),
        lots: [moved, other],
        entries: [...latestDatabase().entries, added],
      }),
    ).resolves.toBe(true);
  } finally {
    setSaveAppendOnly(false);
  }
  expect(mocks.rpc).toHaveBeenLastCalledWith("append_entries", {
    p_expected_revision: 7,
    p_entries: [{ ...added, values: { boxes: "1" } }],
    p_lots: [moved],
  });
  // The next save builds on the revision append_entries returned.
  mocks.rpc.mockResolvedValueOnce({ data: [{ revision: 9 }], error: null });
  await saveDatabase(latestDatabase());
  expect(mocks.rpc).toHaveBeenLastCalledWith(
    "save_app_state",
    expect.objectContaining({ p_expected_revision: 8 }),
  );
});

test("a Manager's save sends only its new entries, to append_manager_entries", async () => {
  await signInWithRow({
    revision: 7,
    payload: { version: 9, lots: [], entries: [entry({})], config: {} },
  });
  mocks.rpc.mockResolvedValueOnce({ data: 8, error: null });
  const added = entry({ amount: "1" });
  setSaveAppendOnly(true, true);
  try {
    await expect(
      saveDatabase({
        ...latestDatabase(),
        entries: [...latestDatabase().entries, added],
      }),
    ).resolves.toBe(true);
  } finally {
    setSaveAppendOnly(false);
  }
  expect(mocks.rpc).toHaveBeenLastCalledWith("append_manager_entries", {
    p_expected_revision: 7,
    p_entries: [added],
  });
});

test("a Manager's added material: the cache, the next delta, a reload and a lost answer agree", async () => {
  const manager = { role: "manager" as const };
  const payload = { version: 9, lots: [], entries: [], config: seed.config };
  const add = (db: Database, id: string, name: string) =>
    mutate(
      db,
      manager,
      "config",
      {
        materialList: JSON.stringify([
          ...materialList(db),
          { id, name, unit: "ชิ้น" },
        ]),
      },
      "",
      "2026-09-09",
    );
  const sent = () => mocks.rpc.mock.lastCall![1].p_entries as Entry[];
  const code = (id: string) =>
    materialList(latestDatabase()).find((m) => m.id === id)?.sku;
  setSaveAppendOnly(true, true);
  try {
    await signInWithRow({ revision: 7, payload });
    mocks.rpc.mockResolvedValueOnce({ data: 8, error: null });
    await saveDatabase(add(latestDatabase(), "ma", "ก"));
    expect(sent()).toHaveLength(1);
    expect(code("ma")).toBe("MAT-0024");
    // The next save sends only its own rows.
    mocks.rpc.mockResolvedValueOnce({ data: 9, error: null });
    const second = add(latestDatabase(), "mb", "ข");
    await saveDatabase(second);
    expect(sent()).toEqual([second.entries.at(-1)]);
    expect(sent()[0].values.materialList).not.toContain("ma");
    // Someone else added one first: the reload holds it, and the rebuilt save takes the next code.
    const theirs = add(second, "mc", "ค").config;
    mocks.rpc.mockResolvedValueOnce({
      data: null,
      error: { code: "PT409", message: "State changed on another device." },
    });
    mocks.maybeSingle.mockResolvedValueOnce({
      data: { revision: 10, payload: { ...payload, config: theirs } },
      error: null,
    });
    expect(await saveDatabaseOrConflict(add(latestDatabase(), "md", "ง"))).toBe(
      "conflict",
    );
    expect(code("md")).toBeUndefined();
    // The answer is lost but the server took it: the reload holds the row, not the entry.
    const rebuilt = add(latestDatabase(), "md", "ง");
    mocks.rpc.mockResolvedValueOnce({
      data: null,
      error: { message: "Failed to fetch" },
    });
    mocks.maybeSingle.mockResolvedValueOnce({
      data: { revision: 11, payload: { ...payload, config: rebuilt.config } },
      error: null,
    });
    expect(await saveDatabaseOrConflict(rebuilt)).toBe("saved");
    expect(code("md")).toBe("MAT-0027");
  } finally {
    setSaveAppendOnly(false);
  }
});

test("a failed save reloads from the server and reports the error", async () => {
  const events = new EventTarget();
  vi.stubGlobal("window", events);
  const detail = new Promise((resolve) =>
    events.addEventListener("database-error", (event) =>
      resolve((event as CustomEvent).detail),
    ),
  );
  mocks.rpc.mockResolvedValueOnce({
    data: null,
    error: { message: "revision conflict" },
  });
  mocks.maybeSingle.mockResolvedValueOnce({
    data: { revision: 5, payload: seed },
    error: null,
  });
  const saved = saveDatabase(seed);
  await expect(detail).resolves.toMatch(/บันทึกไม่สำเร็จ.*revision conflict/);
  await expect(saved).resolves.toBe(false);
  expect(mocks.maybeSingle).toHaveBeenCalledTimes(1);
});

test("a failed save that cannot reload rolls the cache back, so a retry does not duplicate", async () => {
  const events = new EventTarget();
  vi.stubGlobal("window", events);
  const messages: string[] = [];
  events.addEventListener("database-error", (event) =>
    messages.push((event as CustomEvent).detail),
  );
  await signInWithRow({ revision: 1, payload: seed });
  const before = latestDatabase();
  mocks.rpc.mockResolvedValueOnce({
    data: null,
    error: { message: "Failed to fetch" },
  });
  mocks.maybeSingle.mockResolvedValueOnce({
    data: null,
    error: { message: "Failed to fetch" },
  });
  const next = {
    ...before,
    entries: [...before.entries, entry({ boxes: "1" })],
  };
  const saved = saveDatabase(next);
  expect(latestDatabase().entries).toHaveLength(next.entries.length);
  await expect(saved).resolves.toBe(false);
  expect(latestDatabase()).toBe(before);
  expect(messages.at(-1)).toMatch(
    /บันทึกไม่สำเร็จ ยังไม่ได้บันทึก.*Failed to fetch/,
  );
  expect(messages.at(-1)).not.toMatch(/โหลดข้อมูลล่าสุดแล้ว/);

  mocks.rpc.mockResolvedValueOnce({
    data: [{ revision: 2, payload: next }],
    error: null,
  });
  await expect(saveDatabase(next)).resolves.toBe(true);
  expect(mocks.rpc.mock.lastCall![1].p_payload.entries).toHaveLength(
    next.entries.length,
  );
});

test.each([false, true])(
  "offline failure discards dependent queued saves (append-only: %s)",
  async (appendOnly) => {
    await signInWithRow({ revision: 1, payload: seed });
    setSaveAppendOnly(appendOnly);
    const before = latestDatabase();
    const first = { ...before, entries: [entry({ boxes: "1" })] };
    const second = {
      ...first,
      entries: [...first.entries, entry({ boxes: "2" })],
    };
    mocks.rpc.mockResolvedValueOnce({
      data: null,
      error: { message: "Failed to fetch" },
    });
    mocks.maybeSingle.mockResolvedValueOnce({
      data: null,
      error: { message: "Failed to fetch" },
    });
    try {
      const failed = saveDatabase(first);
      const dependent = saveDatabaseOrConflict(second);
      await expect(failed).resolves.toBe(false);
      await expect(dependent).resolves.toBe("conflict");
      expect(latestDatabase()).toBe(before);
      expect(mocks.rpc).toHaveBeenCalledTimes(1);
      mocks.rpc.mockResolvedValueOnce({
        data: appendOnly ? 2 : [{ revision: 2 }],
        error: null,
      });
      const retry = { ...before, entries: [entry({ boxes: "3" })] };
      await expect(saveDatabase(retry)).resolves.toBe(true);
      const args = mocks.rpc.mock.lastCall![1];
      expect(appendOnly ? args.p_entries : args.p_payload.entries).toEqual(
        retry.entries,
      );
    } finally {
      setSaveAppendOnly(false);
    }
  },
);

test("an old account's failed-save reload cannot replace the new account's data", async () => {
  await signInWithRow({ revision: 1, payload: seed });
  mocks.rpc.mockResolvedValueOnce({
    data: null,
    error: { message: "Failed to fetch" },
  });
  let finish!: (row: unknown) => void;
  mocks.maybeSingle.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const failed = saveDatabase({
    ...latestDatabase(),
    entries: [entry({ boxes: "1" })],
  });
  await settle();
  resetDatabase();
  finish({
    data: {
      revision: 2,
      payload: { ...seed, entries: [entry({ boxes: "9" })] },
    },
    error: null,
  });
  await expect(failed).resolves.toBe(false);
  expect(latestDatabase()).toBe(seed);
  expect(databaseLoaded()).toBe(false);
});

test("an account switch immediately after a successful reload cannot acknowledge the old save", async () => {
  await signInWithRow({ revision: 1, payload: seed });
  const next = { ...latestDatabase(), entries: [entry({ boxes: "1" })] };
  mocks.rpc.mockResolvedValueOnce({
    data: null,
    error: { message: "Failed to fetch" },
  });
  mocks.maybeSingle.mockResolvedValueOnce({
    data: {
      payload: next,
      get revision() {
        // adopt() runs synchronously; switch before writeDatabase resumes after its await.
        queueMicrotask(resetDatabase);
        return 2;
      },
    },
    error: null,
  });
  await expect(saveDatabase(next)).resolves.toBe(false);
  expect(latestDatabase()).toBe(seed);
  expect(databaseLoaded()).toBe(false);
});

test("switching accounts starts a fresh queue while an old save is still in flight", async () => {
  await signInWithRow({ revision: 1, payload: seed });
  let finish!: (result: unknown) => void;
  mocks.rpc.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const oldSave = saveDatabase({
    ...latestDatabase(),
    entries: [entry({ boxes: "1" })],
  });
  await settle();
  resetDatabase();
  const current = { ...seed, entries: [entry({ boxes: "2" })] };
  await signInWithRow({ revision: 9, payload: current });
  expect(databaseLoaded()).toBe(true);
  expect(latestDatabase().entries).toEqual(current.entries);
  mocks.rpc.mockResolvedValueOnce({ data: [{ revision: 10 }], error: null });
  await expect(saveDatabase(latestDatabase())).resolves.toBe(true);
  expect(mocks.rpc.mock.lastCall![1].p_expected_revision).toBe(9);
  finish({ data: [{ revision: 2 }], error: null });
  await expect(oldSave).resolves.toBe(false);
  expect(latestDatabase().entries).toEqual(current.entries);
});

test("a failed load reports the error instead of silently showing seed data", async () => {
  const events = new EventTarget();
  vi.stubGlobal("window", events);
  const detail = new Promise((resolve) =>
    events.addEventListener("database-error", (event) =>
      resolve((event as CustomEvent).detail),
    ),
  );
  mocks.maybeSingle.mockResolvedValueOnce({
    data: null,
    error: { message: "permission denied" },
  });
  mocks.authEvent("SIGNED_IN");
  await expect(detail).resolves.toMatch(
    /โหลดข้อมูลไม่สำเร็จ.*permission denied/,
  );
});

test("the revision poll reloads only when someone else saved", async () => {
  await checkForUpdates();
  expect(mocks.maybeSingle).not.toHaveBeenCalled(); // signed out: nothing to poll
  await signInWithRow({ revision: 3, payload: seed });
  mocks.maybeSingle.mockResolvedValueOnce({
    data: { revision: 3 },
    error: null,
  });
  await checkForUpdates();
  expect(mocks.maybeSingle).toHaveBeenCalledTimes(2);
  const packed = { ...seed, entries: [entry({ total: "1" })] };
  mocks.maybeSingle.mockResolvedValueOnce({
    data: { revision: 4 },
    error: null,
  });
  mocks.maybeSingle.mockResolvedValueOnce({
    data: { revision: 4, payload: packed },
    error: null,
  });
  await checkForUpdates();
  expect(latestDatabase().entries).toHaveLength(1);
});

test("a save that times out but commits late ends saved, so it is not entered twice", async () => {
  await signInWithRow({ revision: 7, payload: seed });
  let commit: (value: unknown) => void = () => {};
  mocks.rpc.mockReturnValueOnce(new Promise((resolve) => (commit = resolve)));
  vi.useFakeTimers();
  try {
    const saved = saveDatabaseOrConflict({
      ...seed,
      entries: [entry({ total: "1" })],
    });
    await vi.advanceTimersByTimeAsync(20_000); // the first ceiling passes
    commit({ data: [{ revision: 8 }], error: null });
    await expect(saved).resolves.toBe("saved");
    expect(mocks.maybeSingle).toHaveBeenCalledTimes(1); // the sign-in only: no reload
  } finally {
    vi.useRealTimers();
  }
});

test("SIGNED_IN for the user already loaded (a return to the tab) does not reload", async () => {
  mocks.maybeSingle.mockResolvedValueOnce({
    data: { revision: 1, payload: seed },
    error: null,
  });
  mocks.authEvent("SIGNED_IN", { user: { id: "u1" } });
  await settle();
  mocks.authEvent("SIGNED_IN", { user: { id: "u1" } });
  await settle();
  expect(mocks.maybeSingle).toHaveBeenCalledTimes(1);
  mocks.maybeSingle.mockResolvedValueOnce({
    data: { revision: 2, payload: seed },
    error: null,
  });
  mocks.authEvent("SIGNED_IN", { user: { id: "u2" } }); // a switch made in another tab
  await settle();
  expect(mocks.maybeSingle).toHaveBeenCalledTimes(2);
});
