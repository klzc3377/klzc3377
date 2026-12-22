// Draws the live market panel: a ticker tape plus one-second BTC candles, replayed second by second.
// Usage: node scripts/render.mjs [outDir]. Plain Node 20+, no packages.
import fs from 'node:fs'
import path from 'node:path'
import { text, width, THEMES } from './draw.mjs'

const out = process.argv[2] || 'dist', N = 72, SECS = 90
const COINS = ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'ADA', 'LINK', 'AVAX']

const get = async (url) => {
  const r = await fetch(url, { signal: AbortSignal.timeout(10000), headers: { 'user-agent': 'profile-readme' } })
  if (!r.ok) throw new Error(`${r.status} ${new URL(url).host}`)
  return r.json()
}
const bar = (k) => ({ t: +k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[5] })
const SOURCES = [
  { name: 'Binance',
    hours: async (s) => (await get(`https://data-api.binance.vision/api/v3/klines?symbol=${s}USDT&interval=1h&limit=${N}`)).map(bar),
    seconds: async () => (await get(`https://data-api.binance.vision/api/v3/klines?symbol=BTCUSDT&interval=1s&limit=${SECS}`)).map(bar) },
  { name: 'Coinbase',
    hours: async (s) => (await get(`https://api.exchange.coinbase.com/products/${s}-USD/candles?granularity=3600`)).slice(0, N).reverse().map(([t, l, h, o, c, v]) => ({ t: t * 1000, o, h, l, c, v })),
    // no one-second candles there, so build them from the trade tape; a second without trades repeats the last price
    seconds: async () => {
      let trades = [], after = ''
      for (let i = 0; i < 6; i++) {
        const page = await get(`https://api.exchange.coinbase.com/products/BTC-USD/trades?limit=1000${after}`)
        trades.push(...page.map((x) => ({ s: Math.floor(Date.parse(x.time) / 1000), p: +x.price, q: +x.size }))); after = `&after=${page.at(-1).trade_id}`
        if (trades[0].s - trades.at(-1).s > SECS + 1) break
      }
      trades.reverse(); const end = trades.at(-1).s, start = end - SECS + 1, out = []
      let c = trades.filter((x) => x.s < start).at(-1)?.p
      if (!c) throw new Error('not enough trades')
      for (let t = start; t <= end; t++) { const x = trades.filter((y) => y.s === t).map((y) => y.p), q = trades.filter((y) => y.s === t).reduce((m, y) => m + y.q, 0); out.push({ t: t * 1000, o: x[0] ?? c, h: Math.max(...(x.length ? x : [c])), l: Math.min(...(x.length ? x : [c])), c: x.at(-1) ?? c, v: q }); c = x.at(-1) ?? c }
      return out
    } },
]
async function load() {
  for (const f of SOURCES) {
    try {
      const [secs, ...all] = await Promise.all([f.seconds(), ...COINS.map(f.hours)])
      for (const [k, n] of [[secs, SECS], ...all.map((k) => [k, N])]) if (k.length !== n || k.some((c) => !(c.l > 0 && c.h >= c.l))) throw new Error('bad candles')
      return { name: f.name, secs, coins: Object.fromEntries(COINS.map((c, i) => [c, all[i]])) }
    } catch (e) { console.log(`${f.name} failed: ${e.message}`) }
  }
}

const money = (v) => { const d = v >= 1000 ? 0 : v >= 1 ? 2 : 4; return v.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d }) }
const change = (k) => (k.at(-1).c / k.at(-25).c - 1) * 100
const pct = (v) => { const n = Math.abs(v).toFixed(1); return `${n === '0.0' ? '' : v < 0 ? '−' : '+'}${n}%` }
const f1 = (v) => (+v.toFixed(1)).toString()
// realised volatility from hourly log returns, scaled to a year
const vol = (k) => { const r = k.slice(1).map((c, i) => Math.log(c.c / k[i].c)), m = r.reduce((a, b) => a + b, 0) / r.length; return Math.sqrt(r.reduce((a, b) => a + (b - m) ** 2, 0) / (r.length - 1) * 24 * 365) * 100 }

const LAYOUTS = {
  wide: { w: 960, h: 452, n: 90, live: 40, right: 86, tape: 23, price: 84, small: 22, top: 172, bottom: 344, vtop: 362, vbottom: 410 },
  narrow: { w: 480, h: 462, n: 45, live: 30, right: 84, tape: 23, price: 70, small: 22, top: 172, bottom: 352, vtop: 370, vbottom: 420 },
}
const cents = (v) => v.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 })
const START = 1.8, HOLD = 6 // seconds: older candles drop in first, then the replay runs in real time, then a pause

