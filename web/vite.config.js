import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In production (Vercel) this config is not used for serving - vercel.json handles it.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    host: '127.0.0.1',
    strictPort: true,
  },
  preview: {
    port: 3000,
    host: '127.0.0.1',
    strictPort: true,
  }
});
