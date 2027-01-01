import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { AnimatePresence, motion, useIsPresent } from 'motion/react'
import { LETTERS, type Board, type Letter } from './game'
import { calm, useBack } from './device'

export const COLOR: Record<Letter, string> = { T: 'var(--t)', O: 'var(--o)', D: 'var(--d)', I: 'var(--i)' }
export const MEANING: Record<Letter, string> = { T: 'Tú', O: 'Ordena', D: 'Derecha', I: 'Izquierda' }
export const EASE = [0.23, 1, 0.32, 1] as const

const PATHS = {
  back: 'M15 5l-7 7 7 7',
  menu: 'M5 7h14M5 12h14M5 17h14',
  share: 'M12 15V4m0 0L8 8m4-4l4 4M5 13v5a2 2 0 002 2h10a2 2 0 002-2v-5',
  get: 'M12 4v11m0 0l-4-4m4 4l4-4M5 19h14',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  off: 'M4 4l16 16M8.5 15.5a5 5 0 017 0M5 12a10 10 0 014-2.4M19 12a10 10 0 00-6-2.9M12 19h.01',
}
export const Icon = ({ name, size = 24 }: { name: keyof typeof PATHS; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={PATHS[name]} />
  </svg>
)

/** Congela lo que se está yendo. Si algo animado aparece adentro durante la salida, AnimatePresence lo espera para siempre y la pantalla queda en blanco. */
export function Hold({ children }: { children: ReactNode }) {
  const here = useIsPresent()
  const last = useRef(children)
  if (here) last.current = children
  return last.current
}

export function Screen({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <motion.main
      className={`screen ${className}`}
      initial={{ opacity: 0, x: 36 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -36, transition: { duration: 0.16, ease: EASE } }}
      transition={{ duration: 0.32, ease: EASE }}
    >
      <Hold>{children}</Hold>
    </motion.main>
  )
}

export function Bar({ onBack, children }: { onBack?: () => void; children?: ReactNode }) {
  return (
    <header className="bar">
      {onBack ? <button className="round" onClick={onBack} aria-label="Atrás"><Icon name="back" /></button> : <span />}
      {children}
    </header>
  )
}

/** Título que cambia con una transición cuando cambia el texto. */
export function Title({ children, sub }: { children: string; sub?: ReactNode }) {
  return (
    <div className="title" aria-live="polite">
      <AnimatePresence mode="wait" initial={false}>
        <motion.h1 key={children} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.2, ease: EASE }}>
          {children}
        </motion.h1>
      </AnimatePresence>
      {sub && <p>{sub}</p>}
    </div>
  )
}

interface BoardProps {
  board: Board
  active?: Letter | null
  hit?: Letter | null
  meaning?: boolean
  onSlot?: (l: Letter) => void
}
/** TODI con su número debajo de cada letra. */
export function BoardRow({ board, active, hit, meaning, onSlot }: BoardProps) {
  return (
    <div className="board">
      {LETTERS.map((l, i) => {
        const n = board[l]
        return (
          <motion.div
            key={l} className="col" data-letter={l} style={{ '--c': COLOR[l] } as CSSProperties}
            initial={{ opacity: 0, y: -40, rotate: i % 2 ? 8 : -8 }}
            animate={{ opacity: hit && hit !== l ? 0.28 : 1, y: hit === l ? -14 : 0, rotate: 0, scale: hit === l ? 1.14 : 1 }}
            transition={{ type: 'spring', duration: 0.55, bounce: 0.3, delay: hit === undefined || hit === null ? i * 0.05 : 0 }}
          >
            <span className="letter">{l}</span>
            <button
              className={`slot ${active === l ? 'active' : ''} ${n === null ? 'empty' : ''}`} disabled={!onSlot} onClick={() => onSlot?.(l)}
              aria-label={n === null ? `Letra ${l}, sin número` : `Letra ${l}, número ${n}`}
            >
              {n !== null && <motion.span key={n} layoutId={`n${n}`} className="num filled">{n}</motion.span>}
            </button>
            {meaning && <span className="meaning">{MEANING[l]}</span>}
          </motion.div>
        )
      })}
    </div>
  )
}

