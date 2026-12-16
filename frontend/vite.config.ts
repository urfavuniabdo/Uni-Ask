import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Dev server proxies API + SignalR to the ASP.NET Core backend.
export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/api': { target: 'http://127.0.0.1:5080', changeOrigin: true },
      '/hubs': { target: 'http://127.0.0.1:5080', changeOrigin: true, ws: true },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
