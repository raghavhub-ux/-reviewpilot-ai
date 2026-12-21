"use client";
import { Sun, Moon } from "lucide-react";
import { ThemeProvider, useTheme } from "next-themes";
import { createContext, useContext, useLayoutEffect, useState } from "react";
import { Button } from "@/components/ui/button";

type ColorTheme = "light" | "dark";
const AccountThemeOverride = createContext<
  ((theme: ColorTheme | undefined) => void) | null
>(null);

export function AppThemeProvider({ children }: { children: React.ReactNode }) {
  const [accountTheme, setAccountTheme] = useState<ColorTheme>();
  return (
    <AccountThemeOverride.Provider value={setAccountTheme}>
      <ThemeProvider
        attribute="class"
        defaultTheme="dark"
        enableSystem={false}
        disableTransitionOnChange
        forcedTheme={accountTheme}
      >
        {children}
      </ThemeProvider>
    </AccountThemeOverride.Provider>
  );
}

export function useAccountThemeOverride(dark: boolean | undefined) {
  const setOverride = useContext(AccountThemeOverride);
  useLayoutEffect(() => {
    if (dark === undefined || !setOverride) return;
    setOverride(dark ? "dark" : "light");
    return () => setOverride(undefined);
  }, [dark, setOverride]);
}

export type AccountTheme = {
  dark: boolean;
  saving: boolean;
  error: boolean;
  setDark: (dark: boolean) => void;
};

export function ThemeButton({ account }: { account?: AccountTheme }) {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Toggle color theme"
      aria-pressed={account?.dark}
      aria-disabled={account?.saving || undefined}
      onClick={() => {
        if (account) {
          account.setDark(!account.dark);
        } else {
          setTheme(resolvedTheme === "dark" ? "light" : "dark");
        }
      }}
    >
      <Sun className="hidden size-[18px] dark:block" />
      <Moon className="size-[18px] dark:hidden" />
    </Button>
  );
}