/* ---------- Dado ---------- */
const PIPS: Record<number, number[]> = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] }
const TURN: Record<number, [number, number]> = { 1: [0, 0], 2: [-90, 0], 3: [0, -90], 4: [0, 90], 5: [90, 0], 6: [0, 180] }
export const ROLL_MS = 1350

export function Die({ face, n, ready, onRoll, label }: { face: number; n: number; ready: boolean; onRoll: () => void; label: string }) {
  const hop = useRef<HTMLSpanElement>(null)
  const shade = useRef<HTMLSpanElement>(null)
  const first = useRef(n)
  useEffect(() => {
    if (n === first.current || calm()) return
    first.current = -1
    const o = { duration: ROLL_MS, easing: 'linear' }
    const up = 'cubic-bezier(0.23, 1, 0.32, 1)', down = 'cubic-bezier(0.55, 0, 0.8, 0.4)'
    hop.current?.animate([
      { transform: 'translateY(0) scale(1)', easing: up }, { transform: 'translateY(-46%) scale(1.06)', offset: 0.32, easing: down },
      { transform: 'translateY(0) scale(1)', offset: 0.58, easing: up }, { transform: 'translateY(-13%) scale(1.01)', offset: 0.74, easing: down },
      { transform: 'translateY(0) scale(1)', offset: 0.9 }, { transform: 'translateY(0) scale(1)' },
    ], o)
    shade.current?.animate([
      { transform: 'scale(1)', opacity: 1 }, { transform: 'scale(.6)', opacity: 0.35, offset: 0.32 }, { transform: 'scale(1)', opacity: 1, offset: 0.58 },
      { transform: 'scale(.86)', opacity: 0.7, offset: 0.74 }, { transform: 'scale(1)', opacity: 1, offset: 0.9 }, { transform: 'scale(1)', opacity: 1 },
    ], o)
  }, [n])
  const [x, y] = TURN[face]
  const turn = `rotateX(${x + n * 720}deg) rotateY(${y + n * 1080}deg)`
  return (
    <button className={`die ${ready ? 'ready' : ''}`} disabled={!ready} onClick={onRoll} aria-label={label}>
      <span className="shade" ref={shade} />
      <span className="hop" ref={hop}>
        <span className="tilt">
          <span className="cube" style={{ transform: turn }}>
            {[1, 2, 3, 4, 5, 6].map((f) => <span key={'c' + f} className={`core f${f}`} />)}
            {[1, 2, 3, 4, 5, 6].map((f) => (
              <span key={f} className={`face f${f}`}>{PIPS[f].map((p) => <i key={p} style={{ gridArea: `${Math.ceil(p / 3)} / ${((p - 1) % 3) + 1}` }} />)}</span>
            ))}
          </span>
        </span>
      </span>
    </button>
  )
}

/** Vaso que se vacía cuando alguien toma. */
export function Glass({ drink }: { drink: boolean }) {
  return (
    <svg className={`glass ${drink ? 'drink' : ''}`} viewBox="0 0 120 140" aria-hidden="true">
      <defs><clipPath id="vaso"><path d="M22 16h76l-9 106a8 8 0 01-8 7H39a8 8 0 01-8-7z" /></clipPath></defs>
      <g clipPath="url(#vaso)"><g className="liquid"><path d="M-60 34q15-9 30 0t30 0 30 0 30 0 30 0 30 0 30 0 30 0V150H-60z" /></g></g>
      <path className="rim" d="M18 12h84l-10 111a11 11 0 01-11 10H39a11 11 0 01-11-10z" />
    </svg>
  )
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  useBack(onClose, open)
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="scrim" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
          <motion.section
            className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}
            initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ duration: 0.36, ease: [0.32, 0.72, 0, 1] }}
          >
            <h2>{title}</h2>
            {children}
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/** Números de ejemplo que van cambiando en el inicio. */
export function useDemoBoard(make: () => Board) {
  const [b, set] = useState(make)
  useEffect(() => {
    if (calm()) return
    const t = setInterval(() => set(make()), 2600)
    return () => clearInterval(t)
  }, [make])
  return b
}
