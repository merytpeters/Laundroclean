import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "*.tile.openstreetmap.org",
        port: "",
        pathname: "/**",
      },
    ],
  },

  async rewrites() {
    const isProduction = process.env.VERCEL_ENV === "production";
    const backendUrl = isProduction
    ? process.env.SERVER_API_URL
    : process.env.SERVER_API_URL_PREVIEW;

    if (!backendUrl) {
      throw new Error("SERVER_API_URL environment variable is not configured");
    }

    return [
      {
        source: "/api/v1/:path*",
        destination: `${backendUrl.replace(/\/+$/, "")}/api/v1/:path*`,
      },
    ];
  },
};

export default nextConfig;
