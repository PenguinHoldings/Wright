import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: {
    'process.env': JSON.stringify({}),
  },
  // The AutoCAD reader looks its classes up by name. Renamed by the minifier (or by the dev
  // server's bundling), it drops most of a DXF without an error. cad-read.ts checks for this.
  esbuild: { keepNames: true },
  optimizeDeps: { include: ['@node-projects/acad-ts'], esbuildOptions: { keepNames: true } },
  build: {
    // Split the heavy 3D stack out of the app chunk so it caches independently and the
    // browser can fetch chunks in parallel. The path tracer (unused in the edit loop) lands
    // in its own chunk. Order matters: @react-three matches "react", so check it first.
    rollupOptions: {
      output: {
        // Split the heavy 3D stack AND the React runtime into their own cacheable chunks.
        // React must be its own chunk: otherwise Rollup co-locates it with r3f (which also
        // depends on React), so the tiny entry — which needs react-dom — statically pulls the
        // r3f→three chunks and the landing/auth page downloads the whole 3D stack it never uses.
        // (An earlier attempt caused a circular vendor↔react white screen; that came from a
        // catch-all vendor chunk, which no longer exists — react here has no outgoing edges to
        // app chunks, so there is no cycle. Match react/react-dom/scheduler precisely so
        // @react-three and react-reconciler are NOT swept in.)
        manualChunks(id) {
          // Vite's dynamic-import helper (__vitePreload) otherwise gets parked in the r3f chunk,
          // so the tiny entry — which uses it for lazy(App) — statically imports r3f→three and
          // the landing page preloads the whole 3D stack. Pin it to the react chunk the entry
          // already loads. (Not under node_modules, so this must run before the guard below.)
          if (id.includes('preload-helper')) return 'react'
          if (!id.includes('node_modules')) return undefined
          if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('/scheduler/')) return 'react'
          // zustand (+ its use-sync-external-store shim) is used by every store, eager and lazy.
          // Left to Rollup it lands in the r3f chunk, so the eager stores drag in r3f→three on
          // the landing page. It's react-adjacent (depends on useSyncExternalStore), so pin it to
          // the react chunk the entry already loads — no 3D stack pulled for a store import.
          if (id.includes('/zustand/') || id.includes('/use-sync-external-store/')) return 'react'
          if (id.includes('three-gpu-pathtracer')) return 'pathtracer'
          if (id.includes('@react-three') || id.includes('postprocessing') || id.includes('n8ao')) return 'r3f'
          if (id.includes('/three/') || id.includes('three-stdlib') || id.includes('/three-mesh')) return 'three'
          return undefined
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
