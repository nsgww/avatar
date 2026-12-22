import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // Expose on the LAN so a PC browser can reach the dev server on the K3
    // board (default localhost-only cannot be opened remotely).
    host: true,
    proxy: {
      // Dev: forward API calls to the avatar backend running on the K3 board.
      // Override the target with AVATAR_BACKEND=http://host:port npm run dev
      '/api': {
        target: process.env.AVATAR_BACKEND ?? 'http://127.0.0.1:9876',
        changeOrigin: true,
      },
    },
  },
})
