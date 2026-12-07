import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// The browser talks to Vite; /api, /ws and /health are proxied to FastAPI.
const proxy = {
  '/api': 'http://127.0.0.1:8000',
  '/health': 'http://127.0.0.1:8000',
  '/ws': { target: 'ws://127.0.0.1:8000', ws: true },
}

export default defineConfig({
  plugins: [react()],
  server: { proxy },
  preview: { proxy }, // the production build is checked end to end with the same wiring
  test: { exclude: ['e2e/**', 'node_modules/**', 'dist-validator/**'], environment: 'jsdom', globals: true, setupFiles: ['./src/test-setup.ts'], testTimeout: 20_000 /* axe sweeps are slow when every file runs at once */ },
})
