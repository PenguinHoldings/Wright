import path from 'node:path'
import type { NextConfig } from 'next'

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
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
  experimental: {
    proxyTimeout: 90_000,
    // Pascal's packages are barrels over everything the editor ships; the app names what it uses
    // (viewer/bootstrap.ts) and only that is bundled.
    optimizePackageImports: ['@pascal-app/nodes', '@pascal-app/editor', '@pascal-app/core', '@pascal-app/viewer', 'lucide-react'],
  },
  // What the 3D loads from /public never changes under its name: let browsers keep it.
  async headers() {
    const cached = ['textures', 'backplates', 'art', 'posters', 'taste'].map((dir) => ({
      source: `/${dir}/:path*`,
      headers: [{ key: 'Cache-Control', value: 'public, max-age=2592000, stale-while-revalidate=86400' }],
    }))
    // Every page: no framing by other sites, no MIME sniffing, no full URLs (share tokens) leaked
    // to other sites, and no camera, microphone or location unless a page is changed to ask.
    const security = {
      source: '/:path*',
      headers: [
        { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
      ],
    }
    return [security, ...cached]
  },
  async rewrites() {
    const backend = process.env.WRIGHT_API_ORIGIN ?? 'http://127.0.0.1:8000'
    return [{ source: '/api/:path*', destination: `${backend}/api/:path*` }]
  },
}

export default config