function panel({ coins, secs }, l, t) {
  const btc = coins.BTC, day = btc.slice(-25), k = secs.slice(-l.n), old = l.n - l.live, T = START + l.live + HOLD
  const plot = l.w - l.right, slot = plot / l.n, bw = Math.min(8, slot * 0.68), cx = (i) => slot * (i + 0.5)
  const mid = (Math.max(...k.map((c) => c.h)) + Math.min(...k.map((c) => c.l))) / 2, half = Math.max((Math.max(...k.map((c) => c.h)) - Math.min(...k.map((c) => c.l))) / 2, mid * 0.00005), lo = mid - half, hi = mid + half
  const Y = (p) => l.bottom - (p - lo) / (hi - lo) * (l.bottom - l.top), at = (x) => f1(x / T * 100)
  let s = '', rules = '', defs = ''

  // ticker tape, drawn twice so it can loop without a seam
  let x = 0, tape = ''
  for (const c of COINS) {
    const p = money(coins[c].at(-1).c), d = pct(change(coins[c]))
    tape += text(c, x, 22, l.tape, { w: 600, fill: t.ink }); x += width(c, l.tape, 600) + 8
    tape += text(p, x, 22, l.tape, { fill: t.ink }); x += width(p, l.tape) + 8
    tape += text(d, x, 22, l.tape, { fill: t.soft }); x += width(d, l.tape) + 38
  }
  s += `<g class="tape"><g id="a">${tape}</g><use href="#a" x="${f1(x)}"/></g><path stroke="${t.hair}" d="M0 36H${l.w}"/>`

  // price scale: solid hairlines at round numbers
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000].find((v) => (hi - lo) / v <= 4) || 5000
  const ticks = []
  for (let p = Math.ceil(lo / step) * step; p <= hi; p += step) ticks.push(p)
  for (const p of ticks) s += `<path stroke="${t.hair}" d="M0 ${f1(Y(p))}H${plot}"/>` + text(money(p), l.w, Y(p) + 6, l.small - 3, { anchor: 'end', fill: t.soft })

  // changing prices reuse one outline per digit
  const digits = (id, size) => { for (const c of '0123456789.,') defs += `<g id="${id}${c === '.' ? 'd' : c === ',' ? 'c' : c}">${text(c, 0, 0, size, { w: 600, fill: t.ink })}</g>` }
  const number = (id, v, size, px, py, anchor) => { const str = cents(v); let c = anchor === 'end' ? px - width(str, size, 600) : px; return [...str].map((ch) => { const u = `<use href="#${id}${ch === '.' ? 'd' : ch === ',' ? 'c' : ch}" x="${f1(c)}" y="${f1(py)}"/>`; c += width(ch, size, 600); return u }).join('') }
  digits('p', l.price); digits('q', l.small - 3)

  const by = 118, pw = Math.max(...k.slice(old).map((c) => width(cents(c.c), l.price, 600)))
  s += text('BTC', pw + 14, by - 30, l.small + 3, { w: 600, fill: t.ink }) + text(`${pct(change(btc))} in 24h`, pw + 14, by, l.small, { fill: t.soft })
  if (l.w > 600) [['Annualised vol', `${vol(btc).toFixed(0)}%`], ['24h low', money(Math.min(...day.map((c) => c.l)))], ['24h high', money(Math.max(...day.map((c) => c.h)))]].forEach(([a, b], i) => { const e = l.w - [0, 136, 236][i]; s += text(b, e, by - 30, l.small + 3, { w: 600, anchor: 'end', fill: t.ink }) + text(a, e, by, l.small, { anchor: 'end', fill: t.soft }) })

  // candles: the older ones drop in quickly, the last `live` seconds arrive one per second
  const vmax = Math.max(...k.map((c) => c.v), 1e-9)
  let candles = '', bars = ''
  k.forEach((c, i) => {
    const j = i - old, a = Y(Math.max(c.o, c.c)), h = Math.max(1.4, Y(Math.min(c.o, c.c)) - a), m = cx(i), vh = Math.max(1, c.v / vmax * (l.vbottom - l.vtop))
    const cls = j < 0 ? `class="c" style="animation-delay:${(0.1 + i * 1.1 / old).toFixed(2)}s"` : `class="k${j}"`, vcls = j < 0 ? `class="v" style="animation-delay:${(0.1 + i * 1.1 / old).toFixed(2)}s"` : `class="b${j}"`
    if (j >= 0) rules += `.k${j}{animation:k${j} ${T}s infinite}@keyframes k${j}{0%,${at(START + j)}%{transform:translateY(-${l.h}px);animation-timing-function:cubic-bezier(.5,.05,.9,.6)}${at(START + j + 0.45)}%,100%{transform:none}}.b${j}{animation:b${j} ${T}s infinite}@keyframes b${j}{0%,${at(START + j)}%{opacity:0}${at(START + j + 0.3)}%,100%{opacity:1}}`
    candles += `<path ${cls}${c.c >= c.o ? '' : ` fill="${t.ink}"`} d="M${f1(m)} ${f1(Y(c.h))}V${f1(a)}M${f1(m)} ${f1(a + h)}V${f1(Y(c.l))}M${f1(m - bw / 2)} ${f1(a)}h${f1(bw)}v${f1(h)}h-${f1(bw)}z"/>`
    bars += `<path ${vcls} d="M${f1(m - bw / 2)} ${l.vbottom}v-${f1(vh)}h${f1(bw)}v${f1(vh)}z"/>`
  })
  s += `<clipPath id="k"><path d="M0 ${l.top - 38}H${l.w}V${l.bottom + 4}H0z"/></clipPath><g clip-path="url(#k)" stroke="${t.ink}" stroke-width="1.1">${candles}</g><g fill="${t.soft}" fill-opacity=".55">${bars}</g><path stroke="${t.hair}" d="M0 ${l.vbottom}H${plot}"/>` + text('Volume', l.w, l.vbottom, l.small - 3, { anchor: 'end', fill: t.soft })

  // price, dashed line and dot: one frame per second of the replay; the last frame is also the still picture
  for (let j = -1; j < l.live; j++) {
    const v = k[old + j].c, y = Y(v), end = j === l.live - 1, from = j < 0 ? 0 : START + j + 0.4, to = end ? T : START + j + 1.4
    const vis = j < 0 ? `0%{opacity:1}${at(to)}%,100%{opacity:0}` : end ? `0%{opacity:0}${at(from)}%,100%{opacity:1}` : `0%{opacity:0}${at(from)}%{opacity:1}${at(to)}%,100%{opacity:0}`
    rules += `.f${j + 1}{${end ? '' : 'opacity:0;'}animation:f${j + 1} ${T}s step-end infinite}@keyframes f${j + 1}{${vis}}`
    const tag = cents(v), near = ticks.map(Y).filter((q) => Math.abs(q - y) < 22), top = Math.min(y, ...near) - 12, foot = Math.max(y, ...near) + 12 // hide a scale label that would sit under the price tag
    const left = l.w - Math.max(width(tag, l.small - 3, 600), width(money(v), l.small - 3)) - 5
    s += `<g class="f${j + 1}">${number('p', v, l.price, 0, by)}<path stroke="${t.soft}" stroke-width="1.5" stroke-dasharray="6 4" d="M0 ${f1(y)}H${plot}"/><path fill="${t.bg}" d="M${f1(left)} ${f1(top)}H${l.w}V${f1(foot)}H${f1(left)}z"/>${number('q', v, l.small - 3, l.w, y + 6, 'end')}<g transform="translate(${f1(cx(old + j))} ${f1(y)})" fill="${t.move}"><circle class="ping" r="5"/><circle r="5" stroke="${t.bg}" stroke-width="2"/></g></g>`
  }

  const stamp = new Intl.DateTimeFormat('en-GB', { timeZone: 'Pacific/Auckland', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(new Date(k.at(-1).t))
  s += text(`${l.n} seconds`, 0, l.h - 8, l.small - 3, { fill: t.soft }) + text(`Up to ${stamp}, Auckland time`, l.w, l.h - 8, l.small - 3, { anchor: 'end', fill: t.soft })

  const css = `.tape{animation:t ${Math.round(x / 38)}s linear infinite}@keyframes t{to{transform:translateX(-${f1(x)}px)}}.c{animation:c .55s backwards}@keyframes c{0%{transform:translateY(-${l.h}px);animation-timing-function:cubic-bezier(.5,.05,.9,.6)}100%{transform:none}}.v{transform-box:fill-box;transform-origin:50% 100%;animation:v .5s cubic-bezier(.16,1,.3,1) backwards}@keyframes v{from{transform:scaleY(0)}}.ping{animation:p 1s ease-out infinite}@keyframes p{from{opacity:.6}to{opacity:0;transform:scale(4)}}${rules}@media(prefers-reduced-motion:reduce){*{animation:none!important}}`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${l.w} ${l.h}" fill="none" stroke-linejoin="round"><title>Live crypto prices and one-second BTC candles</title><style>${css}</style><defs>${defs}</defs>${s}</svg>\n`
}

const data = await load()
if (!data) { console.log('No market data this time, keeping the old picture.'); process.exit(0) }
fs.mkdirSync(out, { recursive: true })
for (const [ln, l] of Object.entries(LAYOUTS)) for (const [tn, t] of Object.entries(THEMES)) {
  const svg = panel(data, l, t); if (/NaN|undefined|Infinity/.test(svg)) throw new Error('broken drawing')
  fs.writeFileSync(path.join(out, `market-${ln}-${tn}.svg`), svg)
  console.log(`market-${ln}-${tn}.svg`, (svg.length / 1024).toFixed(0) + ' KB')
}
console.log('source', data.name)
