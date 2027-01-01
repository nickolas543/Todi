import { useCallback, useEffect, useReducer, useRef, useState, type FormEvent } from 'react'
import { AnimatePresence, LayoutGroup, motion } from 'motion/react'
import * as g from './game'
import type { JoinError, Member, Room } from './net'
import { Bar, BoardRow, COLOR, Icon, Screen, Sheet, Title, useDemoBoard } from './ui'
import { Numbers, Table, type Shown } from './play'
import { APK_URL, buzz, embedded, invitedTo, myId, myName, place, saveName, savedRoom, saveRoom, share, useBack, WEB_URL } from './device'

// La parte de red es la más pesada: se baja aparte para que el inicio abra rápido.
const newRoom = async (code: string, me: g.Player) => new (await import('./net')).Room(code, me)

type View = 'home' | 'solo' | 'multi' | 'room'

const ERRORS: Record<JoinError, string> = {
  'no-room': 'No encontramos esa sala. Revisa el código o pide que abran la sala otra vez.',
  offline: 'No hay conexión. Revisa tu internet y prueba otra vez.',
  'name-taken': 'Ya hay alguien con ese nombre en la sala. Usa otro.',
  full: `La sala está llena (máximo ${g.MAX_PLAYERS}).`,
}

export function App() {
  const [invited, setInvited] = useState(() => invitedTo(g.CODE_LENGTH))
  const [view, setView] = useState<View>(invited ? 'multi' : 'home')
  useEffect(() => { const t = setTimeout(() => void import('./net').catch(() => {}), 1500); return () => clearTimeout(t) }, [])
  const [room, setRoom] = useState<Room | null>(null)
  const enter = (r: Room) => { setRoom(r); setView('room') }
  const exit = () => { setRoom(null); setInvited(''); setView('home') }
  return (
    <AnimatePresence mode="wait">
      {view === 'home' && <Home key="home" go={setView} enter={enter} />}
      {view === 'solo' && <Solo key="solo" exit={exit} />}
      {view === 'multi' && <Multi key="multi" invited={invited} exit={exit} enter={enter} />}
      {view === 'room' && room && <RoomView key="room" room={room} exit={exit} />}
    </AnimatePresence>
  )
}

const demo = (): g.Board => { const [T, O, D, I] = g.shuffle(g.FACES); return { T, O, D, I } }

function Home({ go, enter }: { go: (v: View) => void; enter: (r: Room) => void }) {
  const [help, setHelp] = useState(false)
  const [install, setInstall] = useState(false)
  const [saved, setSaved] = useState(savedRoom)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const board = useDemoBoard(demo)

  const resume = async () => {
    if (!saved) return
    setBusy(true); setError('')
    const id = myId()
    const r = await newRoom(saved.code, { id, name: myName() }).catch(() => null)
    const e = !r ? 'offline' : saved.state.host === id ? await r.create(saved.state) : await r.join()
    setBusy(false)
    if (r && !e) return enter(r)
    if (!e) return
    setError(ERRORS[e])
    if (e === 'no-room') { saveRoom(null); setSaved(null) }
  }
  // Android cerró la app por falta de memoria: vuelve sola a la sala.
  useEffect(() => {
    if (location.hash !== '#volver') return
    history.replaceState(null, '', location.pathname)
    void resume()
  }, [])
  return (
    <Screen className="home">
      <div className="hero" aria-label="Todi">
        {place === 'ios' && <button className="pill get" onClick={() => setInstall(true)}><Icon name="get" size={18} />Instalar en el iPhone</button>}
        {place === 'android' && <a className="pill get" href={APK_URL}><Icon name="get" size={18} />Descargar la app</a>}
        <BoardRow board={board} />
        <p className="turn">Gira el celular para jugar en grande.</p>
      </div>
      <div className="stack">
        {saved && <button className="btn" onClick={resume} disabled={busy}>{busy ? 'Entrando…' : `Volver a la sala ${saved.code}`}</button>}
        <button className="choice solo" onClick={() => go('solo')}><b>Solo</b><span>Un celular para todos</span></button>
        <button className="choice multi" onClick={() => go('multi')}><b>Multijugador</b><span>Cada quien en su celular</span></button>
        {error && <p className="error" role="alert">{error}</p>}
        <p className="foot"><button onClick={() => setHelp(true)}>Cómo se juega</button><span>+18. Tomen con calma.</span></p>
      </div>
      <Sheet open={help} onClose={() => setHelp(false)} title="Cómo se juega">
        <p>Pon un número del dado debajo de cada letra, sin repetir. Después tiren por turnos: la letra de tu número dice quién toma.</p>
        <ul className="rules">
          {([['T', 'Tomas tú.'], ['O', 'Ordenas quién toma.'], ['D', 'Toma quien está a tu derecha.'], ['I', 'Toma quien está a tu izquierda.']] as const).map(([l, t]) => (
            <li key={l}><b style={{ color: COLOR[l] }}>{l}</b>{t}</li>
          ))}
        </ul>
        <p>Dos números quedan sin letra. Si sale uno de esos, nadie toma.</p>
        <button className="btn" onClick={() => setHelp(false)}>Entendido</button>
      </Sheet>
      <Install open={install} onClose={() => setInstall(false)} />
    </Screen>
  )
}

