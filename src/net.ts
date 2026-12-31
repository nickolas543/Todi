// Sala compartida sin servidor propio.
// Cada mensaje se manda cifrado por varios servidores MQTT públicos a la vez: si uno falla, siguen los otros.
// La clave y el nombre del canal salen del código de la sala, que nunca viaja por la red.
import mqtt, { type IClientOptions, type MqttClient } from 'mqtt'
import { isNewer, newRoom, MAX_PLAYERS, type State, type Player } from './game'

// `keeps`: guarda la sala aunque quien la creó salga de la app.
// El puerto 443 es el de las páginas web, y pasa por redes móviles que bloquean los demás.
const BROKERS: { url: string; keeps: boolean; options: IClientOptions }[] = [
  { url: 'wss://public.cloud.shiftr.io:443/mqtt', keeps: true, options: { protocolVersion: 4, username: 'public', password: 'public' } },
  { url: 'wss://broker.hivemq.com:8884/mqtt', keeps: true, options: { protocolVersion: 5 } },
  { url: 'wss://broker.emqx.io:8084/mqtt', keeps: false, options: { protocolVersion: 5 } },
]
const EXPIRY = 12 * 3600 // los servidores olvidan la sala a las 12 h
const enc = new TextEncoder()
const dec = new TextDecoder()

export type JoinError = 'no-room' | 'offline' | 'name-taken' | 'full'
export interface Member extends Player { online: boolean }
/** Una conexión con un servidor. Se rehace entera cada vez, nunca hay dos a la vez. */
interface Link { i: number; client: MqttClient | null; up: boolean; since: number; tries: number; heard: number; saved: boolean; timer: number; echo: number }
interface Beat { id: string; name: string; on: boolean }

async function derive(code: string) {
  const base = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveBits'])
  const bits = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('todi-sala-v1'), iterations: 150_000 }, base, 384),
  )
  const key = await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt'])
  return { key, room: [...bits.slice(32)].map((b) => b.toString(16).padStart(2, '0')).join('') }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

export class Room {
  state: State | null = null
  private members = new Map<string, { name: string; on: boolean[] }>()
  private links: Link[] = BROKERS.map((_, i) => ({ i, client: null, up: false, since: 0, tries: 0, heard: 0, saved: false, timer: 0, echo: 0 }))
  private will: Uint8Array = new Uint8Array()
  private fresh = false
  private key!: CryptoKey
  private base = ''
  private announced = false
  private closed = false
  private listeners = new Set<() => void>()

