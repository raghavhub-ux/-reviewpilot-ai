"use client";
import { useCallback, useEffect, useState } from "react";
import { Button } from "../ui/button";
export async function github<T>(
  body: object,
  signal?: AbortSignal,
): Promise<T> {
  const r = await fetch("/api/github/pr", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(60000)])
      : AbortSignal.timeout(60000),
  }).catch(() => {
    throw Error(
      "Could not reach GitHub. Refresh the pull request before retrying.",
    );
  });
  const data = await r.json().catch(() => {
    throw Error("Could not read the GitHub response. Retry shortly.");
  });
  if (!r.ok) throw Error(data.error || "Request failed.");
  return data;
}
export function useGithub<T>(params: object) {
  const [nonce, set] = useState(0);
  const refresh = useCallback(() => set((x) => x + 1), []);
  const key = JSON.stringify([nonce, params]);
  const [result, save] = useState<{ key: string; data?: T; error?: string }>();
  useEffect(() => {
    const c = new AbortController();
    github<T>(JSON.parse(key)[1], c.signal)
      .then((data) => save({ key, data }))
      .catch((e) => {
        if (!c.signal.aborted) save({ key, error: e.message });
      });
    return () => c.abort();
  }, [key]);
  const current = result?.key === key ? result : null;
  const placeholder = current?.error ? (
    <div className="panel p-5 space-y-3">
      <p role="alert">{current.error}</p>
      <Button onClick={refresh}>Retry</Button>
    </div>
  ) : (
    <div role="status" className="panel muted p-6 h-36 animate-pulse">
      Loading GitHub workspace…
    </div>
  );
  return { data: current?.data, refresh, placeholder };
}
export function useAction() {
  const [busy, setBusy] = useState(false),
    [notice, set] = useState("");
  async function run(fn: () => Promise<string>) {
    setBusy(true);
    set("");
    try {
      set(await fn());
    } catch (e) {
      set(e instanceof Error ? e.message : "Please retry.");
    } finally {
      setBusy(false);
    }
  }
  return {
    busy,
    run,
    feedback: (notice || busy) && (
      <p role="status" className="muted bg-muted rounded-lg p-3">
        {busy ? "Working…" : notice}
      </p>
    ),
  };
}
