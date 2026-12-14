import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Kiến trúc build kiểu CS 1.6:
 * - Lõi game (models, vũ khí, hành động, tính sát thương, hủy đạn, thư viện vật thể, shop, UI)
 *   được tách chunk rõ ràng, KHÔNG nhồi nhét toàn bộ map vào 1 file duy nhất.
 * - Các file map nằm ngoài trong thư mục public/maps/*.map.json (copy sang dist/maps/)
 *   và chỉ được fetch + dựng vật thể theo yêu cầu khi người chơi chọn map.
 */
export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    host: true,
    port: 5173
  },
  preview: {
    host: true,
    port: 4173
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three')) {
            return 'three-vendor';
          }
          if (
            id.includes('node_modules/react') ||
            id.includes('node_modules/react-dom') ||
            id.includes('node_modules/react-router')
          ) {
            return 'react-vendor';
          }
          return undefined;
        }
      }
    }
  }
});
