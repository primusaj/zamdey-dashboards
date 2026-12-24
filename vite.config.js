import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite' // 🛰️ Import the v4 plugin

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(), // 🛰️ Add it here
  ],
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
    proxy: {
      '/api': {
        target: 'https://api.zamdey.com',
        changeOrigin: true,
        secure: true,
        configure: (proxy) => {
          proxy.on('proxyReq', (proxyReq) => {
            proxyReq.setHeader('Origin', 'https://zamdey.com');
          });
        },
      },
      '/socket.io': {
        target: 'https://api.zamdey.com',
        changeOrigin: true,
        secure: true,
        ws: true,
        configure: (proxy) => {
          proxy.on('proxyReq', (proxyReq) => {
            proxyReq.setHeader('Origin', 'https://zamdey.com');
          });
          proxy.on('proxyReqWs', (proxyReq) => {
            proxyReq.setHeader('Origin', 'https://zamdey.com');
          });
        },
      },
    },
  },
})
