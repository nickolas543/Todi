// Prueba completa: modo solo, una sala real con tres celulares por internet, y tamaños de pantalla.
// `node tests/e2e.mjs` corre todas las partes a la vez; con un nombre (solo, multi, tamanos, red, web) corre una.
// web: la versión instalable, con el motor de Safari y tamaños de iPhone.
import { chromium, devices, webkit } from 'playwright'
import { createServer, preview } from 'vite'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { execSync, spawn } from 'node:child_process'

const PARTS = ['solo', 'multi', 'tamanos', 'red', 'web']
const part = process.argv[2]
if (!part) {
  const codes = await Promise.all(PARTS.map((x) => new Promise((done) => spawn(process.execPath, [process.argv[1], x], { stdio: 'inherit' }).on('exit', done))))
  process.exit(codes.some(Boolean) ? 1 : 0)
}
const OUT = 'tests/capturas'
fs.mkdirSync(OUT, { recursive: true })
const server = await createServer({ server: { port: 5191 + PARTS.indexOf(part), strictPort: true }, cacheDir: `node_modules/.vite-${part}`, logLevel: 'silent' })
await server.listen()
const URL = `http://localhost:${5191 + PARTS.indexOf(part)}/`
const browser = await chromium.launch()
const errors = []
async function phone(name, viewport = { width: 844, height: 390 }) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: 'es-PE' })
  const p = await ctx.newPage()
  p.setDefaultTimeout(12000)
  p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`))
  p.on('console', (m) => m.type() === 'error' && !/WebSocket/.test(m.text()) && errors.push(`${name}: ${m.text().slice(0, 160)}`))
  await p.goto(URL)
  p.shot = (f) => p.screenshot({ path: `${OUT}/${f}.png` })
  p.btn = (n) => p.getByRole('button', { name: n })
  return p
}
const BOARD = { T: 6, O: 2, D: 1, I: 3 } // el del dibujo
async function numbers(p, shot) {
  for (const l of 'TODI') { await p.locator('.tray').getByRole('button', { name: String(BOARD[l]), exact: true }).click(); if (l === 'O' && shot) { await p.waitForTimeout(600); await p.shot(shot) } }
  await p.waitForTimeout(500)
  if (shot) await p.shot(shot + '-lleno')
  await p.btn('Listo').click()
}
const ok = (t) => console.log(`  ok [${part}]`, t)

try {
  if (part === 'solo') {
  const s = await phone('solo')
  await s.waitForTimeout(900); await s.shot('01-inicio')
  await s.btn('Cómo se juega').click(); await s.waitForTimeout(500); await s.shot('02-ayuda'); await s.btn('Entendido').click(); await s.waitForTimeout(400)
  await s.locator('.choice.solo').click(); await numbers(s, '03-numeros'); await s.waitForTimeout(800); await s.shot('04-tablero')
  const TXT = { 6: 'Tomas tú', 2: 'Ordena quién toma', 1: 'Toma el de tu derecha', 3: 'Toma el de tu izquierda', 4: 'Te salvaste', 5: 'Te salvaste' }
  const seen = new Set()
  for (let i = 0; i < 40 && seen.size < 6; i++) {
    await s.btn('Tirar el dado').click()
    if (i === 0) { await s.waitForTimeout(450); await s.shot('05-girando') }
    const dlg = s.locator('.reveal'); await dlg.waitFor()
    const face = Number((await dlg.locator('p').innerText()).match(/\d/)[0])
    assert.equal(await dlg.locator('h1').innerText(), TXT[face])
    if (!seen.has(face)) { await s.waitForTimeout(1500); await s.shot(`06-solo-sale-${face}`) }
    seen.add(face)
    await s.btn('Seguir').click(); await dlg.waitFor({ state: 'detached' })
    if (seen.size === 2) await s.shot('07-tras-tirar')
  }
  assert.equal(seen.size, 6); ok('las 6 caras dicen lo correcto')
  }

  if (part === 'multi') {
  const [a, b, c] = await Promise.all(['Ana', 'Luis', 'Majo'].map((n) => phone(n)))
  for (const [p, n] of [[a, 'Ana'], [b, 'Luis'], [c, 'Majo']]) { await p.locator('.choice.multi').click(); await p.getByLabel('Tu nombre').fill(n) }
  await a.waitForTimeout(400); await a.shot('10-nombre')
  await a.btn('Crear sala').click(); await a.locator('.bigcode').waitFor({ timeout: 25000 })
  const code = (await a.locator('.chars').innerText()).replace(/\s/g, ''); assert.match(code, /^[A-Z2-9]{5}$/); ok('sala ' + code)
  const join = async (p, cd = code) => { await p.btn('Unirme con código').click(); await p.getByLabel('Código de la sala').fill(cd.toLowerCase()); await p.btn('Entrar').click() }
  await join(b, 'ZZZZ9'); await b.getByRole('alert').waitFor({ timeout: 25000 }); assert.match(await b.getByRole('alert').innerText(), /No encontramos/); await b.shot('11-codigo-malo'); ok('código equivocado avisa')
  await b.getByLabel('Código de la sala').fill(code); await b.btn('Entrar').click()
  await join(c)
  for (const p of [a, b, c]) await p.waitForFunction(() => document.querySelectorAll('.people li').length === 3, null, { timeout: 25000 })
  await a.waitForTimeout(600); await a.shot('12-sala'); ok('los tres se ven en la sala')
  await a.btn('Empezar').click()
  await b.getByText('Ana pone los números').waitFor(); await numbers(a); ok('los demás ven poner los números')
  await a.waitForTimeout(500); await a.shot('13-orden')
  await a.getByRole('button', { name: /Al azar/ }).click(); await a.waitForTimeout(700); await a.shot('14-azar')
  await b.waitForFunction(() => document.querySelectorAll('.turns li').length === 3); ok('orden al azar')
  await a.btn('Opciones de la sala').click(); await a.waitForTimeout(500); await a.shot('15-menu'); await a.btn('Cambiar números y orden').click()
  await numbers(a); await a.getByRole('button', { name: /Yo lo armo/ }).click()
  for (const n of ['Luis', 'Ana', 'Majo']) { await a.locator('.pickable').getByRole('button', { name: n }).click(); await a.waitForTimeout(500); if (n === 'Ana') await a.shot('16-manual') }
  await a.btn('Jugar').click(); ok('orden manual')

  const order = [['Luis', b], ['Ana', a], ['Majo', c]]
  const got = new Set()
  for (let i = 0; i < 45 && (i < 12 || got.size < 6); i++) {
    const [who, p] = order[i % 3], right = order[(i + 1) % 3][0], left = order[(i + 2) % 3][0]
    for (const [n, q] of order) await q.getByRole('heading', { name: n === who ? 'Te toca tirar' : `Turno de ${who}` }).waitFor()
    for (const [n, q] of order) if (n !== who) assert.equal(await q.locator('.die').isDisabled(), true)
    if (i === 0) { await a.waitForTimeout(700); await a.shot('17-espera'); await b.shot('17-me-toca') }
    await p.btn('Tirar el dado').click()
    await Promise.all(order.map(([, q]) => q.locator('.reveal').waitFor()))
    let drinker = null
    const h = await p.locator('.reveal h1').innerText()
    const face = Number((await p.locator('.reveal-in p').innerText()).match(/\d/)[0]); got.add(face)
    if (face === 2) {
      assert.equal(h, 'Ordena quién toma'); await p.waitForTimeout(900); await p.shot('18-ordenar'); await order[(i + 1) % 3][1].shot('18-ordenar-otros')
      drinker = left; await p.locator('.pickers').getByRole('button', { name: left }).click(); await p.waitForTimeout(600)
    } else drinker = { 6: who, 1: right, 3: left }[face] ?? null
    for (const [n, q] of order) {
      const want = drinker === null ? (n === who ? 'Te salvaste' : 'Nadie toma') : n === drinker ? 'Tomas tú' : `Toma ${drinker}`
      await q.locator('.reveal').getByRole('heading', { name: want, exact: true }).waitFor({ timeout: 5000 })
    }
    if (drinker && drinker !== who) { await p.waitForTimeout(900); await p.shot(`19-sale-${face}`) }
    for (const [, q] of order) { await q.btn('Seguir').click(); await q.locator('.reveal').waitFor({ state: 'detached' }) }
  }
  ok(`turnos y resultados iguales en los tres (caras vistas: ${[...got].sort()})`)

  // Majo pierde internet; luego la app se recarga y vuelve
  await c.context().setOffline(true); await c.reload().catch(() => {})
  await a.waitForFunction(() => document.querySelector('.round-list .off'), null, { timeout: 45000 }); await a.shot('20-desconectada'); ok('se nota quién se desconectó')
  await c.context().setOffline(false); await c.goto(URL)
  await c.btn(`Volver a la sala ${code}`).click(); await c.locator('.round-list').waitFor({ timeout: 25000 })
  await a.waitForFunction(() => !document.querySelector('.round-list .off'), null, { timeout: 15000 }); ok('vuelve a la misma sala')

  // Se va quien creó la sala: los demás siguen
  await a.btn('Opciones de la sala').click(); await a.btn('Salir de la sala').click(); await a.locator('.home').waitFor()
  await b.waitForFunction(() => document.querySelectorAll('.round-list li').length === 2, null, { timeout: 10000 })
  await b.btn('Opciones de la sala').click(); await b.waitForTimeout(400)
  const hosts = (await b.btn('Saltar este turno').count()); await b.keyboard.press('Escape')
  assert.equal(hosts, 1); ok('si se va el anfitrión, la sala sigue y otro hereda')

  }

  if (part === 'red') {
    // net: servidores que responden; cut(): corta todo; mute: conexión abierta pero muerta, como al volver a la app
    const device = async (name, only) => {
      const p = await phone(name)
      const live = new Set(); p.mute = false; p.opens = 0
      await p.routeWebSocket(/^wss:/, (ws) => {
        p.opens++
        if (p.down || (only && !only.test(ws.url()))) return ws.close()
        const srv = ws.connectToServer(); let dead = false
        const me = { cut: () => { live.delete(me); void ws.close(); void srv.close() }, kill: () => { dead = true } }
        live.add(me)
        ws.onMessage((m) => { if (!dead) srv.send(m) }); srv.onMessage((m) => { if (!dead) ws.send(m) })
      })
      p.cut = () => live.forEach((x) => x.cut()); p.kill = () => live.forEach((x) => x.kill())
      p.wake = () => p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
      await p.reload(); await p.locator('.choice.multi').click(); await p.getByLabel('Tu nombre').fill(name)
      return p
    }
    const create = async (p) => { await p.btn('Crear sala').click(); await p.locator('.bigcode').waitFor({ timeout: 32000 }); return (await p.locator('.chars').innerText()).replace(/\s/g, '') }
    const join = async (p, code) => { await p.btn('Unirme con código').click(); await p.getByLabel('Código de la sala').fill(code); await p.btn('Entrar').click(); await p.locator('.people').waitFor({ timeout: 32000 }) }
    const online = (p) => p.locator('.chip').waitFor({ state: 'detached', timeout: 9000 })
    const jobs = [
      ...[['solo puerto 443', /shiftr/], ['solo HiveMQ', /hivemq/]].map(([n, only]) => async () => {
        const a = await device('Ana', only), code = await create(a); await a.context().close() // sale a compartir apenas ve el código
        const b = await device('Luis', only); await join(b, code); ok(n + ': se puede entrar aunque quien creó la sala salió de la app')
      }),
      async () => {
        const a = await device('Ana', /emqx/), code = await create(a); await a.getByText('No salgas de la app').waitFor()
        const b = await device('Luis', /emqx/); await join(b, code); ok('solo EMQX: avisa que no salga, y se puede entrar')
      },
      async () => {
        const a = await device('Ana'), code = await create(a), b = await device('Luis'); await join(b, code)
        a.down = true; a.cut(); await a.getByText('Reconectando').waitFor(); a.down = false; await a.wake(); await online(a); ok('corte total: vuelve')
        a.opens = 0; a.kill(); for (let i = 0; i < 5; i++) { await a.wake(); await a.waitForTimeout(300) }
        await a.waitForTimeout(6500); assert.ok(a.opens <= 6, 'conexiones de más: ' + a.opens); await online(a)
        await a.btn('Empezar').click(); await b.getByText('Ana pone los números').waitFor(); ok(`conexión muerta al volver a la app: se rehace (${a.opens} conexiones) y la sala sigue`)
      },
    ]
    await Promise.all(jobs.map((j) => j()))
  }

  if (part === 'tamanos') {
  for (const [n, w, h] of [['chico', 640, 330], ['tablet', 1180, 760], ['vertical', 390, 844]]) {
    const p = await phone(n, { width: w, height: h })
    await p.waitForTimeout(800); await p.shot(`30-${n}-inicio`)
    await p.locator('.choice.solo').click(); await p.waitForTimeout(600); await p.shot(`31-${n}-numeros`); await numbers(p); await p.waitForTimeout(700); await p.shot(`32-${n}-tablero`)
    await p.btn('Tirar el dado').click(); await p.locator('.reveal').waitFor(); await p.waitForTimeout(1300); await p.shot(`33-${n}-resultado`)
    const over = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth); assert.equal(over, false)
  }
  }
  if (part === 'web') {
    execSync('npx vite build --mode web --logLevel silent', { env: { ...process.env, NODE_ENV: 'production' } }) // aparte: aquí ya corre el servidor de desarrollo
    const site = await preview({ build: { outDir: 'dist' }, preview: { port: 5199, strictPort: true }, logLevel: 'silent' }), WEB = 'http://localhost:5199/'
    const safari = await webkit.launch()
    const watch = (p, name) => {
      p.setDefaultTimeout(12000); p.on('pageerror', (e) => errors.push(name + ': ' + e.message))
      p.shot = (f) => p.screenshot({ path: `${OUT}/${f}.png` }); p.btn = (n) => p.getByRole('button', { name: n }); return p
    }
    const iphone = async (name, viewport, url = WEB, extra = {}) => {
      const { defaultBrowserType, ...d } = devices['iPhone 15']
      const p = watch(await (await safari.newContext({ ...d, viewport, screen: viewport, locale: 'es-PE', ...extra })).newPage(), name)
      await p.goto(url); return p
    }
    // Tamaños: SE y normal, echado y parado, con las barras de Safari puestas y ya instalada
    const size = async ([n, w, h]) => {
      const p = await iphone(n, { width: w, height: h })
      await p.waitForTimeout(900); await p.shot(`40-${n}-inicio`)
      const hit = await p.evaluate(() => { const a = document.querySelector('.get').getBoundingClientRect(); return [...document.querySelectorAll('.home .letter, .home .num')].some((e) => { const b = e.getBoundingClientRect(); return b.left < a.right && b.right > a.left && b.top + b.height * 0.12 < a.bottom && b.bottom > a.top }) })
      assert.equal(hit, false, n + ': el botón de instalar tapa las letras')
      await p.btn('Instalar en el iPhone').click(); await p.waitForTimeout(500); await p.shot(`41-${n}-instalar`); await p.btn('Entendido').click(); await p.locator('.scrim').waitFor({ state: 'detached' })
      await p.locator('.choice.solo').click(); await numbers(p); await p.waitForTimeout(700); await p.shot(`42-${n}-tablero`)
      await p.btn('Tirar el dado').click(); await p.waitForTimeout(500); await p.shot(`43-${n}-girando`); await p.locator('.reveal').waitFor(); await p.waitForTimeout(1300); await p.shot(`44-${n}-resultado`)
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
      await p.context().close()
    }
    const sizes = async () => {
      const all = [['se-safari', 667, 280], ['se', 667, 375], ['safari', 734, 340], ['normal', 734, 393], ['max', 814, 430], ['se-parado', 375, 548], ['parado', 393, 659]]
      await Promise.all(all.slice(0, 4).map(size)); await Promise.all(all.slice(4).map(size)); ok('iPhone: siete tamaños')
    }
    // Salir del inicio justo cuando cambian los números de ejemplo (cada 2,6 s) no debe dejar la pantalla en blanco
    const race = async () => {
      await Promise.all([2380, 2430, 2480, 2530].map(async (ms) => {
        const p = await iphone('carrera', { width: 734, height: 340 }); await p.locator('.home').waitFor()
        await p.evaluate((t) => new Promise((r) => setTimeout(() => { document.querySelector('.choice.solo').click(); r() }, t)), ms)
        await p.locator('.tray').waitFor({ timeout: 4000 }); await p.context().close()
      })); ok('se puede salir del inicio en cualquier momento')
    }
    const inApp = async () => {
    const insta = await iphone('instagram', { width: 393, height: 659 }, WEB, { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0' })
    await insta.btn('Instalar en el iPhone').click(); await insta.getByText('Abre Safari').waitFor(); await insta.waitForTimeout(500); await insta.shot('45-instagram'); ok('dentro de Instagram manda a Safari')
    }
    const mixed = async () => {

    // iPhone crea la sala, un Android entra por el enlace y juegan
    const a = await iphone('Ana', { width: 734, height: 340 })
    await a.locator('.choice.multi').click(); await a.getByLabel('Tu nombre').fill('Ana'); await a.btn('Crear sala').click(); await a.locator('.bigcode').waitFor({ timeout: 32000 })
    const code = (await a.locator('.chars').innerText()).replace(/\s/g, '')
    await a.evaluate(() => { navigator.share = async (d) => { window.sent = d.text } }); await a.locator('.bigcode').click()
    assert.match(await a.evaluate(() => window.sent), new RegExp(`github.io/Todi/#${code}$`)); ok('la invitación lleva el enlace con el código')
    const b = watch(await (await browser.newContext({ ...devices['Pixel 7 landscape'], locale: 'es-PE' })).newPage(), 'Luis')
    await b.goto(WEB + '#' + code); await b.getByLabel('Tu nombre').fill('Luis'); await b.waitForTimeout(400); await b.shot('46-invitado'); await b.btn('Entrar a la sala ' + code).click()
    for (const p of [a, b]) await p.waitForFunction(() => document.querySelectorAll('.people li').length === 2, null, { timeout: 32000 })
    await a.waitForTimeout(500); await a.shot('47-sala'); await a.btn('Empezar').click(); await numbers(a); await a.getByRole('button', { name: /Yo lo armo/ }).click()
    for (const n of ['Ana', 'Luis']) { await a.locator('.pickable').getByRole('button', { name: n }).click(); await a.waitForTimeout(400) }
    await a.btn('Jugar').click()
    for (let i = 0; i < 6; i++) {
      const [p, q] = i % 2 ? [b, a] : [a, b]
      await p.getByRole('heading', { name: 'Te toca tirar' }).waitFor(); await p.btn('Tirar el dado').click()
      await Promise.all([p, q].map((x) => x.locator('.reveal').waitFor()))
      if (await p.locator('.pickers').count()) await p.locator('.pickers button').first().click()
      for (const x of [p, q]) { await x.btn('Seguir').click(); await x.locator('.reveal').waitFor({ state: 'detached' }) }
    }
    ok('iPhone y Android juegan en la misma sala')
    }
    await Promise.all([sizes(), mixed(), inApp()]); await race()

    // Sin internet: la segunda vez abre igual
    const c = watch(await (await browser.newContext({ ...devices['Pixel 7 landscape'] })).newPage(), 'sin internet')
    await c.goto(WEB); await c.locator('a.get').waitFor(); await c.evaluate(() => navigator.serviceWorker.ready); await c.reload(); await c.waitForFunction(() => navigator.serviceWorker.controller)
    await new Promise((r) => site.httpServer.close(r) || site.httpServer.closeAllConnections?.())
    await c.context().setOffline(true); await c.reload(); await c.locator('.choice.solo').click(); await numbers(c); await c.btn('Tirar el dado').click(); await c.locator('.reveal').waitFor(); ok('abre y se juega Solo sin internet')
    await safari.close()
  }
  assert.deepEqual(errors, []); ok('sin errores de consola')
} catch (e) { console.log(`FALLO [${part}]`, e.message, errors); process.exitCode = 1 }
await browser.close(); await server.close(); process.exit()
