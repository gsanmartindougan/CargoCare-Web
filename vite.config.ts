import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/v1/realtime': { target: 'http://127.0.0.1:8085', changeOrigin: true, ws: true },
      '/v1': { target: 'http://127.0.0.1:8085', changeOrigin: true },
    },
  },
});
