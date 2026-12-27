import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const target = env.VITE_PROXY_TARGET || 'http://localhost:8000'
  return {
    plugins: [react()],
    server: {
      port: 5173,
      host: true,          // reachable from Codespaces / containers
      allowedHosts: true,  // dev only: accept forwarded hostnames
      // Same-origin in development: the browser talks to /api, Vite forwards to FastAPI,
      // so the HttpOnly auth cookie works without any cross-site cookie settings.
      proxy: { '/api': { target, changeOrigin: true, rewrite: (p) => p.replace(/^\/api/, '') } },
    },
  }
})
