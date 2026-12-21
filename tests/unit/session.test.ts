import { beforeEach, expect, test, vi } from "vitest";
import {
  signIn,
  signOut,
  switchAccount,
  type SavedAccount,
} from "@/lib/session";

/* The Supabase path of the saved accounts. A user's id is its email; its tokens are
 * `access-<id>` / `refresh-<id>`. session.ts reads `window` at import, so the stand-ins for it
 * are made in the hoisted block. */
const mocks = vi.hoisted(() => {
  // Stored by a build that kept the Owner's tokens: session.ts must drop them on load.
  const storage = new Map<string, string>([
    [
      "saved-accounts",
      JSON.stringify([
        {
          id: "owner",
          name: "Owner",
          access_token: "access-owner",
          refresh_token: "refresh-owner",
        },
      ]),
    ],
  ]);
  const written: string[] = [];
  Object.assign(globalThis, {
    window: {
      addEventListener() {},
      localStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => {
          written.push(value);
          storage.set(key, value);
        },
      },
    },
  });
  return {
    storage,
    written,
    user: null as string | null,
    getUser: vi.fn(),
    setSession: vi.fn(),
    signOut: vi.fn(),
    authEvent: (() => {}) as (event: string, session: unknown) => void,
  };
});
const sessionOf = (user: string) => ({
  user: { id: user },
  access_token: `access-${user}`,
  refresh_token: `refresh-${user}`,
});

vi.mock("@/lib/persistence", () => ({
  resetDatabase: () => {},
  setSaveAppendOnly: () => {},
}));
vi.mock("@supabase/supabase-js", () => ({
  isAuthRetryableFetchError: () => false,
}));
vi.mock("@/lib/supabase/browser", () => ({
  createClient: () => {
    const query = {
      select: () => query,
      eq: () => query,
      order: () => query,
      limit: () => query,
      single: async () => ({
        data: {
          display_name: "",
          role:
            mocks.user === "owner"
              ? "L1_OWNER"
              : mocks.user === "manager"
                ? "L1_MANAGER"
                : "L2_BRANCH_ADMIN",
          is_active: true,
        },
        error: null,
      }),
      maybeSingle: async () => ({
        data: { locations: { name_th: "มีนบุรี" } },
        error: null,
      }),
    };
    return {
      from: () => query,
      auth: {
        getUser: async () => (
          mocks.getUser(),
          {
            data: {
              user: mocks.user && { id: mocks.user, email: `${mocks.user}@x` },
            },
            error: null,
          }
        ),
        getSession: async () => ({
          data: { session: mocks.user && sessionOf(mocks.user) },
        }),
        signInWithPassword: async ({ email }: { email: string }) => {
          mocks.user = email;
          return { error: null };
        },
        setSession: mocks.setSession,
        signOut: mocks.signOut,
        onAuthStateChange: (callback: typeof mocks.authEvent) => {
          mocks.authEvent = callback;
        },
      },
    };
  },
}));

const saved = (): SavedAccount[] =>
  JSON.parse(mocks.storage.get("saved-accounts") ?? "[]");

beforeEach(async () => {
  mocks.storage.clear();
  mocks.setSession.mockReset();
  mocks.signOut.mockReset();
  await signIn("owner", "");
  await signIn("minburi", "");
});

test("Owner tokens stored before are dropped on load", () => {
  expect(JSON.parse(mocks.written[0])).toEqual([
    { id: "owner", name: "Owner" },
  ]);
});

test("each account that signs in is saved with its own tokens, the Owner with none", () => {
  expect(saved()).toEqual([
    { id: "owner", name: "Owner", userId: "owner", email: "owner@x" },
    {
      id: "minburi",
      name: "สาขามีนบุรี",
      userId: "minburi",
      email: "minburi@x",
      access_token: "access-minburi",
      refresh_token: "refresh-minburi",
    },
  ]);
});

test("an L1_MANAGER profile opens the Manager account", async () => {
  await signIn("manager", "");
  expect(saved().at(-1)).toMatchObject({ id: "manager", name: "Manager" });
});

test("switching opens the saved session of the target and signs nobody out", async () => {
  await signIn("manager", "");
  mocks.setSession.mockImplementation(async () => {
    mocks.user = "minburi";
    return { error: null };
  });
  expect(await switchAccount("minburi")).toBe("");
  expect(mocks.setSession).toHaveBeenCalledWith({
    access_token: "access-minburi",
    refresh_token: "refresh-minburi",
  });
  expect(mocks.signOut).not.toHaveBeenCalled();
  expect(saved().map((a) => a.id)).toEqual(["owner", "minburi", "manager"]);
});

test("an auth event with a new session rotates that user's saved tokens, never the Owner's", () => {
  mocks.authEvent("TOKEN_REFRESHED", {
    user: { id: "minburi" },
    access_token: "access-2",
    refresh_token: "refresh-2",
  });
  mocks.authEvent("TOKEN_REFRESHED", sessionOf("owner"));
  expect(saved()[0]).not.toHaveProperty("access_token");
  expect(saved()[1]).toMatchObject({
    access_token: "access-2",
    refresh_token: "refresh-2",
  });
});

test("a saved session that no longer works is forgotten, with a message", async () => {
  await signIn("manager", "");
  mocks.setSession.mockResolvedValue({ error: new Error("expired") });
  expect(await switchAccount("minburi")).toMatch("หมดอายุ");
  expect(saved().map((a) => a.id)).toEqual(["owner", "manager"]);
});

test("SIGNED_IN for the open user (a return to the tab) re-reads nothing; another user is read", async () => {
  mocks.getUser.mockClear();
  mocks.authEvent("SIGNED_IN", sessionOf("minburi"));
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(mocks.getUser).not.toHaveBeenCalled();
  mocks.user = "owner";
  mocks.authEvent("SIGNED_IN", sessionOf("owner"));
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(mocks.getUser).toHaveBeenCalledOnce();
});

test("explicit sign out revokes only the current session and keeps other saved accounts", async () => {
  await signOut();
  expect(mocks.signOut).toHaveBeenCalledExactlyOnceWith({ scope: "local" });
  expect(saved().map((account) => account.id)).toEqual(["owner"]);
});
