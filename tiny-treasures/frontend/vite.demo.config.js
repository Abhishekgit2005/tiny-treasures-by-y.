// Builds ONE self-contained HTML file (preview only). Normal development/production builds use vite.config.js.
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'

export default defineConfig({
  plugins: [react(), viteSingleFile()],
  publicDir: false,
  define: { 'import.meta.env.VITE_DEMO': '"1"' },
  build: { outDir: 'dist-demo', emptyOutDir: true, assetsInlineLimit: 100000000, cssCodeSplit: false, rollupOptions: { input: 'demo.html' } },
})
