"use client";
import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/atoms/Button";
import { Input } from "@/components/atoms/Input";
import { Spinner } from "@/components/atoms/Spinner";
import { FormError } from "@/components/molecules/FormError";
import { FormField } from "@/components/molecules/FormField";
import { accountById, type AccountId } from "@/lib/accounts";
import {
  signIn,
  switchAccount,
  useSavedAccounts,
  useSession,
} from "@/lib/session";
import { cn } from "@/lib/utils";

/**
 * The accounts that signed in on this device, one row each. Pressing a row opens that account
 * without its password and goes to its workspace; the open account's row is marked and is not
 * a button. The Owner is the exception: its session is never kept on the device, so its row
 * opens a password step under the list, the email filled in. A row whose saved session no
 * longer works disappears and the reason shows under the list. Renders nothing, `heading`
 * included, when no account is saved.
 */
export function SavedAccounts({ heading }: { heading?: ReactNode }) {
  const router = useRouter();
  const saved = useSavedAccounts();
  const current = useSession().account?.id;
  const [busy, setBusy] = useState<AccountId | null>(null);
  const [error, setError] = useState("");
  const [asking, setAsking] = useState<AccountId | null>(null);
  if (!saved.length && !error) return null;

  async function press(id: AccountId) {
    setError("");
    if (id === "owner") return setAsking(id);
    setAsking(null);
    setBusy(id);
    const message = await switchAccount(id);
    setBusy(null);
    if (message) setError(message);
    else router.replace(accountById(id)!.path);
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!asking) return;
    const form = new FormData(event.currentTarget);
    setBusy(asking);
    setError("");
    const result = await signIn(
      String(form.get("email")),
      String(form.get("password")),
    );
    setBusy(null);
    if (result.error) return setError(result.error.message);
    setAsking(null);
    router.replace(accountById(asking)!.path);
  }
  const askingFor = saved.find((account) => account.id === asking);
  return (
    <div className="grid gap-2">
      {heading}
      <ul className="m-0 grid list-none gap-0.5 p-0">
        {saved.map(({ id, name }) => {
          const account = accountById(id)!;
          const rowClass =
            "flex min-h-11 w-full items-center gap-3 rounded-md px-2 py-1.5 text-left";
          const body = (
            <>
              <span className="grid size-8.5 flex-none place-items-center rounded-md bg-accent-subtle text-accent">
                {busy === id ? (
                  <Spinner />
                ) : (
                  <account.icon size={18} aria-hidden />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <strong className="block text-body-sm font-semibold [overflow-wrap:anywhere]">
                  {name}
                </strong>
                <small className="block text-caption [overflow-wrap:anywhere] text-text-secondary">
                  {account.title}
                </small>
              </span>
            </>
          );
          return (
            <li key={id}>
              {id === current ? (
                <div aria-current="true" className={cn(rowClass, "bg-bg")}>
                  {body}
                  <small className="flex-none text-caption text-text-secondary">
                    ใช้งานอยู่
                  </small>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={busy !== null}
                  aria-busy={busy === id}
                  aria-expanded={id === "owner" ? asking === id : undefined}
                  onClick={() => press(id)}
                  className={cn(
                    rowClass,
                    "cursor-pointer -outline-offset-2 transition-colors duration-(--motion-fast) ease-(--ease-standard) hover:bg-bg disabled:cursor-not-allowed disabled:opacity-40",
                    asking === id && "bg-bg",
                  )}
                >
                  {body}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {askingFor && askingFor.id !== current && (
        <form className="grid gap-2 px-2" onSubmit={submit}>
          <FormField label="อีเมล">
            <Input
              required
              type="email"
              name="email"
              autoComplete="email"
              defaultValue={askingFor.email}
              // Signs in only this account; an entry saved before emails were kept has none to show.
              readOnly={Boolean(askingFor.email)}
            />
          </FormField>
          <FormField label={`รหัสผ่านของ ${askingFor.name}`}>
            <Input
              required
              minLength={6}
              type="password"
              name="password"
              autoComplete="current-password"
              autoFocus
            />
          </FormField>
          <Button
            tone="success"
            variant="primary"
            className="w-full"
            type="submit"
            disabled={busy !== null}
            icon={busy ? <Spinner /> : undefined}
          >
            {busy ? "กำลังเข้าสู่ระบบ…" : "เข้าสู่ระบบ"}
          </Button>
        </form>
      )}
      <FormError error={error} />
    </div>
  );
}
