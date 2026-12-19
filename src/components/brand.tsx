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
      <path d="M1 16 33 1 21 33 15 21 28 6 12 19Z" />
      <path fill="#32b6ca" d="m12 21 2 5-6 5z" />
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
