import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async redirects() {
    // 옛 주소로 들어온 화면은 대표 주소로 넘긴다. /api 는 자동 작업들이 옛 주소로 부르고 있어 그대로 둔다.
    return [{
      source: "/:path((?!api/|_next/).*)",
      has: [{ type: "host", value: "findnow-five.vercel.app" }],
      destination: "https://findnow.co.kr/:path",
      permanent: true,
    }];
  },
  async rewrites() {
    return [{ source: "/sitemap-apt-:page(\\d+).xml", destination: "/sitemap-apt/:page" }];
  },
};

export default nextConfig;
