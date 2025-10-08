import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: '/lms',
  server: {
    host: '0.0.0.0',
    port: 5013,
    allowedHosts: true,
    proxy: {
      '/api': {
        target: 'http://localhost:5001', // ✅ Updated backend port
        changeOrigin: true,
        secure: false,
      },
    },
  },
  optimizeDeps: {
    exclude: ['lucide-react'],
  },
});
