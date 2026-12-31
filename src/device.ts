// Lo que depende del celular: vibrar, compartir, botón Atrás y lo guardado.
import { useEffect, useRef } from 'react'
import type { State } from './game'

declare global {
  interface Window { TodiNative?: { share(text: string): void }; todiBack?: () => boolean }
}

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
export const buzz = (p: number | number[]) => { try { navigator.vibrate?.(p) } catch { /* sin vibración */ } }

/** Devuelve true si se abrió el menú de compartir, false si solo se copió. */
export async function share(text: string): Promise<boolean> {
  if (window.TodiNative) { window.TodiNative.share(text); return true }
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
