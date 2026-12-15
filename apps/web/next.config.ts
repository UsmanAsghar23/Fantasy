import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async redirects() {
    return [{ source: "/waivers", destination: "/players", permanent: false }];
  },
};

export default nextConfig;
