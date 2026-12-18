import type { ReactNode } from 'react'
import { calendar, first, frequency, labels, planned, russian, type Sheet } from '../model'
import { rowsForDays, wrap } from '../pages'
import type { Form } from './types'
import type { Key } from './read'

function windows(sheet: Sheet, form: Form) {
  const count = form.xs.length - 2
  if (!form.printed.length) return rowsForDays(sheet, count)
  const earliest = sheet.rows.length ? Math.min(...sheet.rows.map((r) => first(sheet, r))) : first(sheet)
  const offset = form.printed.findIndex((c) => c.label === calendar(earliest).label)
  const start = earliest - offset
  if (offset < 0 || form.printed.some((c, i) => calendar(start + i).label !== c.label)) {
    throw Error(
      'Начало курса не совпадает с напечатанными датами ' +
        form.printed[0].label +
        ' по ' +
        form.printed.at(-1)!.label +
        '. Проверьте даты или выберите чистую сетку.',
    )
  }
  // Anchor the first window at the existing first column, including
  // unplanned days before the first prescription.
  return rowsForDays(sheet, count, start)
}
const keys: Key[] = ['patient', 'card', 'date', 'start', 'doctor']
export function render(sheet: Sheet, form: Form) {
  const { xs, ys, printed, fields, src } = form
  const missing: string[] = []
  const header = keys.map((k) => {
    const area = fields[k]
    const value =
      k === 'date' ? russian(sheet.date) : k === 'start' ? russian(sheet.start || sheet.date) : sheet[k]
    if (!area || wrap(value, area.w / 6, 'Arial', 9).length > 1) {
      missing.push(labels[k] + (area ? ' (не помещается)' : ''))
      return null
    }
    if (!value) return null
    return (
      <text key={k} x={area.x} y={area.y + 20}>
        {value}
      </text>
    )
  })
  const notice = missing.length ? 'Не будут напечатаны в шапке: ' + missing.join(', ') + '.' : ''
  const pages: ReactNode[] = []
  const width = xs[1] - xs[0] - 22
  const perLine = Math.min(...xs.slice(2).map((x, i) => Math.floor((x - xs[i + 1] - 8) / 22)))
  const entries = sheet.rows.map((row) => ({
    row,
    lines: wrap(
      [row.name, row.route, frequency(row.times), row.days + ' дн.'].filter(Boolean).join(' · '),
      width / 6,
      'Arial',
      9,
    ),
  }))
  for (const [windowIndex, days] of windows(sheet, form).entries()) {
    const dates = days.map((day, i) => {
      const left = xs[i + 1],
        right = xs[i + 2],
        x = (left + right) / 2,
        y = (ys[0] + ys[1]) / 2
      const { label, year } = calendar(day)
      const cell = printed[i]
      if (cell && !windowIndex) return null
      const narrow = right - left < 56
      return (
        <g key={i} textAnchor="middle" fontSize={narrow ? 15 : 17}>
          {cell && (
            <rect
              x={cell.box.x - 3}
              y={cell.box.y - 3}
              width={cell.box.w + 6}
              height={cell.box.h + 6}
              fill={cell.paper}
            />
          )}
          <text x={x} y={y - 3}>
            {label}
          </text>
          <text x={x} y={y + 14} fontSize="15">
            {year}
          </text>
        </g>
      )
    })
    let slot = 1
    let rows: ReactNode[] = []
    function finish() {
      pages.push(
        <div key={pages.length}>
          <img
            alt="Выровненный бланк"
            src={src}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
          />
          <svg
            viewBox="0 0 1782 1260"
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
            fontSize="19"
            fontFamily="Arial, sans-serif"
            fill="#101b2c"
          >
            {header}
            {dates}
            {rows}
          </svg>
        </div>,
      )
      slot = 1
      rows = []
    }
    for (const { row, lines } of entries) {
      const active = days.some((d) => planned(sheet, row, d))
      let offset = 0,
        marks = 0
      const count = active ? row.times : 0
      function capacity(index: number, spacing: number) {
        return Math.floor((ys[index + 1] - ys[index] - 6) / spacing)
      }
      // Keep an entry together if it fits on a fresh page. Long text and
      // multiple empty checkboxes use more paper rows, never smaller type.
      const fits = (from: number) => {
        let text = 0,
          checks = 0
        for (let j = from; j < ys.length - 1; j++) {
          text += capacity(j, 24)
          checks += capacity(j, 22) * perLine
        }
        return text >= lines.length && checks >= count
      }
      if (slot > 1 && !fits(slot) && fits(1)) finish()
      while (offset < lines.length || marks < count) {
        if (slot === ys.length - 1) finish()
        const y = (ys[slot] + ys[slot + 1]) / 2
        const fragment = lines.slice(offset, offset + capacity(slot, 24))
        const n = Math.min(count - marks, capacity(slot, 22) * perLine)
        const boxes: ReactNode[] = []
        for (let i = 0; i < days.length; i++)
          if (planned(sheet, row, days[i])) {
            for (let j = 0; j < n; j++) {
              const cols = Math.min(perLine, n - Math.floor(j / perLine) * perLine)
              const cx = (xs[i + 1] + xs[i + 2]) / 2 + ((j % perLine) - (cols - 1) / 2) * 22
              const cy = y + (Math.floor(j / perLine) - (Math.ceil(n / perLine) - 1) / 2) * 22
              boxes.push(
                <rect
                  key={i + '-' + j}
                  x={cx - 9}
                  y={cy - 9}
                  width="18"
                  height="18"
                  fill="none"
                  stroke="#192c46"
                  strokeWidth="1.5"
                />,
              )
            }
          }
        rows.push(
          <g key={slot}>
            {fragment.map((s, i) => (
              <text key={i} x={xs[0] + 11} y={y + 6 + (i - (fragment.length - 1) / 2) * 24}>
                {s}
              </text>
            ))}
            {boxes}
          </g>,
        )
        offset += fragment.length
        marks += n
        slot++
      }
    }
    finish()
  }
  return { notice, pages }
}