/** iPhone no deja instalar con un botón: hay que hacerlo desde el menú Compartir. */
function Install({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => { try { await navigator.clipboard.writeText(WEB_URL); setCopied(true) } catch { /* sin permiso: el enlace está escrito en el paso 1 */ } }
  return (
    <Sheet open={open} onClose={onClose} title="Instalar en el iPhone">
      <ol className="steps">
        {embedded && <li><span>Abre Safari y entra a <b className="link">{WEB_URL.replace('https://', '')}</b></span></li>}
        <li><span>Toca <b>Compartir</b> <Icon name="share" size={20} />. Si no lo ves, está dentro del botón <b>•••</b></span></li>
        <li><span>Baja y elige <b>Agregar a inicio</b>.</span></li>
        <li><span>Toca <b>Agregar</b>. Todi queda con su icono, como una app.</span></li>
      </ol>
      <div className="stack">
        {embedded && <button className="btn" onClick={copy}>{copied ? 'Enlace copiado' : 'Copiar enlace'}</button>}
        <button className={`btn ${embedded ? 'ghost' : ''}`} onClick={onClose}>Entendido</button>
      </div>
    </Sheet>
  )
}

/* ---------- Un solo celular ---------- */
const SOLO: Record<g.Letter, string> = { T: 'Tomas tú', O: 'Ordena quién toma', D: 'Toma el de tu derecha', I: 'Toma el de tu izquierda' }

function Solo({ exit }: { exit: () => void }) {
  const [board, setBoard] = useState(g.emptyBoard)
  const [playing, setPlaying] = useState(false)
  const [roll, setRoll] = useState<Shown | null>(null)
  const back = () => (playing ? setPlaying(false) : exit())
  useBack(back)
  const throwDie = () => {
    const face = g.rollDie()
    setRoll((r) => ({ n: (r?.n ?? 0) + 1, face, letter: g.letterFor(board, face) }))
  }
  return (
    <Screen>
      <Bar onBack={back}>{playing && <button className="pill" onClick={() => setPlaying(false)}>Cambiar números</button>}</Bar>
      <LayoutGroup>
        {playing ? (
          <Table
            board={board} roll={roll} canRoll onRoll={throwDie} title="Tira el dado" hint={roll ? `Salió ${roll.face}. Pasa el celular.` : 'Toca el dado'} dieLabel="Tirar el dado"
            headline={roll?.letter ? SOLO[roll.letter] : 'Te salvaste'}
            detail={roll?.letter ? `Salió ${roll.face}, la ${roll.letter}.` : `El ${roll?.face} no tiene letra. Nadie toma.`}
            drinks={!!roll?.letter} mine
          />
        ) : (
          <Numbers board={board} onChange={setBoard} onDone={() => { setRoll(null); setPlaying(true) }} />
        )}
      </LayoutGroup>
    </Screen>
  )
}

/* ---------- Crear sala o unirse ---------- */
function Multi({ invited, exit, enter }: { invited: string; exit: () => void; enter: (r: Room) => void }) {
  const [name, setName] = useState(myName)
  const [joining, setJoining] = useState(false)
  const [code, setCode] = useState(invited)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const back = () => { if (busy) return; if (joining) { setJoining(false); setError('') } else exit() }
  useBack(back)
  const clean = name.trim().replace(/\s+/g, ' ')

  const start = async (join: boolean) => {
    saveName(clean); setBusy(true); setError('')
    const r = await newRoom(join ? code : g.newCode(), { id: myId(), name: clean }).catch(() => null)
    const e = !r ? 'offline' : join ? await r.join() : await r.create()
    setBusy(false)
    if (e) { setError(ERRORS[e]); buzz([30, 40, 30]) } else if (r) enter(r)
  }
  const submit = (e: FormEvent) => { e.preventDefault(); if (!joining) (document.activeElement as HTMLElement | null)?.blur()
    if (joining && clean && code.length === g.CODE_LENGTH && !busy) void start(true) }
  return (
    <Screen>
      <Bar onBack={back} />
      <form className="form" onSubmit={submit}>
        <Title sub={joining ? 'Pídele el código a quien creó la sala.' : invited ? `Te invitaron a la sala ${invited}.` : 'Con esto te reconocen los demás. No hay que registrarse.'}>{joining ? 'Escribe el código' : '¿Cómo te llamas?'}</Title>
        {joining ? (
          <input key="c" className="field code" value={code} onChange={(e) => setCode(g.cleanCode(e.target.value))} placeholder="ABC23" aria-label="Código de la sala" autoFocus enterKeyHint="go" autoCapitalize="characters" autoComplete="off" spellCheck={false} />
        ) : (
          <input key="n" className="field" value={name} onChange={(e) => setName(e.target.value.slice(0, 14))} placeholder="Tu nombre" aria-label="Tu nombre" enterKeyHint="done" autoComplete="off" spellCheck={false} />
        )}
        <AnimatePresence>
          {error && <motion.p className="error" role="alert" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>{error}</motion.p>}
        </AnimatePresence>
        <div className="stack end">
          {joining ? (
            <button className="btn" type="submit" disabled={busy || code.length < g.CODE_LENGTH}>{busy ? 'Buscando la sala…' : 'Entrar'}</button>
          ) : invited ? (
            <>
              <button className="btn" type="button" disabled={busy || !clean} onClick={() => start(true)}>{busy ? 'Entrando…' : `Entrar a la sala ${invited}`}</button>
              <button className="btn ghost" type="button" disabled={busy} onClick={exit}>Ir al inicio</button>
            </>
          ) : (
            <>
              <button className="btn" type="button" disabled={busy || !clean} onClick={() => start(false)}>{busy ? 'Creando la sala…' : 'Crear sala'}</button>
              <button className="btn ghost" type="button" disabled={busy || !clean} onClick={() => { saveName(clean); setError(''); setJoining(true) }}>Unirme con código</button>
            </>
          )}
        </div>
      </form>
    </Screen>
  )
}

/* ---------- Sala ---------- */
function RoomView({ room, exit }: { room: Room; exit: () => void }) {
  const [, redraw] = useReducer((x: number) => x + 1, 0)
  const [menu, setMenu] = useState(false)
  const [note, setNote] = useState('')
  const [leaving, setLeaving] = useState(false)
  useEffect(() => room.subscribe(redraw), [room])
  const s = room.state!
  const me = room.me.id
  useEffect(() => { if (!leaving) saveRoom({ code: room.code, state: s, at: Date.now() }) }, [room, s, leaving])
  useBack(() => setMenu(true))

  const members = room.list
  const online = members.filter((m) => m.online)
  const isHost = s.host === me
  const nameOf = (id: string) => members.find((m) => m.id === id)?.name ?? s.players.find((p) => p.id === id)?.name ?? 'El anfitrión'
  const hostGone = !isHost && !members.find((m) => m.id === s.host)?.online
  const set = useCallback((c: Partial<g.State>) => room.commit(g.patch(room.state!, me, c)), [room, me])

  const leave = async () => {
    setLeaving(true); saveRoom(null)
    await room.leave(online.length > 1 ? g.leave(s, me, online.map((m) => m.id)) : undefined)
    exit()
  }
  const invite = async () => {
    const opened = await share(`Juega Todi conmigo. Código de la sala: ${room.code}\n${WEB_URL}#${room.code}`)
    if (!opened) { setNote('Invitación copiada'); setTimeout(() => setNote(''), 1800) }
  }
  return (
    <Screen>
      <Bar onBack={() => setMenu(true)}>
        <span className="status" role="status">
          <AnimatePresence>
            {(!room.connected || note) && (
              <motion.span className="chip" initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}>{room.connected ? note : 'Reconectando…'}</motion.span>
            )}
          </AnimatePresence>
        </span>
        <button className="round" onClick={() => setMenu(true)} aria-label="Opciones de la sala"><Icon name="menu" /></button>
      </Bar>

      <LayoutGroup>
        {s.phase === 'lobby' && <Lobby saved={room.saved} code={room.code} members={members} host={s.host} me={me} isHost={isHost} hostName={nameOf(s.host)} invite={invite} start={() => set({ phase: 'numbers', board: g.emptyBoard(), mode: null, players: [], turn: 0, roll: null })} />}
        {s.phase === 'numbers' && <Numbers board={s.board} who={isHost ? undefined : nameOf(s.host)} onChange={(board) => set({ board })} onDone={() => set({ phase: 'order', mode: null, players: [] })} />}
        {s.phase === 'order' && <Order s={s} online={online} isHost={isHost} hostName={nameOf(s.host)} set={set} />}
        {s.phase === 'play' && <Game room={room} s={s} me={me} members={members} />}
      </LayoutGroup>

      {hostGone && s.phase !== 'play' && (
        <div className="notice"><p>{nameOf(s.host)} se desconectó.</p><button className="pill" onClick={() => set({ host: me })}>Seguir yo</button></div>
      )}

      <Sheet open={menu} onClose={() => setMenu(false)} title={`Sala ${room.code}`}>
        <div className="stack">
          <button className="btn" onClick={() => { setMenu(false); void invite() }}><Icon name="share" size={20} />Compartir código</button>
          {s.phase === 'play' && isHost && <button className="btn ghost" onClick={() => { setMenu(false); room.commit(g.skip(s, me)) }}>Saltar este turno</button>}
          {s.phase !== 'lobby' && (isHost || hostGone) && <button className="btn ghost" onClick={() => { setMenu(false); set({ host: me, phase: 'numbers', board: g.emptyBoard(), mode: null, players: [], turn: 0, roll: null }) }}>Cambiar números y orden</button>}
          <button className="btn danger" onClick={leave} disabled={leaving}>{leaving ? 'Saliendo…' : 'Salir de la sala'}</button>
        </div>
      </Sheet>
    </Screen>
  )
}

