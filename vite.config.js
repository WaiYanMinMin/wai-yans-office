import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig(({ mode }) => ({
  plugins: mode === 'singlefile' ? [viteSingleFile()] : [],
  build: {
    target: 'esnext',
  },
  server: {
    port: 5173,
    host: '127.0.0.1',
  },
}));
