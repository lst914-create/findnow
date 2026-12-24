import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async rewrites() {
    return [{ source: "/sitemap-apt-:page(\\d+).xml", destination: "/sitemap-apt/:page" }];
  },
};

export default nextConfig;
