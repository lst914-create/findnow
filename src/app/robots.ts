import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://findnow.co.kr";

  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/api/",
        "/admin/",
        "/dashboard/",
        "/membership/",
        "/field-visit/payment",
        "/inquiries",
      ],
    },
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
