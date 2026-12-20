import { Frame, Intro } from "@/components/public-site";
import Link from "next/link";
export const metadata = { title: "Page not found" };
export default function Missing() {
  return (
    <Frame>
      <Intro label="Error 404" title="This page is off the map.">
        The link may be out of date. Head back to ReviewPilot or explore an
        example.
      </Intro>
      <div className="flex gap-6 pb-28">
        <Link href="/" className="text-link">
          Back home
        </Link>
        <Link href="/demo/dashboard" className="text-link">
          Open demo
        </Link>
      </div>
    </Frame>
  );
}
