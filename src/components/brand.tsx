import Link from "next/link";
export function Mark({ size = 32 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 34 34"
      fill="currentColor"
      aria-hidden
      className="text-primary"
    >
      <path d="M1 14 33 3 13 18Z" />
      <path fill="#119c9c" d="M13 18 33 3 15 26Z" />
      <path fill="#32b6ca" d="M15 26 17 20 21 23Z" />
      <path d="M17 20 33 3 26 30Z" />
    </svg>
  );
}
export function Brand() {
  return (
    <Link
      href="/"
      aria-label="ReviewPilot AI home"
      className="inline-flex items-center gap-2 font-semibold text-xl tracking-[-.045em]"
    >
      <Mark />
      <span>
        ReviewPilot<span className="text-primary"> AI</span>
      </span>
    </Link>
  );
}
