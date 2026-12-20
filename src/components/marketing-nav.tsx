"use client";
import Link from "next/link";
import { ArrowUpRight, Menu, X } from "lucide-react";
import { useRef, useState } from "react";
import { Brand } from "./brand";
import { ThemeButton } from "./theme";
export function MarketingNav() {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const items = [
    ["Features", "/features"],
    ["How it works", "/#how-it-works"],
    ["Pricing", "/pricing"],
    ["FAQ", "/#faq"],
  ].map(([label, href]) => (
    <Link href={href} key={label} onClick={() => setOpen(false)}>
      {label}
    </Link>
  ));
  return (
    <header
      className="topbar"
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          setOpen(false);
          toggle.current?.focus();
        }
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:bg-card focus:p-3"
      >
        Skip to content
      </a>
      <div className="wrap flex items-center justify-between h-[72px] max-sm:h-16">
        <Brand />
        <nav aria-label="Product" className="hidden lg:flex gap-9">
          {items}
        </nav>
        <div className="flex items-center gap-3 sm:gap-5">
          <ThemeButton />
          <Link href="/login" className="hidden sm:block">
            Log in
          </Link>
          <Link className="action compact hidden sm:inline-flex" href="/signup">
            Get started <ArrowUpRight size={16} />
          </Link>
          <button
            ref={toggle}
            type="button"
            aria-expanded={open}
            aria-label="Navigation"
            aria-controls="mobile-links"
            onClick={() => setOpen(!open)}
            className="p-2 lg:hidden"
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </div>
      <nav
        id="mobile-links"
        aria-label="Mobile"
        className={
          open
            ? "absolute top-full inset-x-0 flex flex-col gap-5 bg-card px-6 py-6 border-y shadow-xl lg:hidden"
            : "hidden"
        }
      >
        {items}
        <Link href="/login">Log in</Link>
        <Link href="/signup">Get started</Link>
      </nav>
    </header>
  );
}
