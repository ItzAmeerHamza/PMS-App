"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function LoginForm({ csrf }: { csrf: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onPassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(event.currentTarget);
    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: form.get("email"), password: form.get("password"), csrf }),
    });
    const body = await response.json().catch(() => ({}));
    setBusy(false);
    if (!response.ok) {
      setError(body.detail || "Sign-in failed");
      return;
    }
    router.push("/");
    router.refresh();
  }

  return (
    <form className="grid gap-3" onSubmit={onPassword}>
      <label className="text-sm">Email
        <input name="email" type="email" required autoComplete="username" className="mt-1 w-full rounded-lg border border-line px-3 py-2" />
      </label>
      <label className="text-sm">Password
        <input name="password" type="password" required autoComplete="current-password" className="mt-1 w-full rounded-lg border border-line px-3 py-2" />
      </label>
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      <button className="rounded-lg bg-teal px-4 py-2 text-white" disabled={busy} type="submit">{busy ? "Checking…" : "Sign in"}</button>
    </form>
  );
}
