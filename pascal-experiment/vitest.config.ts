import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: {
      '@pascal-app/core': fileURLToPath(new URL('./node_modules/@pascal-app/core/dist/index.js', import.meta.url)),
    },
  },
  ssr: { noExternal: ['@pascal-app/core'] },
  test: { environment: 'node' },
})
