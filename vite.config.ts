import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// La web se compila directo dentro del proyecto Android.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { outDir: 'android/app/src/main/assets/www', emptyOutDir: true, target: 'chrome87', chunkSizeWarningLimit: 900 },
  server: { port: 5188, strictPort: true },
})
