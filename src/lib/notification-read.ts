import type { AccountId } from "./accounts";
import type { Todo } from "./store";

const changeEvent = "nn-notifications-read";
const memory = new Map<AccountId, string>();
const key = (account: AccountId) => `nn-notifications-read:${account}`;
const identity = (todo: Todo) => JSON.stringify([todo.text, todo.date]);

/** Read state is per account on this browser, never part of the business database. */
export function readNotifications(account: AccountId): string {
  try {
    return localStorage.getItem(key(account)) ?? "[]";
  } catch {
    return memory.get(account) ?? "[]";
  }
}

export function unreadNotifications(list: Todo[], snapshot: string): number {
  let read: unknown;
  try {
    read = JSON.parse(snapshot);
  } catch {
    read = [];
  }
  const seen = new Set(Array.isArray(read) ? read : []);
  return list.filter((todo) => !seen.has(identity(todo))).length;
}

export function markNotificationsRead(account: AccountId, list: Todo[]) {
  const snapshot = JSON.stringify(list.map(identity));
  memory.set(account, snapshot);
  try {
    localStorage.setItem(key(account), snapshot);
  } catch {
    // Storage blocked: keep read state until this page is closed.
  }
  window.dispatchEvent(new Event(changeEvent));
}

export function subscribeNotificationsRead(onChange: () => void) {
  window.addEventListener(changeEvent, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(changeEvent, onChange);
    window.removeEventListener("storage", onChange);
  };
}
