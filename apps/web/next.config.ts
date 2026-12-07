import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          ...(process.env.NODE_ENV === "development"
            ? []
            : [{ key: "X-Frame-Options", value: "DENY" }]),
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              "base-uri 'self'",
              "object-src 'none'",
              process.env.NODE_ENV === "development" ? "frame-ancestors 'self'" : "frame-ancestors 'none'",
              "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://challenges.cloudflare.com https://accounts.google.com https://apis.google.com https://auth.magic.link https://*.magic.link",
              "worker-src 'self' blob:",
              "form-action 'self'",
              "style-src 'self' 'unsafe-inline'",
              "img-src 'self' data: blob: https:",
              "font-src 'self' data: https://fonts.reown.com",
              "child-src https://verify.walletconnect.com https://verify.walletconnect.org https://secure.walletconnect.com https://secure.walletconnect.org https://auth.magic.link https://*.magic.link",
              "frame-src https://verify.walletconnect.com https://verify.walletconnect.org https://secure.walletconnect.com https://secure.walletconnect.org https://auth.magic.link https://*.magic.link https://challenges.cloudflare.com https://accounts.google.com https://apis.google.com",
              "connect-src 'self' http://localhost:* http://127.0.0.1:* ws://localhost:* ws://127.0.0.1:* https://*.supabase.co wss://*.supabase.co https://api.pmxt.dev https://api.mainnet-beta.solana.com wss://api.mainnet-beta.solana.com https://api.devnet.solana.com wss://api.devnet.solana.com https://devnet.helius-rpc.com wss://devnet.helius-rpc.com https://*.helius-rpc.com wss://*.helius-rpc.com https://*.walletconnect.com wss://*.walletconnect.com https://*.walletconnect.org wss://*.walletconnect.org wss://www.walletlink.org https://api.web3modal.org https://api.web3modal.com https://api.reown.com https://cloud.reown.com https://auth.magic.link https://*.magic.link https://gamma-api.polymarket.com https://clob.polymarket.com https://accounts.google.com https://oauth2.googleapis.com https://www.googleapis.com",
            ].join("; "),
          },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "polymarket-upload.s3.us-east-2.amazonaws.com" },
      { protocol: "https", hostname: "polymarket-upload.s3.amazonaws.com" },
      { protocol: "https", hostname: "polymarket.com" },
      { protocol: "https", hostname: "www.polymarket.com" },
      { protocol: "https", hostname: "kalshi-public-docs.s3.amazonaws.com" },
      { protocol: "https", hostname: "kalshi-prod-public.s3.amazonaws.com" },
      { protocol: "https", hostname: "kalshi-prod-public.s3.us-east-1.amazonaws.com" },
      { protocol: "https", hostname: "kalshi.com" },
      { protocol: "https", hostname: "www.kalshi.com" },
      { protocol: "https", hostname: "theme.kalshi.com" },
    ],
  },
  serverExternalPackages: [
    "pg",
    "@electric-sql/pglite",
    "@solana/web3.js",
    "@solana/spl-token",
    "bs58",
    "pmxtjs",
    "pmxt-core",
  ],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
