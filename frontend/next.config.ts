import type { NextConfig } from 'next'

/** Where Django runs. In production Nginx routes /api and /ws, so these rewrites are only used in development. */
const api = process.env.API_URL ?? 'http://127.0.0.1:8000'

const config: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  agentRules: false,
  experimental: { agentUpgrade: false },
  devIndicators: false,
  skipTrailingSlashRedirect: true,
  turbopack: { root: import.meta.dirname },
  rewrites: async () => [
    { source: '/api/:path*', destination: `${api}/api/:path*` },
    { source: '/ws/', destination: `${api}/ws/` },
  ],
  headers: async () => [{
    source: '/:path*',
    headers: [
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    ],
  }],
}
export default config