  constructor(readonly code: string, readonly me: Player) {}

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn) } }
  private emit() { if (!this.closed) this.listeners.forEach((f) => f()) }

  get connected() { return this.links.some((l) => l.up) }
  /** La sala quedó guardada en un servidor: los demás pueden entrar aunque esta app se cierre. */
  get saved() { return this.links.some((l) => l.saved) }
  get list(): Member[] {
    return [...this.members].map(([id, m]) => ({ id, name: m.name, online: id === this.me.id || m.on.some(Boolean) }))
      .sort((a, b) => a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1))
  }

  /** Abre una sala nueva, o la retoma si se pasa el estado guardado. */
  async create(saved?: State): Promise<JoinError | null> {
    this.state = saved ?? newRoom(this.me.id)
    this.fresh = !saved
    this.announced = !saved // sala nueva: se publica apenas conecta, no hay nada que pisar
    await this.open()
    if (!(await this.until(() => this.connected, 20_000))) return this.fail('offline')
    // El código no se muestra hasta que la sala exista de verdad en un servidor que la guarda.
    if (this.fresh) { await this.until(() => this.saved, 10_000); this.fresh = false } else this.announce()
    return null
  }

  async join(): Promise<JoinError | null> {
    await this.open()
    if (!(await this.until(() => this.connected, 20_000))) return this.fail('offline')
    // Unas redes tardan más con un servidor que con otro: se espera a todos antes de rendirse.
    const t0 = Date.now()
    const settled = () => Date.now() - t0 > 6_000 && this.links.every((l) => (l.up ? Date.now() - l.since > 5_000 : l.tries > 1))
    await this.until(() => !!this.state || settled(), 22_000)
    if (!this.state) return this.fail('no-room')
    await wait(500) // deja llegar la lista de jugadores
    const others = this.list.filter((m) => m.id !== this.me.id)
    const mine = this.me.name.toLocaleLowerCase()
    if (others.some((m) => m.online && m.name.toLocaleLowerCase() === mine)) return this.fail('name-taken')
    if (others.length >= MAX_PLAYERS && !this.state!.players.some((p) => p.id === this.me.id)) return this.fail('full')
    this.announce()
    return null
  }

  /** Aplica un cambio aquí y lo manda a los demás. */
  commit(next: State) {
    if (next === this.state || this.closed) return
    this.state = next
    this.emit()
    void this.send('s', next, true)
  }

  async leave(last?: State) {
    if (this.closed) return
    if (last) { this.state = last; await Promise.race([this.send('s', last, true), wait(1500)]) }
    // Vacío = ya no estoy. Si no queda nadie más, se borra también la sala.
    const topics = [`p/${this.me.id}`]
    if (!this.list.some((m) => m.online && m.id !== this.me.id)) topics.push('s')
    this.closed = true
    await Promise.race([
      Promise.all(this.links.filter((l) => l.up).flatMap((l) => topics.map((t) => l.client!.publishAsync(`${this.base}/${t}`, '', { qos: 1, retain: true }).catch(() => {})))),
      wait(1500),
    ])
    this.dispose()
  }

  dispose() {
    this.closed = true
    this.listeners.clear()
    document.removeEventListener('visibilitychange', this.wake)
    window.removeEventListener('online', this.wake)
    this.links.forEach((l) => { clearTimeout(l.timer); l.client?.end(true); l.client = null; l.up = false })
  }

  private fail(e: JoinError) { this.dispose(); return e }

  private async until(ok: () => boolean, ms: number) {
    const end = Date.now() + ms
    while (!ok()) { if (Date.now() > end || this.closed) return false; await wait(80) }
    return true
  }

  // Android corta la conexión cuando la app queda atrás. Al volver se revisa cada una y se rehace la que no sirva.
  private wake = () => {
    if (this.closed || document.visibilityState !== 'visible') return
    for (const l of this.links) {
      if (!l.up) { if (!l.client || Date.now() - l.since > 4_000) { l.tries = 0; this.dial(l) } continue }
      // Puede parecer abierta y estar muerta: el servidor debe devolver nuestro propio saludo.
      const asked = Date.now()
      const c = l.client
      void this.send('h', 1, false, [l])
      setTimeout(() => { if (!this.closed && l.client === c && l.heard < asked) this.dial(l) }, 3_500)
    }
  }

  private async open() {
    const d = await derive(this.code)
    this.key = d.key
    this.base = `todi/1/${d.room}`
    this.members.set(this.me.id, { name: this.me.name, on: [] })
    this.will = await this.seal('p', { id: this.me.id, name: this.me.name, on: false } satisfies Beat)
    if (this.closed) return
    this.links.forEach((l) => this.dial(l))
    document.addEventListener('visibilitychange', this.wake)
    window.addEventListener('online', this.wake)
  }

  /** Conecta desde cero. Cada intento usa una identidad nueva, para que el servidor no lo confunda con el anterior. */
  private dial(l: Link) {
    clearTimeout(l.timer)
    const old = l.client
    l.client = null
    l.up = false
    old?.end(true)
    if (this.closed) return
    const { url, options } = BROKERS[l.i]
    l.since = Date.now()
    const c = mqtt.connect(url, {
      ...options, clean: true, keepalive: 15, connectTimeout: 9000, reconnectPeriod: 0,
      clientId: 'todi' + [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join(''),
      will: { topic: `${this.base}/p/${this.me.id}`, payload: this.will as never, qos: 1, retain: true, ...this.expiry(l) },
    })
    l.client = c
    c.on('error', () => {})
    c.on('connect', () => { if (l.client === c) void this.onConnect(l, c) })
    c.on('message', (topic, payload) => { if (l.client === c) { l.heard = Date.now(); void this.receive(l, topic, payload as Uint8Array) } })
    c.on('close', () => {
      if (l.client !== c || this.closed) return
      l.client = null
      l.up = false
      l.tries++
      if (this.connected) this.members.forEach((m, id) => { if (id !== this.me.id) m.on[l.i] = false })
      l.timer = window.setTimeout(() => this.dial(l), Math.min(1000 * 2 ** (l.tries - 1), 10_000))
      this.emit()
    })
  }

  private expiry = (l: Link) => (BROKERS[l.i].options.protocolVersion === 5 ? { properties: { messageExpiryInterval: EXPIRY } } : {})

  private async onConnect(l: Link, c: MqttClient) {
    try {
      await c.subscribeAsync(`${this.base}/#`, { qos: 1 })
      if (l.client !== c) return
      l.up = true
      l.since = l.heard = Date.now()
      l.tries = 0
      this.emit()
      await this.send('h', 1, false, [l]) // «¿qué me perdí?»: los demás responden con su estado
      if (this.announced) this.beat([l])
      if (!this.fresh) await wait(1200) // primero escuchar, para no pisar algo más nuevo
      if (this.state && this.announced && l.client === c) await this.send('s', this.state, true, [l])
    } catch { if (l.client === c) c.end(true) /* al cerrarse se reintenta */ }
  }

  private announce() {
    this.announced = true
    this.beat()
    void this.send('s', this.state, true)
    this.emit()
  }

  private beat(to?: Link[]) {
    void this.send(`p/${this.me.id}`, { id: this.me.id, name: this.me.name, on: true } satisfies Beat, true, to)
  }

  private async receive(l: Link, topic: string, payload: Uint8Array) {
    if (this.closed || !topic.startsWith(this.base + '/')) return
    const sub = topic.slice(this.base.length + 1)
    if (!payload.length) {
      const id = sub.startsWith('p/') ? sub.slice(2) : ''
      if (id && id !== this.me.id && this.members.delete(id)) this.emit()
      return
    }
    const data = await this.unseal(sub[0], payload)
    if (data === undefined || this.closed) return
    if (sub === 'h') {
      if (!this.announced) return
      this.beat([l])
      this.reply(l)
    } else if (sub === 's') {
      const s = data as State
      if (!s || typeof s.v !== 'number' || !Array.isArray(s.players)) return
      if (isNewer(this.state, s)) { this.state = s; this.emit() }
      else if (this.announced && this.state!.v > s.v) this.reply(l)
    } else if (sub.startsWith('p/')) {
      const b = data as Beat
      if (sub !== `p/${b.id}`) return
      if (b.id === this.me.id) { if (!b.on && this.announced) this.beat([l]); return }
      const m = this.members.get(b.id) ?? { name: b.name, on: [] }
      m.name = b.name
      m.on[l.i] = b.on
      this.members.set(b.id, m)
      this.emit()
    }
  }

  /** Reenvía el estado con un retraso al azar, para que no contesten todos a la vez. */
  private reply(l: Link) {
    clearTimeout(l.echo)
    l.echo = window.setTimeout(() => void this.send('s', this.state, true, [l]), 60 + Math.random() * 240)
  }

  private async send(sub: string, data: unknown, retain: boolean, to = this.links) {
    const live = to.filter((l) => l.up)
    if (!live.length) return
    const body = await this.seal(sub[0], data)
    await Promise.all(live.map(async (l) => {
      const c = l.client
      try {
        await c?.publishAsync(`${this.base}/${sub}`, body as never, { qos: 1, retain, ...(retain ? this.expiry(l) : {}) })
        if (c && sub === 's' && BROKERS[l.i].keeps && !l.saved) { l.saved = true; this.emit() }
      } catch { /* se cortó: al reconectar se vuelve a mandar */ }
    }))
  }

  // El tipo de mensaje va autenticado, así uno no puede hacerse pasar por otro.
  private async seal(kind: string, data: unknown) {
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(kind) }, this.key, enc.encode(JSON.stringify(data))))
    const out = new Uint8Array(12 + ct.length)
    out.set(iv); out.set(ct, 12)
    return out
  }
  private async unseal(kind: string, buf: Uint8Array): Promise<unknown> {
    try {
      const b = new Uint8Array(buf)
      return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12), additionalData: enc.encode(kind) }, this.key, b.slice(12))))
    } catch { return undefined }
  }
}
