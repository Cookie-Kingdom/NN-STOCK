import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  markNotificationsRead,
  readNotifications,
  subscribeNotificationsRead,
  unreadNotifications,
} from "../../src/lib/notification-read";

const list = [{ text: "first" }, { text: "second" }];

beforeEach(() => {
  const storage = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  });
  vi.stubGlobal("window", new EventTarget());
});
afterEach(() => vi.unstubAllGlobals());

test("reading clears the count, preserves reminders and counts only new ones", () => {
  expect(unreadNotifications(list, readNotifications("owner"))).toBe(2);
  markNotificationsRead("owner", list);
  const saved = readNotifications("owner");
  expect(unreadNotifications(list, saved)).toBe(0);
  expect(list).toHaveLength(2);
  expect(unreadNotifications([...list, { text: "new" }], saved)).toBe(1);
  expect(unreadNotifications([list[1]], saved)).toBe(0);
  expect(
    unreadNotifications([{ ...list[0], lotId: "regenerated" }], saved),
  ).toBe(0);
  expect(unreadNotifications(list, readNotifications("saladaeng"))).toBe(2);
});

test("notifies both bell instances and unsubscribes cleanly", () => {
  const changed = vi.fn();
  const unsubscribe = subscribeNotificationsRead(changed);
  markNotificationsRead("owner", list);
  window.dispatchEvent(new Event("storage"));
  expect(changed).toHaveBeenCalledTimes(2);
  unsubscribe();
  markNotificationsRead("owner", list);
  expect(changed).toHaveBeenCalledTimes(2);
});

test("invalid stored data falls back to unread", () => {
  for (const value of ["broken", "null", "{}", "42"])
    expect(unreadNotifications(list, value)).toBe(2);
});

test("blocked storage still clears the count for this page", () => {
  vi.stubGlobal("localStorage", {
    getItem: () => {
      throw new Error("blocked");
    },
    setItem: () => {
      throw new Error("blocked");
    },
  });
  markNotificationsRead("minburi", list);
  expect(unreadNotifications(list, readNotifications("minburi"))).toBe(0);
});
