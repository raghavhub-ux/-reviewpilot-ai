"use client";
import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { Button } from "../ui/button";
export function CopyCode({
  code,
  label = "code",
}: {
  code: string;
  label?: string;
}) {
  const [status, setStatus] = useState("Copy");
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setStatus("Copied");
    } catch {
      setStatus("Copy failed");
    }
    setTimeout(() => setStatus("Copy"), 2000);
  }
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      aria-label={"Copy " + label}
      disabled={!code}
      onClick={copy}
    >
      {status === "Copied" ? <Check /> : <Copy />}
      <span aria-live="polite">{status}</span>
    </Button>
  );
}
