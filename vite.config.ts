import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api/poe2scout': {
        target: 'https://api.poe2scout.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/poe2scout/, ''),
        headers: {
          'User-Agent': 'PoE2-Craft-Architect/0.2',
        },
      },
    },
  },
});
