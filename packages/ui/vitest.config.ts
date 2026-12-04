import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      'pinxiang-core': path.resolve(__dirname, '../core/src/index.ts'),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test-setup.ts'],
    include: ['**/*.test.ts', '**/*.test.tsx'],
    exclude: ['**/node_modules/**', '**/dist/**', '**/.git/**', '**/scripts/**'],
    // 用独立进程池：默认的 worker 线程池在本机会偶发临时目录写入失败，
    // 导致某个测试文件被静默跳过（测试数从 28 掉到 22）。fork 更稳。
    pool: 'forks',
  },
});
