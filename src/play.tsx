import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { boardReady, FACES, nextEmpty, place, type Board, type Letter } from './game'
import { BoardRow, COLOR, Die, EASE, Glass, Hold, ROLL_MS, Title } from './ui'
import { buzz, calm } from './device'

/** Paso 1: poner los números. Con `who`, solo se mira lo que hace otra persona. */
export function Numbers({ board, onChange, onDone, who }: { board: Board; onChange: (b: Board) => void; onDone: () => void; who?: string }) {
  const [picked, pick] = useState<Letter | null>(null)
  const active = who ? null : (picked ?? nextEmpty(board))
  const used = Object.values(board)
  const put = (f: number) => {
    if (!active) return
    buzz(12)
    onChange(place(board, active, f))
    pick(null)
  }
  const slot = (l: Letter) => {
    if (board[l] !== null) onChange(place(board, l, null))
    pick(l)
  }
  return (
    <div className="numbers">
      <Title sub={who ? 'Cuando termine, empieza el juego.' : active ? `Elige el número de la ${active}.` : 'Toca un número para cambiarlo.'}>
        {who ? `${who} pone los números` : 'Pon los números'}
      </Title>
      <BoardRow board={board} active={active} onSlot={who ? undefined : slot} meaning />
      <div className="tray" aria-label="Números del dado">
        {FACES.map((f) => (
          <div key={f} className="well">
            {!used.includes(f) && (
              <motion.button layoutId={`n${f}`} className="num" disabled={!active} onClick={() => put(f)} whileTap={{ scale: 0.92 }}>{f}</motion.button>
            )}
          </div>
        ))}
      </div>
      {!who && <button className="btn" disabled={!boardReady(board)} onClick={onDone}>Listo</button>}
    </div>
  )
}

export interface Shown { n: number; face: number; letter: Letter | null; pending?: boolean; done?: boolean }
type Stage = 'idle' | 'rolling' | 'landed' | 'reveal'

interface TableProps {
  board: Board
  roll: Shown | null
  canRoll: boolean
  onRoll: () => void
  title: string
  hint: ReactNode
  dieLabel: string
  headline: string
  detail: string
  drinks: boolean
  mine: boolean
  choices?: ReactNode
  children?: ReactNode
}
/** Paso 2: el tablero con el dado y el resultado a pantalla completa. */
export function Table(p: TableProps) {
  const { roll } = p
  const n = roll?.n ?? 0
  const [stage, setStage] = useState<Stage>(roll?.pending ? 'reveal' : 'idle')
  const [origin, setOrigin] = useState('50% 60%')
  const seen = useRef(n)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (n === seen.current) return
    seen.current = n
    if (!n) { setStage('idle'); return }
    const spin = calm() ? 200 : ROLL_MS
    setStage('rolling')
    buzz([15, 60, 15, 60, 15])
    const a = setTimeout(() => { setStage('landed'); buzz(35) }, spin)
    const b = setTimeout(() => {
      const el = root.current?.querySelector(roll?.letter ? `[data-letter="${roll.letter}"]` : '.die')
      const r = el?.getBoundingClientRect()
      if (r) setOrigin(`${r.left + r.width / 2}px ${r.top + r.height / 2}px`)
      setStage('reveal')
    }, spin + (calm() ? 200 : 620))
    return () => { clearTimeout(a); clearTimeout(b) }
  }, [n])

  const open = stage === 'reveal' && !!roll && !roll.done
  useEffect(() => { if (open && p.drinks && p.mine) buzz([80, 60, 160]) }, [open, p.drinks, p.mine])
  const ready = p.canRoll && (stage === 'idle' || (stage === 'reveal' && !open))
  const tone = roll?.letter ? COLOR[roll.letter] : 'var(--calm)'
  const busy = stage === 'rolling' || stage === 'landed'

  return (
    <div className="table" ref={root}>
      <Title>{p.title}</Title>
      <BoardRow board={p.board} hit={stage === 'landed' ? roll?.letter : null} meaning />
      <div className="dice">
        <Die face={roll?.face ?? 1} n={n} ready={ready} onRoll={p.onRoll} label={p.dieLabel} />
        <p className="hint" data-face={busy ? undefined : roll?.face}>{busy ? ' ' : p.hint}</p>
      </div>
      {p.children}
      <AnimatePresence>
        {open && (
          <motion.section
            key={n} className="reveal" role="dialog" aria-modal="true" aria-label={p.headline}
            data-tone={roll!.letter ?? 'none'} style={{ background: tone } as CSSProperties}
            initial={{ clipPath: `circle(0% at ${origin})` }} animate={{ clipPath: `circle(150% at ${origin})` }}
            exit={{ opacity: 0, transition: { duration: 0.22, ease: EASE } }} transition={{ duration: 0.6, ease: [0.77, 0, 0.175, 1] }}
          >
            <Hold>
              <motion.div className="reveal-in" initial={{ opacity: 0, y: 40, scale: 0.94 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: 'spring', duration: 0.6, bounce: 0.3, delay: 0.28 }}>
                <Glass drink={p.drinks} key={String(p.drinks)} />
                <AnimatePresence mode="wait" initial={false}>
                  <motion.h1 key={p.headline} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.22, ease: EASE }}>{p.headline}</motion.h1>
                </AnimatePresence>
                <p>{p.detail}</p>
              </motion.div>
              <motion.div className="reveal-end" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, ease: EASE, delay: 0.55 }}>
                {p.choices ?? (roll!.pending ? null : <button className="btn light" onClick={() => setStage('idle')}>Seguir</button>)}
              </motion.div>
            </Hold>
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  )
}
