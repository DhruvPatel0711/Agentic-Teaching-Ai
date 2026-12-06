import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// Dev: the browser talks to Vite; /api, /ws and /health are proxied to FastAPI.
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:8000',
      '/health': 'http://127.0.0.1:8000',
      '/ws': { target: 'ws://127.0.0.1:8000', ws: true },
    },
  },
  test: { exclude: ['e2e/**', 'node_modules/**', 'dist-validator/**'], environment: 'jsdom', globals: true, setupFiles: ['./src/test-setup.ts'] },
})
