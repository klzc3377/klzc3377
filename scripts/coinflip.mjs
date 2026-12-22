// Draws assets/coinflip-*.svg from the Kronos-small backtest (BTCUSDT spot, 5 Nov 2026).
// 80 forecasts per timeframe, 10 bars ahead: how often the median forecast got the direction right, with 95% ranges.
import fs from 'node:fs'
import { text, THEMES } from './draw.mjs'

const ROWS = [['1 sec', 50.8, 39, 63], ['1 min', 53.7, 43, 64], ['5 min', 41.2, 31, 52], ['15 min', 45.0, 35, 56], ['1 hour', 51.2, 40, 62], ['4 hours', 48.7, 38, 60], ['1 day', 57.5, 47, 68]]
const DOT = { dark: '#c98a3c', light: '#a85f14' }
const LAYOUTS = { wide: { w: 960, left: 96, right: 884, row: 36, size: 22 }, narrow: { w: 480, left: 78, right: 420, row: 38, size: 23 } }

for (const [ln, l] of Object.entries(LAYOUTS)) for (const [tn, t] of Object.entries(THEMES)) {
  const X = (v) => l.left + (v - 20) / 60 * (l.right - l.left), top = 50, bottom = top + ROWS.length * l.row, h = bottom + 34
  let s = ''
  for (const v of [20, 35, 65, 80]) s += `<path stroke="${t.hair}" d="M${X(v)} ${top}V${bottom}"/>` + text(`${v}%`, X(v), bottom + 26, l.size - 3, { anchor: 'middle', fill: t.soft })
  s += `<path stroke="${t.soft}" stroke-width="1.5" stroke-dasharray="6 4" d="M${X(50)} ${top - 12}V${bottom}"/>` + text('Coin flip, 50%', X(50), top - 22, l.size, { w: 600, anchor: 'middle', fill: t.ink })
  ROWS.forEach(([name, p, a, b], i) => {
    const y = top + l.row * (i + 0.5)
    s += text(name, 0, y + 7, l.size, { fill: t.ink }) + text(`${Math.round(p)}%`, l.w, y + 7, l.size, { w: 600, anchor: 'end', fill: t.ink })
    s += `<path stroke="${DOT[tn]}" stroke-opacity=".45" stroke-width="6" stroke-linecap="round" d="M${X(a).toFixed(1)} ${y}H${X(b).toFixed(1)}"/><circle cx="${X(p).toFixed(1)}" cy="${y}" r="7" fill="${DOT[tn]}" stroke="${t.bg}" stroke-width="2"/>`
  })
  fs.writeFileSync(new URL(`../assets/coinflip-${ln}-${tn}.svg`, import.meta.url), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${l.w} ${h}" fill="none"><title>Share of forecasts that got the direction right, by timeframe, with 95% ranges. Every range includes 50%.</title>${s}</svg>\n`)
}
