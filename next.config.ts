import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  webpack: (config, { isServer }) => {
    config.experiments = {
      ...config.experiments,
      asyncWebAssembly: true,
      layers: true,
    };

    // Ensure @anomaorg/arm-bindings .wasm loaded via new URL(..., import.meta.url)
    // is emitted as a static browser asset with zero 404s.
    config.module.rules.push({
      test: /\.wasm$/,
      type: "asset/resource",
      generator: {
        filename: isServer ? "../static/wasm/[name].[hash][ext]" : "static/wasm/[name].[hash][ext]",
      },
    });

    return config;
  },
};

export default nextConfig;
