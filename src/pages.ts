import { calendar, first, isLeft, russian, type Layout, type Sheet, type Row } from './model'
import { isOnce, lineText, schedule, markLines } from './schedule'

export const pt = 25.4 / 72
const context = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d')
export function fontStack(name: string) {
  const fallback =
    name === 'Courier New'
      ? 'monospace'
      : name === 'Georgia' || name === 'Times New Roman'
        ? 'serif'
        : name === 'Verdana'
          ? 'sans-serif'
          : 'Arial, sans-serif'
  return '"' + name + '", ' + fallback
}
export function wrap(text: string, mm: number, font: string, size: number, bold = false) {
  const lines: string[] = []
  if (context) context.font = (bold ? 'bold ' : '') + size + 'pt ' + fontStack(font)
  const fits = (s: string) =>
    (context ? (context.measureText(s).width * 25.4) / 96 : s.length * size * pt * 0.59) <= mm * 0.94
  let line = ''
  for (const word of text.trim().split(/\s+/)) {
    const candidate = line ? line + ' ' + word : word
    if (fits(candidate)) {
      line = candidate
      continue
    }
    if (line) lines.push(line)
    line = ''
    for (const ch of word) {
      if (line && !fits(line + ch)) {
        lines.push(line)
        line = ''
      }
      line += ch
    }
  }
  if (line) lines.push(line)
  return lines
}
export function widths(l: Layout) {
  const cols = l.columns.filter((c) => c.show)
  const main = Math.min(l.width, 297 - l.margin * 2 - 35 - cols.reduce((s, c) => s + c.width, 0))
  return [main, ...cols.map((c) => c.width)]
}
export function rowsForDays(sheet: Sheet, count: number, firstColumn?: number) {
  const starts = sheet.rows.map((r) => first(sheet, r))
  const ranges = starts
    .map((start, i) => ({ start, end: start + sheet.rows[i].days }))
    .sort((a, b) => a.start - b.start)
  if (!ranges.length) ranges.push({ start: first(sheet), end: first(sheet) + 1 })
  if (firstColumn !== undefined) ranges[0].start = firstColumn
  const windows: number[][] = []
  let end = -Infinity
  for (const r of ranges) {
    if (r.start > end + count) end = r.start
    while (end < r.end) {
      windows.push(Array.from({ length: count }, (_, i) => end + i))
      end += count
    }
  }
  return windows
}
export type Band = { row?: Row; cells: string[][]; height: number; marks: string[][][] }
export function plan(sheet: Sheet, l: Layout) {
  const width = 297 - 2 * l.margin
  const cols = l.columns.filter((c) => c.show)
  const sizes = widths(l)
  const free = width - sizes.reduce((a, b) => a + b, 0)
  const count = Math.min(14, Math.max(1, Math.floor(free / Math.max(15, l.size * 1.5))))
  const dayWidth = free / count
  const days = rowsForDays(sheet, count)
  const line = l.size * pt * 1.28
  const logo = l.logo ? l.logoSize : 0
  const headerWidth = width - (l.position === 'По центру' ? 0 : logo + 4)
  const head = [
    { text: l.clinic, size: l.size + 2, bold: true },
    { text: l.info, size: l.size, bold: false },
    { text: l.heading, size: l.headSize, bold: true },
  ].map((t) => ({
    ...t,
    lines: wrap(t.text, headerWidth, l.headFont, t.size, t.bold),
    line: t.size * pt * 1.25,
  }))
  const titleH = head.reduce((sum, h) => sum + h.line * h.lines.length, 0)
  const headH = (l.position === 'По центру' ? logo + titleH : Math.max(titleH, logo)) + 5
  function fields(left: boolean) {
    return l.fields
      .filter(
        (f) =>
          (f.show || ((f.key === 'patient' || f.key === 'card') && sheet[f.key])) && isLeft(f.key) === left,
      )
      .map((f) => {
        const value =
          f.key === 'date'
            ? russian(sheet.date)
            : f.key === 'start'
              ? russian(sheet.start || sheet.date)
              : sheet[f.key]
        const label = f.label.trim() ? f.label.trim() + ': ' : ''
        const lines = wrap(label + value, width / 2 - 9, l.font, l.size, true)
        return { lines, label, value, height: Math.max(1, lines.length) * line + 2.7 }
      })
  }
  const meta = [fields(true), fields(false)]
  const metaH = Math.max(...meta.map((group) => group.reduce((a, f) => a + f.height, 0))) + 7
  const titles = [l.left, ...cols.map((c) => c.label)].map((text, i) =>
    wrap(text, sizes[i] - 5, l.font, l.size, true),
  )
  const th = Math.max(2, ...titles.map((t) => t.length)) * line + 3
  const contact = wrap(l.contact, width - 52, l.font, l.size)
  const footH = Math.max(1, contact.length) * line + 3
  // Reserve space for Word's paragraph after a table and rounding in printer drivers.
  const room = 210 - l.margin * 2 - headH - metaH - th - footH - 4
  if (room < Math.max(l.height, line + 4))
    throw Error('Шапка и поля занимают слишком много места. Уменьшите шрифт, логотип или подписи.')
  const perLine = Math.max(1, Math.floor((dayWidth - 2) / 4.5))
  const pages: { bands: Band[]; dates: ReturnType<typeof calendar>[]; days: number[]; years: string }[] = []
  // Wrap each prescription once, even when its course spans many pages.
  const prepared = sheet.rows.map((row) => {
    const text = lineText(
      sheet,
      row,
      l.signatureLine !== false,
      cols.map((c) => c.key),
    )
    const cells = [
      text,
      ...cols.map((c) => (c.key === 'days' && isOnce(row) ? '' : String(row[c.key] ?? ''))),
    ].map((s, i) => wrap(s, sizes[i] - 5, l.font, l.size))
    return { row, cells, graph: schedule(sheet, row) }
  })
  for (const window of days) {
    const dates = window.map(calendar)
    const years = Array.from(new Set(dates.map((d) => d.year))).join(' / ')
    let remaining = room
    let bands: Band[] = []
    function finish() {
      pages.push({ days: window, dates, bands, years })
      bands = []
      remaining = room
    }
    for (const { row, cells, graph } of prepared) {
      const lines = markLines(graph, window, perLine)
      const textCount = Math.max(...cells.map((c) => c.length))
      const markCount = Math.max(...lines.map((c) => c.length))
      const textStep = Math.floor((room - 3) / line)
      const markStep = Math.floor((room - 2) / 5)
      for (let t = 0, m = 0; t < textCount || m < markCount; t += textStep, m += markStep) {
        const fragment = cells.map((c) => c.slice(t, t + textStep))
        if (!fragment[0].length) fragment[0] = [cells[0][0]]
        const marks = lines.map((c) => c.slice(m, m + markStep))
        const height = Math.max(
          l.height,
          Math.max(...fragment.map((c) => c.length)) * line + 3,
          Math.max(...marks.map((c) => c.length)) * 5 + 2,
        )
        if (height > remaining) finish()
        bands.push({ row, cells: fragment, height, marks })
        remaining -= height
      }
    }
    const blanks = sheet.rows.length ? (l.blankRows ?? 3) : Math.floor(room / l.height)
    for (let i = 0; i < blanks; i++) {
      if (remaining < l.height) finish()
      bands.push({ cells: sizes.map(() => []), height: l.height, marks: window.map(() => []) })
      remaining -= l.height
    }
    finish()
  }
  return {
    room,
    width,
    sizes,
    cols,
    count,
    dayWidth,
    line,
    head,
    headH,
    meta,
    metaH,
    titles,
    th,
    contact,
    footH,
    pages,
    perLine,
  }
}
export type Plan = ReturnType<typeof plan>
export function ink(color: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16))
  return r * 0.299 + g * 0.587 + b * 0.114 > 155 ? '#132439' : '#ffffff'
}
