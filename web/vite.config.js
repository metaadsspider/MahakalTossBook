import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Dev server must listen on 0.0.0.0:3000 for the sandbox preview gateway.
// In production (Vercel) this config is not used for serving - vercel.json handles it.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    host: '0.0.0.0',
    strictPort: true,
    allowedHosts: true
  },
  preview: {
    port: 3000,
    host: '0.0.0.0',
    strictPort: true,
    allowedHosts: true
  }
});
