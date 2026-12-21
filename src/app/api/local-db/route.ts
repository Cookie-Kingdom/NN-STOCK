import { cookies } from "next/headers";
import { accountById } from "@/lib/accounts";
import { today } from "@/lib/format";
import { seed } from "@/lib/store";
import { sampleData } from "@/lib/store/demo";
import { LOCAL_ACCOUNT_COOKIE, LOCAL_DB } from "@/lib/local-db";

// Test-only stand-in for the app_state table and save_app_state RPC. Never served
// from a production build, and node:sqlite is only loaded when enabled.
const enabled = LOCAL_DB && process.env.NODE_ENV !== "production";
let local:
  | Promise<
      {
        db: import("node:sqlite").DatabaseSync;
      } & typeof import("@/lib/local-db.server")
    >
  | undefined;
const open = () =>
  (local ??= import("@/lib/local-db.server").then((mod) => ({
    ...mod,
    db: mod.openLocalDb(process.env.LOCAL_DB_FILE || ".local/app.db"),
  })));

const signedIn = async () =>
  accountById((await cookies()).get(LOCAL_ACCOUNT_COOKIE)?.value);

/** Like load_app_state: a Manager and a branch get their role-scoped copy (src/lib/role-scope.ts); no, an
 * unknown or a retired account is refused. */
export async function GET() {
  if (!enabled) return new Response(null, { status: 404 });
  const { db, loadState } = await open();
  try {
    return Response.json(loadState(db, (await signedIn()) ?? null));
  } catch (error) {
    return Response.json(
      { message: (error as Error).message },
      { status: 403 },
    );
  }
}

/** e2e setup: `?state=seed` resets to the seed, `?state=sample` loads the approved sample's
 * data set ending today (src/lib/store/demo.ts). */
export async function PUT(request: Request) {
  if (!enabled) return new Response(null, { status: 404 });
  const state = new URL(request.url).searchParams.get("state");
  const payload =
    state === "seed"
      ? structuredClone(seed)
      : state === "sample"
        ? sampleData(today())
        : null;
  if (!payload)
    return Response.json(
      { message: "state must be seed or sample" },
      { status: 400 },
    );
  const { db, replaceState } = await open();
  return Response.json(replaceState(db, payload));
}

export async function POST(request: Request) {
  if (!enabled) return new Response(null, { status: 404 });
  const { db, saveState, appendState, appendManagerState } = await open();
  const account = (await signedIn()) ?? null;
  const { payload, delta, expectedRevision } = await request.json();
  try {
    // Like save_app_state / append_entries, only the new revision goes back: never the payload.
    const { revision } = !delta
      ? saveState(db, account, payload, expectedRevision)
      : account?.role === "manager"
        ? appendManagerState(db, account, delta.entries, expectedRevision)
        : appendState(db, account, delta.entries, delta.lots, expectedRevision);
    return Response.json({ revision });
  } catch (error) {
    return Response.json(
      { message: (error as Error).message },
      { status: 409 },
    );
  }
}
