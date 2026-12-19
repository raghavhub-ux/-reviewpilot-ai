"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Eye, EyeOff } from "lucide-react";
import { Brand } from "./brand";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { ThemeButton } from "./theme";
import { Waves } from "./waves";
export function Auth({ signup = false }: { signup?: boolean }) {
  const [show, setShow] = useState(false);
  const router = useRouter();
  return (
    <div className="relative isolate min-h-dvh overflow-hidden">
      <Waves />
      <header className="relative flex justify-between p-5 sm:px-10">
        <Brand />
        <ThemeButton />
      </header>
      <main className="relative enter max-w-[460px] mx-auto px-4 py-10 sm:pt-[9vh]">
        <div className="panel shadow-lg p-6 sm:p-9">
          <p className="kicker">Demo mode</p>
          <h1 className="font-semibold text-3xl tracking-tight my-3">
            {signup ? "Create an account" : "Welcome back"}
          </h1>
          <p className="muted leading-relaxed">
            Try the form with sample details. No account is created and
            credentials are never submitted or stored by ReviewPilot.
          </p>
          <form
            className="space-y-5 my-6"
            autoComplete="off"
            onSubmit={(e) => {
              e.preventDefault();
              e.currentTarget.reset();
              router.push("/dashboard");
            }}
          >
            {signup && (
              <div className="grid gap-2">
                <Label htmlFor="name">Name</Label>
                <Input
                  id="name"
                  placeholder="Alex Morgan"
                  required
                  pattern=".*\S.*"
                />
              </div>
            )}
            <div className="grid gap-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                placeholder="alex@example.com"
                required
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="password">Sample password</Label>
              <div className="relative">
                <Input
                  id="password"
                  type={show ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  placeholder="At least 8 characters"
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
            <Button className="w-full h-10" type="submit">
              {signup ? "Sign up" : "Log in"} to demo <ArrowRight />
            </Button>
          </form>
          <p className="text-center muted">
            {signup ? "Already have an account?" : "New to ReviewPilot?"}{" "}
            <Link
              href={signup ? "/login" : "/signup"}
              className="font-medium text-primary"
            >
              {signup ? "Log in" : "Sign up"}
            </Link>
          </p>
        </div>
        <Link
          className="block text-center mt-6 text-sm hover:text-primary"
          href="/dashboard"
        >
          Skip to demo →
        </Link>
      </main>
    </div>
  );
}
