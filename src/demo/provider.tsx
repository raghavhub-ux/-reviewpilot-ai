"use client";
import { loadAccount } from "@/lib/supabase/history";
import { useTheme } from "next-themes";
import { browser } from "@/lib/supabase/browser";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import { repos, seedHistory } from "./fixtures";
import type { Report, Repo, Language } from "@/lib/models";

type Workspace = {
  reports: Report[];
  repositories: Repo[];
  language: Language;
  name: string;
  wrap: boolean;
};
const key = "reviewpilot:demo:v2";
function fresh(): Workspace {
  return {
    repositories: repos,
    reports: seedHistory(Date.now()),
    language: "typescript",
    name: "Alex Morgan",
    wrap: true,
  };
}
function load(): Workspace {
  try {
    const saved = sessionStorage.getItem(key);
    if (saved) {
      const workspace: Workspace = JSON.parse(saved);
      // Day 1 stored local reports without a source marker.
      for (const report of workspace.reports) report.source ??= "demo";
      return workspace;
    }
  } catch {
    /* Session storage can be disabled in private browsing. */
  }
  return fresh();
}
const Demo = createContext<{
  data: Workspace;
  base: string;
  userId?: string;
  email?: string;
  update: (patch: Partial<Workspace>) => void;
  reset: () => void;
} | null>(null);
const subscribe = () => () => {};
export function DemoProvider({ children }: { children: React.ReactNode }) {
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const [data, setData] = useState(load);
  const [warning, setWarning] = useState(false);
  useEffect(() => {
    try {
      sessionStorage.setItem(key, JSON.stringify(data));
    } catch {
      queueMicrotask(() => setWarning(true));
    }
  }, [data]);
  if (!hydrated)
    return <main className="p-10 muted">Loading demo workspace…</main>;
  return (
    <Demo.Provider
      value={{
        base: "/demo",
        data,
        update: (patch) => setData((prev) => ({ ...prev, ...patch })),
        reset: () => setData(fresh()),
      }}
    >
      {warning && (
        <div role="alert" className="bg-warning text-black text-center">
          Session storage unavailable. Changes may be lost on reload.
        </div>
      )}
      {children}
    </Demo.Provider>
  );
}
export function useDemo() {
  const context = useContext(Demo);
  if (!context) throw new Error("DemoProvider is missing");
  return context;
}

export function AccountProvider({
  children,
  userId,
  email,
}: {
  children: React.ReactNode;
  userId: string;
  email: string;
}) {
  const { setTheme } = useTheme();
  const [state, setState] = useState("loading");
  const [data, setData] = useState<Workspace>({
    name: email || "Reviewer",
    wrap: true,
    language: "typescript",
    reports: [],
    repositories: [],
  });
  useEffect(() => {
    let cancelled = false;
    loadAccount(userId)
      .then(({ dark, ...workspace }) => {
        if (cancelled) return;
        setData({ ...workspace, repositories: [] });
        setTheme(dark ? "dark" : "light");
        setState("ready");
      })
      .catch(() => {
        if (!cancelled) setState("error");
      });
    const {
      data: { subscription },
    } = browser().auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || (session && session.user.id !== userId))
        location.replace("/login");
    });
    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, [userId, setTheme]);
  if (state === "loading")
    return (
      <main role="status" className="animate-pulse p-8 space-y-4">
        Loading your reviews…
        <div className="panel h-28" />
        <div className="panel h-64" />
      </main>
    );
  if (state === "error")
    return (
      <main className="panel m-8 p-6 space-y-5">
        <p role="alert">
          Could not load your account. Check your connection and the database
          migration.
        </p>
        <button onClick={() => location.reload()}>Retry</button> ·{" "}
        <button
          onClick={async () => {
            await browser().auth.signOut({ scope: "local" });
            location.replace("/login");
          }}
        >
          Log out
        </button>
      </main>
    );
  return (
    <Demo.Provider
      value={{
        data,
        userId,
        email,
        base: "",
        update: (patch) => setData((old) => ({ ...old, ...patch })),
        reset: () => {},
      }}
    >
      {children}
    </Demo.Provider>
  );
}
