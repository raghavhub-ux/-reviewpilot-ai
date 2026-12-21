"use client";
import { signOut } from "@/lib/supabase/browser";
import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ChartNoAxesCombined,
  CodeXml,
  CreditCard,
  FolderGit2,
  GitPullRequest,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeft,
  Settings2,
  FlaskConical,
  HardDrive,
} from "lucide-react";
import { useDemo } from "@/demo/provider";
import { cn } from "@/lib/utils";
import { Brand, Mark } from "../brand";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "../ui/dialog";
import { ThemeButton } from "../theme";

const links = [
  { href: "/dashboard", name: "Dashboard", icon: LayoutDashboard },
  { href: "/editor", name: "Code editor", icon: CodeXml },
  { href: "/repositories", name: "Repositories", icon: FolderGit2 },
  { href: "/pull-requests", name: "Pull requests", icon: GitPullRequest },
  { href: "/history", name: "Review history", icon: History },
  { href: "/analytics", name: "Analytics", icon: ChartNoAxesCombined },
  { href: "/billing", name: "Billing", icon: CreditCard },
  { href: "/settings", name: "Settings", icon: Settings2 },
];
function Sidebar({
  mini = false,
  close,
}: {
  mini?: boolean;
  close?: () => void;
}) {
  const path = usePathname();
  const { data, base, userId } = useDemo();
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex h-full flex-col p-3 overflow-y-auto">
      <div className="h-12 px-2 flex items-center">
        {mini ? (
          <Link href="/" aria-label="Home">
            <Mark />
          </Link>
        ) : (
          <Brand />
        )}
      </div>
      <nav aria-label="Workspace" className="flex-1 py-8 space-y-1">
        {links
          .filter((l) => !base || l.href !== "/billing")
          .map(({ href, name, icon: Icon }) => {
            const active =
              path === base + href ||
              (href === "/pull-requests" &&
                path.startsWith(base + href + "/")) ||
              (href === "/history" && path.startsWith(base + "/reviews/"));
            return (
              <Link
                key={href}
                href={base + href}
                title={name}
                aria-label={name}
                aria-current={active ? "page" : undefined}
                onClick={close}
                className={cn(
                  "flex px-3 py-3 gap-3 items-center text-sm rounded-lg font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-colors",
                  active &&
                    "text-primary bg-primary/10 hover:bg-primary/15 hover:text-primary",
                  mini && "justify-center",
                )}
              >
                <Icon size={18} />
                {!mini && name}
              </Link>
            );
          })}
      </nav>
      <div className="flex items-center border-t pt-4 gap-2 px-1">
        {!mini && (
          <Link
            href={base + "/settings"}
            onClick={close}
            className="flex items-center gap-2 min-w-0 flex-1"
          >
            <span className="rounded-full bg-primary/15 text-primary text-sm font-semibold size-9 grid place-items-center shrink-0">
              {data.name.slice(0, 1).toUpperCase()}
            </span>
            <div className="min-w-0">
              <p className="text-sm font-medium truncate">{data.name}</p>
              <p className="muted text-xs">
                {userId ? "My account" : "Local workspace"}
              </p>
            </div>
          </Link>
        )}
        {userId ? (
          <Button
            title="Log out"
            aria-label="Log out"
            size="icon"
            variant="ghost"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await signOut();
              } catch {
                setError(true);
                setBusy(false);
              }
            }}
          >
            <LogOut />
          </Button>
        ) : (
          <Button asChild size="icon" variant="ghost">
            <Link href="/" title="Exit workspace" aria-label="Exit workspace">
              <LogOut />
            </Link>
          </Button>
        )}
        {error && <p role="alert">Logout failed. Retry.</p>}
      </div>
    </div>
  );
}
export function Shell({ children }: { children: React.ReactNode }) {
  const [mini, setMini] = useState(false);
  const [open, setOpen] = useState(false);
  const path = usePathname();
  const { base, accountTheme } = useDemo();
  const mock = !!base;
  return (
    <div className="min-h-dvh flex">
      <a
        href="#workspace-content"
        className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:m-3 focus:rounded-md focus:bg-card focus:p-3"
      >
        Skip to content
      </a>
      <aside
        id="workspace-sidebar"
        className={cn(
          "hidden lg:block border-r bg-card sticky top-0 h-dvh shrink-0 transition-[width]",
          mini ? "w-[72px]" : "w-60",
        )}
      >
        <Sidebar mini={mini} />
      </aside>
      <div className="flex-1 min-w-0">
        <header className="h-16 px-4 md:px-8 flex items-center gap-2 border-b bg-card">
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button
                aria-label="Open navigation"
                variant="ghost"
                size="icon"
                className="lg:hidden"
              >
                <Menu />
              </Button>
            </DialogTrigger>
            <DialogContent
              aria-describedby={undefined}
              className="top-0 left-0 translate-x-0 translate-y-0 h-dvh w-68 rounded-none p-0 bg-card"
            >
              <DialogTitle className="sr-only">Navigation</DialogTitle>
              <Sidebar close={() => setOpen(false)} />
            </DialogContent>
          </Dialog>
          <Button
            size="icon"
            variant="ghost"
            className="hidden lg:inline-flex"
            aria-label="Toggle sidebar"
            aria-expanded={!mini}
            aria-controls="workspace-sidebar"
            onClick={() => setMini(!mini)}
          >
            <PanelLeft />
          </Button>
          <span className="muted hidden sm:block">
            Workspace /{" "}
            {links.find((l) => base + l.href === path)?.name ??
              (path === "/demo/compare" ? "Compare fixes" : "Review results")}
          </span>
          <span
            className={cn(
              "inline-flex items-center gap-2 rounded-md px-2.5 h-7 text-xs font-medium ml-auto",
              mock
                ? "text-warning bg-warning/10"
                : "bg-muted text-muted-foreground",
            )}
          >
            {mock ? (
              <>
                <FlaskConical size={14} /> Demo mode{" "}
                <span className="hidden md:inline">· Local data</span>
              </>
            ) : (
              <>
                <HardDrive size={14} />
                Signed in
              </>
            )}
          </span>
          {mock && (
            <Link
              className="text-xs font-medium text-primary hover:underline sm:text-sm"
              href="/signup"
            >
              Sign up
            </Link>
          )}
          <ThemeButton account={accountTheme} />
        </header>
        {accountTheme?.error && (
          <p
            role="alert"
            className="px-4 pt-4 text-sm text-destructive md:px-8"
          >
            Could not save your color theme. Try again.
          </p>
        )}
        <main
          id="workspace-content"
          tabIndex={-1}
          key={path}
          className="enter p-4 pt-7 md:p-8 xl:p-10 max-w-[1480px] mx-auto space-y-6"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
