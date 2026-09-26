import type { NextConfig } from 'next'

const config: NextConfig = {
  reactStrictMode: true,
  output: 'standalone',
  // @pascal-app/nodes imports @pascal-app/editor source (panels/tools) — it must be transpiled
  // even though Wright never renders the editor. ESLint forbids importing it directly.
  transpilePackages: ['@pascal-app/core', '@pascal-app/editor', '@pascal-app/nodes', '@pascal-app/viewer', '@wright/engine'],
  agentRules: false,
  devIndicators: false,
  images: { unoptimized: true },
  async rewrites() {
    const backend = process.env.WRIGHT_API_ORIGIN ?? 'http://127.0.0.1:8000'
    return [{ source: '/api/:path*', destination: `${backend}/api/:path*` }]
  },
}

export default config
