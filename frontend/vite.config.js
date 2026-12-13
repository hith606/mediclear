import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    target: 'es2020',
    sourcemap: false,
    rollupOptions: {
      output: {
        // Split heavy libraries into stable, cacheable chunks across Vercel reloads (Vite 8/Rolldown requires a function)
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('react-dom') || id.includes('react-router') || /[/\\]react[/\\]/.test(id)) {
            return 'vendor-react';
          }
          if (id.includes('recharts') || id.includes('d3-')) return 'vendor-charts';
          if (id.includes('leaflet')) return 'vendor-map';
          if (id.includes('html5-qrcode')) return 'vendor-qr';
          if (id.includes('axios')) return 'vendor-http';
          return undefined;
        },
      },
    },
  },
})