function Lobby(p: { saved: boolean; code: string; members: Member[]; host: string; me: string; isHost: boolean; hostName: string; invite: () => void; start: () => void }) {
  const ready = p.members.filter((m) => m.online).length >= 2
  return (
    <div className="lobby">
      <Title sub={p.isHost ? (p.saved ? 'Que los demás entren con este código.' : 'No salgas de la app hasta que todos entren.') : `Esperando a que ${p.hostName} empiece.`}>{p.isHost ? 'Tu sala está lista' : 'Ya estás dentro'}</Title>
      <button className="bigcode" onClick={p.invite} aria-label={`Código ${[...p.code].join(' ')}. Compartir`}>
        <span className="chars">
          {[...p.code].map((c, i) => <motion.span key={i} initial={{ opacity: 0, rotateX: -80, y: 12 }} animate={{ opacity: 1, rotateX: 0, y: 0 }} transition={{ type: 'spring', duration: 0.5, bounce: 0.25, delay: 0.12 + i * 0.05 }}>{c}</motion.span>)}
        </span>
        <span className="cta"><Icon name="share" size={18} />Compartir</span>
      </button>
      <ul className="people" aria-label="Jugadores">
        <AnimatePresence initial={false}>
          {p.members.map((m) => (
            <motion.li key={m.id} layout className={m.online ? '' : 'off'} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }}>
              {m.name}{m.id === p.me ? ' (tú)' : ''}{!m.online && <Icon name="off" size={16} />}
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
      {p.isHost && <div className="stack end"><button className="btn" disabled={!ready} onClick={p.start}>{ready ? 'Empezar' : 'Falta al menos una persona'}</button></div>}
    </div>
  )
}

function Order({ s, online, isHost, hostName, set }: { s: g.State; online: Member[]; isHost: boolean; hostName: string; set: (c: Partial<g.State>) => void }) {
  // Quien se va sale de la lista; quien llega tarde entra al final si el orden es al azar.
  const here = s.players.filter((p) => online.some((m) => m.id === p.id))
  const rest = online.filter((m) => !s.players.some((p) => p.id === m.id)).map(({ id, name }) => ({ id, name }))
  const full = s.mode === 'random' ? [...here, ...rest] : here
  const missing = s.mode === 'manual' ? rest : []
  const random = () => { buzz(20); set({ mode: 'random', players: g.shuffle(online).map(({ id, name }) => ({ id, name })) }) }

  if (!isHost) return (
    <div className="order">
      <Title sub="El siguiente de la lista está a tu derecha.">{`${hostName} arma el orden`}</Title>
      <OrderList players={full} />
    </div>
  )
  return (
    <div className="order">
      <Title sub={s.mode === 'manual' ? 'Toca los nombres en el orden en que van a tirar.' : s.mode === 'random' ? 'El siguiente de la lista está a tu derecha.' : 'Elige cómo se arma el orden de los turnos.'}>¿Quién va primero?</Title>
      {s.mode === null ? (
        <div className="stack">
          <button className="choice solo" onClick={random}><b>Al azar</b><span>La app mezcla los nombres</span></button>
          <button className="choice multi" onClick={() => set({ mode: 'manual', players: [] })}><b>Yo lo armo</b><span>Tú pones los nombres en orden</span></button>
        </div>
      ) : (
        <>
          <OrderList players={full} onTap={s.mode === 'manual' ? (id) => set({ players: here.filter((p) => p.id !== id) }) : undefined} />
          {missing.length > 0 && (
            <ul className="people pickable" aria-label="Faltan por ordenar">
              {missing.map((p) => <motion.li key={p.id} layoutId={`p${p.id}`}><button onClick={() => { buzz(12); set({ players: [...here, p] }) }}>{p.name}</button></motion.li>)}
            </ul>
          )}
          <div className="stack end">
            <button className="btn" disabled={missing.length > 0 || full.length < 2} onClick={() => set({ phase: 'play', players: full, turn: 0, roll: null })}>Jugar</button>
            <button className="btn ghost" onClick={s.mode === 'random' ? random : () => set({ mode: null, players: [] })}>{s.mode === 'random' ? 'Mezclar otra vez' : 'Elegir otra forma'}</button>
          </div>
        </>
      )}
    </div>
  )
}

function OrderList({ players, onTap }: { players: g.Player[]; onTap?: (id: string) => void }) {
  return (
    <ol className="turns">
      <AnimatePresence initial={false}>
        {players.map((p, i) => (
          <motion.li key={p.id} layoutId={`p${p.id}`} layout initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ type: 'spring', duration: 0.55, bounce: 0.2 }}>
            <button disabled={!onTap} onClick={() => onTap?.(p.id)}><span>{i + 1}</span>{p.name}</button>
          </motion.li>
        ))}
      </AnimatePresence>
    </ol>
  )
}

