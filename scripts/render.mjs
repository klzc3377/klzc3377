// Draws the live market panel: a ticker tape, hourly BTC candles and volume.
// Usage: node scripts/render.mjs [outDir]. Plain Node 20+, no packages.
import fs from 'node:fs'
import path from 'node:path'
import { text, width, THEMES } from './draw.mjs'

const out = process.argv[2] || 'dist', N = 72
const COINS = ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'ADA', 'LINK', 'AVAX']

const get = async (url) => {
  const r = await fetch(url, { signal: AbortSignal.timeout(10000), headers: { 'user-agent': 'profile-readme' } })
  if (!r.ok) throw new Error(`${r.status} ${new URL(url).host}`)
  return r.json()
}
const SOURCES = [
  ['Binance', async (s) => (await get(`https://data-api.binance.vision/api/v3/klines?symbol=${s}USDT&interval=1h&limit=${N}`)).map((k) => ({ o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[5] }))],
  ['Coinbase', async (s) => (await get(`https://api.exchange.coinbase.com/products/${s}-USD/candles?granularity=3600`)).slice(0, N).reverse().map((k) => ({ l: k[1], h: k[2], o: k[3], c: k[4], v: k[5] }))],
]
async function load() {
  for (const [name, f] of SOURCES) {
    try {
      const all = await Promise.all(COINS.map(f))
      for (const k of all) if (k.length !== N || k.some((c) => !(c.l > 0 && c.h >= c.l))) throw new Error('bad candles')
      return { name, coins: Object.fromEntries(COINS.map((c, i) => [c, all[i]])) }
    } catch (e) { console.log(`${name} failed: ${e.message}`) }
  }
}

const money = (v) => { const d = v >= 1000 ? 0 : v >= 1 ? 2 : 4; return v.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d }) }
const change = (k) => (k.at(-1).c / k.at(-25).c - 1) * 100
const pct = (v) => { const n = Math.abs(v).toFixed(1); return `${n === '0.0' ? '' : v < 0 ? '−' : '+'}${n}%` }
const f1 = (v) => (+v.toFixed(1)).toString()
// realised volatility from hourly log returns, scaled to a year
const vol = (k) => { const r = k.slice(1).map((c, i) => Math.log(c.c / k[i].c)), m = r.reduce((a, b) => a + b, 0) / r.length; return Math.sqrt(r.reduce((a, b) => a + (b - m) ** 2, 0) / (r.length - 1) * 24 * 365) * 100 }

const LAYOUTS = {
  wide: { w: 960, h: 452, n: N, right: 64, tape: 23, price: 84, small: 22, top: 172, bottom: 344, vtop: 362, vbottom: 410 },
  narrow: { w: 480, h: 462, n: 36, right: 62, tape: 23, price: 74, small: 22, top: 172, bottom: 352, vtop: 370, vbottom: 420 },
}

