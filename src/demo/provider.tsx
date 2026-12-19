"use client";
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
const key = "reviewpilot:demo:v1";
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