function Game({ room, s, me, members }: { room: Room; s: g.State; me: string; members: Member[] }) {
  const turn = g.current(s)
  const mine = turn?.id === me
  const playing = s.players.some((p) => p.id === me)
  const on = (id: string) => members.some((m) => m.id === id && m.online)
  const r = s.roll
  const byMe = r?.by.id === me
  const toMe = r?.drinker?.id === me
  const by = r?.by.name ?? ''

  let headline = '', detail = ''
  if (r) {
    const got = `${byMe ? 'Sacaste' : `${by} sacó`} ${r.face}`
    if (r.pending) {
      headline = byMe ? 'Ordena quién toma' : `${by} ordena`
      detail = byMe ? `${got}, la O. Elige a alguien.` : `${got}, la O. Está eligiendo quién toma.`
    } else if (!r.letter) {
      headline = byMe ? 'Te salvaste' : 'Nadie toma'
      detail = `${got}, que no tiene letra.`
    } else {
      headline = toMe ? 'Tomas tú' : `Toma ${r.drinker?.name ?? ''}`
      const side = r.letter === 'D' ? 'derecha' : 'izquierda'
      detail = r.letter === 'T' ? `${got}, la T.`
        : r.letter === 'O' ? `${got}, la O, y ${byMe ? 'elegiste' : 'eligió'} ${toMe ? 'que tomes tú' : `a ${r.drinker?.name}`}.`
        : `${got}, la ${r.letter}. ${toMe ? 'Estás' : `${r.drinker?.name} está`} a ${byMe ? 'tu' : 'su'} ${side}.`
    }
  }
  const away = turn && !mine && !on(turn.id)
  const nowRef = useRef<HTMLLIElement>(null)
  useEffect(() => { void nowRef.current?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' }) }, [s.turn])
  return (
    <Table
      board={s.board} roll={r && { n: r.n, face: r.face, letter: r.letter, pending: r.pending, done: r.letter !== null && !r.pending && !r.drinker }}
      canRoll={g.canRoll(s, me) && room.connected} onRoll={() => room.commit(g.roll(s, me, g.rollDie()))}
      title={mine ? 'Te toca tirar' : `Turno de ${turn?.name ?? ''}`}
      hint={mine ? 'Toca el dado' : away ? (
        <>{turn.name} no tiene conexión. <button className="pill" onClick={() => room.commit(g.skip(s, me))}>Saltar turno</button></>
      ) : !playing ? 'Entras cuando empiece otra ronda.' : `Solo ${turn?.name} puede tirar`}
      dieLabel={mine ? 'Tirar el dado' : `Dado de ${turn?.name}`} headline={headline} detail={detail} drinks={!!r?.drinker} mine={toMe}
      choices={r?.pending && byMe ? (
        <div className="pickers">{s.players.filter((p) => p.id !== me).map((p) => <button key={p.id} className="btn light" onClick={() => { buzz(15); room.commit(g.choose(s, me, p.id)) }}>{p.name}</button>)}</div>
      ) : r?.pending && !on(r.by.id) ? <button className="btn light" onClick={() => room.commit(g.skip(s, me))}>Saltar turno</button> : undefined}
    >
      <ol className="round-list" aria-label="Orden de los turnos">
        {s.players.map((p, i) => (
          <li key={p.id} ref={i === s.turn ? nowRef : undefined} className={`${i === s.turn ? 'now' : ''} ${on(p.id) ? '' : 'off'}`} aria-current={i === s.turn || undefined}>
            {i === s.turn && <motion.span layoutId="now" className="now-bg" />}
            <span>{p.name}</span>{!on(p.id) && <Icon name="off" size={14} />}
          </li>
        ))}
      </ol>
    </Table>
  )
}