function panel(coins, l, t) {
  const btc = coins.BTC, k = btc.slice(-l.n), plot = l.w - l.right, slot = plot / l.n, bw = Math.min(9, slot * 0.68), cx = (i) => slot * (i + 0.5)
  const lo = Math.min(...k.map((c) => c.l)), hi = Math.max(...k.map((c) => c.h)), Y = (p) => l.bottom - (p - lo) / (hi - lo || 1) * (l.bottom - l.top), last = k.at(-1).c
  let s = ''

  // ticker tape, drawn twice so it can loop without a seam
  let x = 0, tape = ''
  for (const c of COINS) {
    const p = money(coins[c].at(-1).c), d = pct(change(coins[c]))
    tape += text(c, x, 22, l.tape, { w: 600, fill: t.ink }); x += width(c, l.tape, 600) + 8
    tape += text(p, x, 22, l.tape, { fill: t.ink }); x += width(p, l.tape) + 8
    tape += text(d, x, 22, l.tape, { fill: t.soft }); x += width(d, l.tape) + 38
  }
  s += `<g class="tape"><g id="a">${tape}</g><use href="#a" x="${f1(x)}"/></g><path stroke="${t.hair}" d="M0 36H${l.w}"/>`

  // headline numbers
  const price = money(last), pw = width(price, l.price, 600), by = 118
  s += text(price, 0, by, l.price, { w: 600, fill: t.ink }) + text('BTC', pw + 14, by - 30, l.small + 3, { w: 600, fill: t.ink }) + text(`${pct(change(btc))} in 24h`, pw + 14, by, l.small, { fill: t.soft })
  const stats = [[`${l.n}h high`, money(hi)], [`${l.n}h low`, money(lo)], ['Annualised vol', `${vol(btc).toFixed(0)}%`]]
  if (l.w > 600) stats.reverse().forEach(([a, b], i) => { const e = l.w - [0, 136, 236][i]; s += text(b, e, by - 30, l.small + 3, { w: 600, anchor: 'end', fill: t.ink }) + text(a, e, by, l.small, { anchor: 'end', fill: t.soft }) })
  else s += text(`${stats[2][1]} vol`, l.w, by, l.small, { anchor: 'end', fill: t.soft })

  // price scale: solid hairlines at round numbers
  const step = [50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000, 20000].find((v) => (hi - lo) / v <= 4) || 50000
  for (let p = Math.ceil(lo / step) * step; p <= hi; p += step) {
    s += `<path stroke="${t.hair}" d="M0 ${f1(Y(p))}H${plot}"/>`
    if (Math.abs(Y(p) - Y(last)) > 20) s += text(money(p), l.w, Y(p) + 6, l.small - 3, { anchor: 'end', fill: t.soft })
  }
  s += `<path stroke="${t.soft}" stroke-width="1.5" stroke-dasharray="6 4" d="M0 ${f1(Y(last))}H${plot}"/>` + text(price, l.w, Y(last) + 6, l.small - 3, { w: 600, anchor: 'end', fill: t.ink })

  const vmax = Math.max(...k.map((c) => c.v)), delay = (i) => `style="animation-delay:${(0.2 + i * 2.2 / l.n).toFixed(2)}s"`
  const candles = k.map((c, i) => {
    const a = Y(Math.max(c.o, c.c)), h = Math.max(1.4, Y(Math.min(c.o, c.c)) - a), m = cx(i)
    return `<path class="c" ${delay(i)}${c.c >= c.o ? '' : ` fill="${t.ink}"`} d="M${f1(m)} ${f1(Y(c.h))}V${f1(a)}M${f1(m)} ${f1(a + h)}V${f1(Y(c.l))}M${f1(m - bw / 2)} ${f1(a)}h${f1(bw)}v${f1(h)}h-${f1(bw)}z"/>`
  }).join('')
  const bars = k.map((c, i) => { const h = Math.max(1, c.v / vmax * (l.vbottom - l.vtop)); return `<path class="v" ${delay(i)} d="M${f1(cx(i) - bw / 2)} ${l.vbottom}v-${f1(h)}h${f1(bw)}v${f1(h)}z"/>` }).join('')
  s += `<clipPath id="k"><path d="M0 ${l.top - 38}H${l.w}V${l.bottom + 4}H0z"/></clipPath><g clip-path="url(#k)" stroke="${t.ink}" stroke-width="1.1">${candles}</g><g fill="${t.soft}" fill-opacity=".55">${bars}</g><path stroke="${t.hair}" d="M0 ${l.vbottom}H${plot}"/>` + text('Volume', l.w, l.vbottom, l.small - 3, { anchor: 'end', fill: t.soft })
  s += `<g transform="translate(${f1(cx(l.n - 1))} ${f1(Y(last))})" fill="${t.move}"><circle class="ping" r="5"/><circle r="5" stroke="${t.bg}" stroke-width="2"/></g>`

  const stamp = new Intl.DateTimeFormat('en-GB', { timeZone: 'Pacific/Auckland', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date())
  s += text(`Last ${l.n} hours`, 0, l.h - 8, l.small - 3, { fill: t.soft }) + text(`Drawn ${stamp}, Auckland time`, l.w, l.h - 8, l.small - 3, { anchor: 'end', fill: t.soft })

  const css = `.tape{animation:t ${Math.round(x / 38)}s linear infinite}@keyframes t{to{transform:translateX(-${f1(x)}px)}}.c{animation:c .55s backwards}@keyframes c{0%{transform:translateY(-${l.h}px);animation-timing-function:cubic-bezier(.5,.05,.9,.6)}78%{transform:none}88%{transform:translateY(-3px)}100%{transform:none}}.v{transform-box:fill-box;transform-origin:50% 100%;animation:v .5s cubic-bezier(.16,1,.3,1) backwards}@keyframes v{from{transform:scaleY(0)}}.ping{animation:p 2s ease-out infinite}@keyframes p{from{opacity:.6}to{opacity:0;transform:scale(4)}}@media(prefers-reduced-motion:reduce){.tape,.c,.v,.ping{animation:none}}`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${l.w} ${l.h}" fill="none" stroke-linejoin="round"><title>Live crypto prices and hourly BTC candles</title><style>${css}</style>${s}</svg>\n`
}

const data = await load()
if (!data) { console.log('No market data this time, keeping the old picture.'); process.exit(0) }
fs.mkdirSync(out, { recursive: true })
for (const [ln, l] of Object.entries(LAYOUTS)) for (const [tn, t] of Object.entries(THEMES)) {
  const svg = panel(data.coins, l, t); if (/NaN|undefined|Infinity/.test(svg)) throw new Error('broken drawing')
  fs.writeFileSync(path.join(out, `market-${ln}-${tn}.svg`), svg)
  console.log(`market-${ln}-${tn}.svg`, (svg.length / 1024).toFixed(0) + ' KB')
}
console.log('source', data.name)
