import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The floating dev badge sits on top of the legend and clutters screenshots.
  devIndicators: false,
};

export default nextConfig;
