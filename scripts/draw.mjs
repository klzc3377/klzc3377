// Tiny SVG text helper: draws strings as outlines, because images in a README can't load web fonts.
import fs from 'node:fs'

export const { upm, fonts } = JSON.parse(fs.readFileSync(new URL('./glyphs.json', import.meta.url)))
export const THEMES = {
  dark: { ink: '#ece7dc', soft: '#a9a69e', hair: '#30363d', move: '#e0a458', bg: '#0d1117' },
  light: { ink: '#1f2328', soft: '#59636e', hair: '#d8dee4', move: '#a85f14', bg: '#ffffff' },
}
export const width = (s, size, w = 500) => [...s].reduce((a, c) => a + (fonts[w][c] ?? fonts[w]['?'])[0], 0) * size / upm
export function text(s, x, y, size, { w = 500, anchor = 'start', fill } = {}) {
  let cx = x - (anchor === 'end' ? width(s, size, w) : anchor === 'middle' ? width(s, size, w) / 2 : 0), d = ''
  for (const c of s) {
    const [adv, cmds] = fonts[w][c] ?? fonts[w]['?']
    for (const [t, ...p] of cmds) d += t + p.map((v, i) => ((i % 2 ? y : cx) + v * size / upm).toFixed(1)).join(' ')
    cx += adv * size / upm
  }
  return `<path fill="${fill}" d="${d}"/>`
}
