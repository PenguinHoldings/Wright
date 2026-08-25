import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: {
    'process.env': JSON.stringify({}),
  },
  build: {
    // Split the heavy 3D stack out of the app chunk so it caches independently and the
    // browser can fetch chunks in parallel. The path tracer (unused in the edit loop) lands
    // in its own chunk. Order matters: @react-three matches "react", so check it first.
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined
          if (id.includes('three-gpu-pathtracer')) return 'pathtracer'
          if (id.includes('@react-three') || id.includes('postprocessing') || id.includes('n8ao')) return 'r3f'
          if (id.includes('/three/') || id.includes('three-stdlib') || id.includes('/three-mesh')) return 'three'
          if (id.includes('/react') || id.includes('/scheduler/')) return 'react'
          return 'vendor'
        },
      },
    },
    chunkSizeWarningLimit: 1500,
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
    },
  },
})
