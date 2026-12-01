import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  // Keep the landing page independent of the parent app's Tailwind/PostCSS setup.
  css: { postcss: { plugins: [] } },
  server: { strictPort: true },
});
