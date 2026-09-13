import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // heic-convert ships a libheif wasm module and sharp ships native binaries;
  // keep both a runtime require rather than letting webpack bundle them
  // (server-only: OCR extract + the crop-fidelity check).
  serverExternalPackages: ["heic-convert", "sharp"],
};

export default nextConfig;
