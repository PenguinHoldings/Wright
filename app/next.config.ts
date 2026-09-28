import path from 'node:path'
import type { NextConfig } from 'next'

const config: NextConfig = {
  reactStrictMode: true,
  output: 'standalone',
  // npm workspace: trace from the repo root so the standalone bundle carries engine + hoisted deps.
  outputFileTracingRoot: path.join(__dirname, '..'),
  // @pascal-app/nodes imports @pascal-app/editor source (panels/tools) — it must be transpiled
  // even though Wright never renders the editor. ESLint forbids importing it directly.
  transpilePackages: ['@pascal-app/core', '@pascal-app/editor', '@pascal-app/nodes', '@pascal-app/viewer', '@wright/engine'],
  agentRules: false,
  devIndicators: false,
  // `npm run dev:lan`: let a phone on the same Wi-Fi load the dev server's assets.
  allowedDevOrigins: ['192.168.*.*', '10.*.*.*', '172.16.*.*'],
  images: { unoptimized: true },
  // Designer turns (the taste interview, the agent) can take longer than the 30 s default.
  experimental: { proxyTimeout: 90_000 },
  async rewrites() {
    const backend = process.env.WRIGHT_API_ORIGIN ?? 'http://127.0.0.1:8000'
    return [{ source: '/api/:path*', destination: `${backend}/api/:path*` }]
  },
}

export default config
