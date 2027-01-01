// Lo que depende del celular: vibrar, compartir, botón Atrás y lo guardado.
import { useEffect, useRef } from 'react'
import type { State } from './game'

declare global {
  interface Window { TodiNative?: { share(text: string): void }; todiBack?: () => boolean }
}

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
export const buzz = (p: number | number[]) => { try { navigator.vibrate?.(p) } catch { /* sin vibración */ } }

export const WEB_URL = 'https://nickolas543.github.io/Todi/'
export const APK_URL = 'https://github.com/nickolas543/todi/releases/latest/download/Todi.apk'

/** Dónde corre: 'app' si ya está instalada; si no, el navegador de cada equipo. */
const ua = navigator.userAgent
export const place: 'app' | 'ios' | 'android' | 'pc' =
  window.TodiNative || matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone ? 'app'
  : /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? 'ios'
  : /Android/.test(ua) ? 'android' : 'pc'
/** Navegador dentro de otra app (Instagram, Facebook…): desde ahí no se puede instalar. */
export const embedded = place === 'ios' && (!/Safari\//.test(ua) || /FBAN|FBAV|Instagram|Line\//.test(ua))

/** Código que viene en el enlace de invitación (…/todi/#ABC23). */
export function invitedTo(length: number): string {
  const code = location.hash.slice(1)
  if (code.length !== length || !/^[A-Z2-9]+$/.test(code)) return ''
  history.replaceState(null, '', location.pathname)
  return code
}

/** Solo en la web: el teclado del iPhone tapa la página en vez de achicarla, y la pantalla se apagaría sola. */
export function setupWeb() {
  const vv = window.visualViewport, root = document.getElementById('root')!
  const fit = () => {
    const h = vv ? vv.height * vv.scale : innerHeight
    document.documentElement.classList.toggle('low', h <= 230)
    if (window.TodiNative) return
    const keyboard = !!vv && vv.scale < 1.05 && innerHeight - h > 80
    root.style.height = keyboard ? `${h}px` : ''
    root.style.top = keyboard ? `${vv.pageTop}px` : ''
    if (!keyboard && scrollY) scrollTo(0, 0)
  }
  fit()
  vv?.addEventListener('resize', fit); vv?.addEventListener('scroll', fit); addEventListener('resize', fit)
  if (window.TodiNative) return

  let lock: WakeLockSentinel | null = null
  const awake = async () => {
    if (document.visibilityState !== 'visible' || (lock && !lock.released)) return
    lock = await navigator.wakeLock?.request('screen').catch(() => null) ?? null
  }
  document.addEventListener('visibilitychange', awake); document.addEventListener('click', awake)
  if (import.meta.env.MODE === 'web') void navigator.serviceWorker?.register('./sw.js').catch(() => {})
}

/** Devuelve true si se abrió el menú de compartir, false si solo se copió. */
export async function share(text: string): Promise<boolean> {
  if (window.TodiNative) { window.TodiNative.share(text); return true }
  if (navigator.share && place !== 'pc') {
    try { await navigator.share({ text }); return true } catch (e) { if ((e as Error).name === 'AbortError') return true }
  }
  await navigator.clipboard?.writeText(text).catch(() => {})
  return false
}

const backs: { fn: () => void }[] = []
window.todiBack = () => { const top = backs[backs.length - 1]; top?.fn(); return !!top }
/** El botón Atrás de Android llama al último registrado. */
export function useBack(fn: () => void, on = true) {
  const ref = useRef({ fn })
  ref.current.fn = fn
  useEffect(() => {
    if (!on) return
    const me = ref.current
    backs.push(me)
    return () => { backs.splice(backs.indexOf(me), 1) }
  }, [on])
}

const read = <T,>(k: string): T | null => { try { return JSON.parse(localStorage.getItem(k) ?? 'null') } catch { return null } }
const write = (k: string, v: unknown) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)) } catch { /* lleno o bloqueado */ } }

export function myId(): string {
  let id = read<string>('todi.id')
  if (!id) write('todi.id', (id = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('')))
  return id
}
export const myName = () => read<string>('todi.name') ?? ''
export const saveName = (n: string) => write('todi.name', n)

export interface SavedRoom { code: string; state: State; at: number }
export const savedRoom = () => { const r = read<SavedRoom>('todi.room'); return r && Date.now() - r.at < 6 * 3600_000 ? r : null }
export const saveRoom = (r: SavedRoom | null) => write('todi.room', r)
