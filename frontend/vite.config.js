import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// /api goes to the backend on this machine, so the browser only ever talks to
// one origin. That is what lets a public tunnel (Cloudflare) expose just the
// frontend port while the API, database and broker stay on localhost.
const apiProxy = {
  '/api': {
    target: 'http://localhost:3000',
    changeOrigin: true,
  },
}

// Hosts allowed through a public tunnel, for example .trycloudflare.com
const tunnelHosts = (process.env.PUBLIC_DEMO_HOSTS || '.trycloudflare.com')
  .split(',')
  .map((host) => host.trim())
  .filter(Boolean)

export default defineConfig({
  plugins: [react()],

  server: {
    proxy: apiProxy,
  },

  // npm run build then npm run preview serves the built app for public demos
  preview: {
    port: 4173,
    strictPort: true,
    proxy: apiProxy,
    allowedHosts: tunnelHosts,
  },
})
