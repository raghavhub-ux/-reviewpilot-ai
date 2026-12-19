"use client";
import Link from "next/link";
import { ArrowUpRight, Menu, X } from "lucide-react";
import { useState } from "react";
import { Brand } from "./brand";
import { Button } from "./ui/button";
import { ThemeButton } from "./theme";
export function MarketingNav() {
  const [open, setOpen] = useState(false);
  const links = ["Features", "How it works", "FAQ"].map((label) => (
    <a
      key={label}
      href={"#" + label.toLowerCase().replaceAll(" ", "-")}
      onClick={() => setOpen(false)}
      className="hover:text-primary"
    >
      {label}
    </a>
  ));
  return (
    <header className="relative z-10 border-b border-border/65 bg-background/80">
      <div className="mx-auto max-w-[1260px] flex h-[74px] max-sm:h-16 items-center justify-between px-5 md:px-10">
        <Brand />
        <nav className="hidden lg:flex gap-9 text-sm text-muted-foreground font-medium">
          {links}
        </nav>
        <div className="flex gap-2 sm:gap-4 items-center">
          <ThemeButton />
          <Link
            href="/login"
            className="hidden sm:block text-sm font-medium hover:text-primary mr-2"
          >
            Log in
          </Link>
          <Button asChild className="hidden sm:inline-flex rounded-lg">
            <Link href="/signup">
              Get started <ArrowUpRight />
            </Link>
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="lg:hidden"
            aria-expanded={open}
            aria-label="Navigation"
            onClick={() => setOpen(!open)}
          >
            {open ? <X /> : <Menu />}
          </Button>
        </div>
      </div>
      {open && (
        <nav className="absolute inset-x-0 top-full flex flex-col gap-5 border-y px-6 py-5 bg-card shadow-xl lg:hidden">
          {links}
          <Link href="/login">Log in</Link>
          <Link href="/signup" className="text-primary">
            Get started
          </Link>
        </nav>
      )}
    </header>
  );
}
