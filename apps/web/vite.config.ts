import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Browser only ever talks to /api; the API holds the keys and calls third parties.
  preview: { proxy: { '/api': process.env.API_URL ?? 'http://127.0.0.1:8787' } },
  server: { port: 5173, proxy: { '/api': process.env.API_URL ?? 'http://127.0.0.1:8787' } },
});
