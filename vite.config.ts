import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  base: './',
  publicDir: mode === 'demo' ? false : 'public',
  build: mode === 'demo'
    ? { outDir: 'dist-demo', rollupOptions: { input: 'demo.html' }, assetsInlineLimit: 1e6 }
    : { outDir: 'dist' },
}))
