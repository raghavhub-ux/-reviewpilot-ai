"use client";
import Link from "next/link";
import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Brand } from "./brand";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { ThemeButton } from "./theme";
import { Waves } from "./waves";
import { browser } from "@/lib/supabase/browser";
import { config } from "@/lib/supabase/config";
const titles = {
  login: "Welcome back",
  signup: "Create an account",
  forgot: "Forgot password?",
  reset: "Choose a new password",
};
const labels = {
  login: "Log in",
  signup: "Sign up",
  forgot: "Email reset link",
  reset: "Save password",
};
export function Auth({
  mode = "login",
  expired = false,
  failed = false,
}: {
  mode?: keyof typeof titles;
  expired?: boolean;
  failed?: boolean;
}) {
  const [show, setShow] = useState(false),
    [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(
    expired
      ? "Your session expired. Sign in again to continue."
      : failed
        ? "Link expired or invalid. Request a fresh link and open it in the same browser."
        : "",
  );
  const access = mode === "login" || mode === "signup";
  async function submit(form?: FormData) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const auth = browser().auth;
      const callback = location.origin + "/auth/callback";
      if (!form) {
        const { error } = await auth.signInWithOAuth({
          provider: "github",
          options: { redirectTo: callback },
        });
        if (error) throw error;
        return;
      }
      const email = String(form.get("email") ?? "").trim(),
        password = String(form.get("password") ?? ""),
        name = String(form.get("name") ?? "").trim();
      if (mode === "signup") {
        if (!name || name.length > 48) {
          setMessage("Enter a name up to 48 characters.");
          return;
        }
        const { error, data } = await auth.signUp({
          email,
          password,
          options: { emailRedirectTo: callback, data: { display_name: name } },
        });
        if (error) throw error;
        if (!data.session) {
          setMessage(
            "Check your email. Open the confirmation link in this browser, or log in if you already have an account.",
          );
          return;
        }
      } else if (mode === "forgot") {
        const { error } = await auth.resetPasswordForEmail(email, {
          redirectTo: callback + "?flow=reset",
        });
        if (error) throw error;
        setMessage(
          "If the account exists, open the reset link in your email in this browser.",
        );
        return;
      } else if (mode === "reset") {
        const { error } = await auth.updateUser({ password });
        if (error) throw error;
        setMessage("Password updated. You can open your dashboard.");
        return;
      } else {
        const { error } = await auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
      location.replace("/dashboard");
    } catch {
      setMessage(
        mode === "login" && form
          ? "Login failed. Check your credentials and confirm your email."
          : "Request failed. Check your details, password policy or provider settings and retry shortly.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="relative isolate min-h-dvh overflow-hidden">
      <Waves />
      <header className="relative flex justify-between p-5 sm:px-10">
        <Brand />
        <ThemeButton />
      </header>
      <main className="relative enter max-w-[460px] mx-auto px-4 py-10 sm:pt-[9vh]">
        <div className="panel shadow-lg p-6 sm:p-9">
          <p className="kicker">ReviewPilot AI</p>
          <h1 className="font-semibold text-3xl tracking-tight my-3">
            {titles[mode]}
          </h1>
          {!config() ? (
            <p className="muted">
              Accounts require Supabase setup. You can still try the local demo.
            </p>
          ) : (
            <>
              <form
                method="post"
                className="space-y-5 my-6"
                onSubmit={(e) => {
                  e.preventDefault();
                  void submit(new FormData(e.currentTarget));
                }}
              >
                {mode === "signup" && (
                  <div className="grid gap-2">
                    <Label htmlFor="name">Name</Label>
                    <Input
                      name="name"
                      id="name"
                      autoComplete="name"
                      maxLength={48}
                      required
                    />
                  </div>
                )}
                {mode !== "reset" && (
                  <div className="grid gap-2">
                    <Label htmlFor="email">Email</Label>
                    <Input
                      id="email"
                      name="email"
                      type="email"
                      maxLength={254}
                      autoComplete="email"
                      required
                    />
                  </div>
                )}
                {mode !== "forgot" && (
                  <div className="grid gap-2">
                    <Label htmlFor="password">Password</Label>
                    <div className="relative">
                      <Input
                        id="password"
                        name="password"
                        type={show ? "text" : "password"}
                        autoComplete={
                          mode === "login" ? "current-password" : "new-password"
                        }
                        required
                        minLength={mode === "login" ? 1 : 8}
                        maxLength={128}
                        placeholder={
                          mode === "login"
                            ? "Enter password"
                            : "At least 8 characters"
                        }
                        className="pr-10"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="absolute top-0.5 right-1"
                        aria-label={show ? "Hide password" : "Show password"}
                        onClick={() => setShow(!show)}
                      >
                        {show ? <EyeOff /> : <Eye />}
                      </Button>
                    </div>
                  </div>
                )}
                {mode === "login" && (
                  <Link
                    href="/forgot-password"
                    className="text-sm text-primary block"
                  >
                    Forgot password?
                  </Link>
                )}
                <Button disabled={busy} className="w-full h-10" type="submit">
                  {busy ? "Please wait…" : labels[mode]}
                </Button>
              </form>
              {access && (
                <Button
                  disabled={busy}
                  variant="outline"
                  className="w-full"
                  onClick={() => submit()}
                >
                  Continue with GitHub
                </Button>
              )}
            </>
          )}
          <p role="status" className="my-4 text-sm text-primary">
            {message}
          </p>
          <div className="flex justify-between text-sm">
            <Link href={mode === "login" ? "/signup" : "/login"}>
              {mode === "login" ? "Create an account" : "Log in"}
            </Link>
            <Link href="/dashboard">Dashboard</Link>
          </div>
        </div>
        <Link
          className="block text-center mt-6 text-sm hover:text-primary"
          href="/demo/dashboard"
        >
          Explore local demo
        </Link>
      </main>
    </div>
  );
}
