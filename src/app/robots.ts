import type { MetadataRoute } from "next";
import { origin, indexable } from "@/lib/public-site";
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      disallow: indexable
        ? [
            "/api/",
            "/auth/",
            "/dashboard",
            "/settings",
            "/repositories",
            "/reviews/",
            "/billing",
            "/history",
            "/analytics",
            "/editor",
            "/pull-requests",
            "/reset-password",
          ]
        : ["/"],
    },
    sitemap: origin + "/sitemap.xml",
  };
}
