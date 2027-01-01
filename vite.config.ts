import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import fs from 'node:fs'

const URL = 'https://nickolas543.github.io/todi/'

/** Lo que solo necesita la versión web: icono, instalación, vista previa del enlace y uso sin internet. */
const webApp = (): Plugin => ({
  name: 'todi-web',
  transformIndexHtml: {
    order: 'post',
    handler: (_html, { bundle }) => [
      ...Object.keys(bundle ?? {}).filter((f) => f.endsWith('.woff2')).map((f) => ({ tag: 'link', attrs: { rel: 'preload', href: './' + f, as: 'font', type: 'font/woff2', crossorigin: '' } })),
      { tag: 'link', attrs: { rel: 'manifest', href: './manifest.webmanifest' } },
      { tag: 'link', attrs: { rel: 'icon', type: 'image/png', href: './icon-192.png' } },
      { tag: 'link', attrs: { rel: 'apple-touch-icon', href: './icon-180.png' } },
      { tag: 'meta', attrs: { name: 'mobile-web-app-capable', content: 'yes' } },
      { tag: 'meta', attrs: { name: 'apple-mobile-web-app-capable', content: 'yes' } },
      { tag: 'meta', attrs: { name: 'apple-mobile-web-app-title', content: 'Todi' } },
      { tag: 'meta', attrs: { name: 'description', content: 'El juego del dado para tomar con amigos. Sin registro. Solo para mayores de 18.' } },
      { tag: 'meta', attrs: { property: 'og:title', content: 'Todi' } },
      { tag: 'meta', attrs: { property: 'og:description', content: 'El juego del dado para tomar con amigos. +18' } },
      { tag: 'meta', attrs: { property: 'og:image', content: URL + 'preview.jpg' } },
      { tag: 'meta', attrs: { property: 'og:url', content: URL } },
    ].map((t) => ({ ...t, injectTo: 'head' as const })),
  },
  // Al final, sw.js recibe la lista de archivos y una versión que cambia solo si cambió algo.
  closeBundle() {
    const files = (fs.readdirSync('dist', { recursive: true }) as string[]).map((f) => f.replaceAll('\\', '/')).filter((f) => /\.\w+$/.test(f) && !/^(sw\.js|preview\.jpg)$/.test(f)).sort()
    const hash = createHash('sha256')
    for (const f of files) hash.update(f).update(fs.readFileSync('dist/' + f))
    const list = ['./', ...files.filter((f) => f !== 'index.html').map((f) => './' + f)]
    fs.writeFileSync('dist/sw.js', fs.readFileSync('web/sw.js', 'utf8').replace("'__VERSION__'", `'todi-${hash.digest('hex').slice(0, 12)}'`).replace("['__FILES__']", JSON.stringify(list)))
  },
})

// Normal: la web se compila directo dentro del proyecto Android. Con `--mode web`: página instalable en dist/.
export default defineConfig(({ mode }) => {
  const web = mode === 'web'
  return {
    base: './',
    publicDir: web && 'web',
    plugins: [react(), web && webApp()],
    build: web
      ? { outDir: 'dist', emptyOutDir: true, target: ['safari15.4', 'chrome100'], chunkSizeWarningLimit: 900 }
      : { outDir: 'android/app/src/main/assets/www', emptyOutDir: true, target: 'chrome87', chunkSizeWarningLimit: 900 },
    server: { port: 5188, strictPort: true },
  }
})
