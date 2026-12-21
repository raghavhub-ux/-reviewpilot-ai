"use client";
import { loadAccount, loadReport } from "@/lib/supabase/history";
import { useAccountThemeOverride, type AccountTheme } from "@/components/theme";
import { browser, signOut } from "@/lib/supabase/browser";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { repos, seedHistory } from "./fixtures";
import type { Report, Repo, Language, HistoryItem } from "@/lib/models";

type Workspace = {
  reports: HistoryItem[];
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
  accountTheme?: AccountTheme;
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
    return (
      <main role="status" className="p-10 muted">
        Loading demo workspace…
      </main>
    );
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
  const [state, setState] = useState("loading");
  const [dark, setDark] = useState(true);
  const [savingTheme, setSavingTheme] = useState(false);
  const [themeError, setThemeError] = useState(false);
  const themeWrite = useRef(false);
  useAccountThemeOverride(state === "ready" ? dark : undefined);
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
      .then(({ dark: savedDark, ...workspace }) => {
        if (cancelled) return;
        setData({ ...workspace, repositories: [] });
        setDark(savedDark);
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
    // Revalidate after a browser restores a private page from its back/forward cache.
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) location.reload();
    };
    window.addEventListener("pageshow", restored);
    return () => {
      window.removeEventListener("pageshow", restored);
      cancelled = true;
      subscription.unsubscribe();
    };
  }, [userId]);

  async function saveTheme(nextDark: boolean) {
    if (themeWrite.current || nextDark === dark) return;
    themeWrite.current = true;
    setSavingTheme(true);
    setThemeError(false);
    try {
      const { error } = await browser()
        .from("user_preferences")
        .update({ dark: nextDark })
        .eq("user_id", userId)
        .select("user_id")
        .single();
      if (error) throw error;
      setDark(nextDark);
    } catch {
      setThemeError(true);
    } finally {
      themeWrite.current = false;
      setSavingTheme(false);
    }
  }
  if (state === "loading")
    return (
      <main role="status" className="animate-pulse p-8 space-y-4">
        Loading your reviews…
        <div className="panel h-28" />
        <div className="panel h-64" />
      </main>
    );
  if (state === "error" || state === "logout-error")
    return (
      <main className="panel m-8 p-6 space-y-5">
        <p role="alert">
          {state === "logout-error"
            ? "Logout failed. Check your connection and try again."
            : "Could not load your account. Check your connection and try again."}
        </p>
        <button onClick={() => location.reload()}>Retry</button> ·{" "}
        <button
          onClick={async () => {
            try {
              await signOut();
            } catch {
              setState("logout-error");
            }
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
        accountTheme: {
          dark,
          saving: savingTheme,
          error: themeError,
          setDark: saveTheme,
        },
        base: "",
        update: (patch) => setData((old) => ({ ...old, ...patch })),
        reset: () => {},
      }}
    >
      {children}
    </Demo.Provider>
  );
}

// A fresh result can render directly. A saved result loads only on detail/edit.
export function useSavedReport(id: string | null) {
  const { userId, data } = useDemo();
  const item = data.reports.find((r) => r.id === id);
  const current = item && "code" in item ? item : undefined;
  const [state, set] = useState<{
    id: string;
    userId: string;
    report: Report | null;
    failed?: boolean;
  }>();
  useEffect(() => {
    if (!userId || !id || current || !item) return;
    const c = new AbortController();
    loadReport(userId, id, c.signal)
      .then((report) => {
        if (!c.signal.aborted) set({ id, userId, report });
      })
      .catch(() => {
        if (!c.signal.aborted) set({ id, userId, report: null, failed: true });
      });
    return () => c.abort();
  }, [id, userId, current, item]);
  if (current || !userId || !id || !item)
    return { report: current, loading: false, failed: false };
  if (state?.id !== id || state.userId !== userId)
    return { loading: true, report: undefined, failed: false };
  return { ...state, loading: false };
}
