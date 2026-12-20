import type { MetadataRoute } from "next";
import { origin, publicPaths } from "@/lib/public-site";
export default function sitemap(): MetadataRoute.Sitemap {
  return publicPaths.map((path) => ({ url: origin + path }));
}
