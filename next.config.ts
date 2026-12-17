import type { NextConfig } from "next"

const config: NextConfig = {
  output: process.env.STANDALONE_BUILD === "1" ? "standalone" : undefined,
  poweredByHeader: false,
  reactStrictMode: true,
  serverExternalPackages: ["sharp"],
  // The legal documents are read from disk, so standalone output has to be told.
  outputFileTracingIncludes: {
    "*": [
      "./node_modules/@kaperkunde/legal-docs/**/*",
      "./legal-fixtures/**/*",
      "./assets/fonts/*.ttf",
    ],
  },
  async headers() {
    // Static assets skip the proxy; they get the headers that do not need a nonce.
    return [
      {
        source: "/_next/static/:path*",
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      },
    ]
  },
}

export default config
