import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      // Dev: forward API calls to the avatar backend running on the K3 board.
      // Override the target with AVATAR_BACKEND=http://host:port npm run dev
      '/api': {
        target: process.env.AVATAR_BACKEND ?? 'http://127.0.0.1:8765',
        changeOrigin: true,
      },
    },
  },
})
