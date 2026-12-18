import type { ReactNode } from 'react'
import { calendar, first, labels, russian, type Sheet } from '../model'
import { isTimed, lineText, markLines, schedule } from '../schedule'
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
export function render(sheet: Sheet, form: Form, signature = true) {
  const { xs, ys, printed, fields, src } = form
  const missing: string[] = []
  const identity: string[] = []
  const header = keys.map((k) => {
    const area = fields[k]
    const value =
      k === 'date' ? russian(sheet.date) : k === 'start' ? russian(sheet.start || sheet.date) : sheet[k]
    if (!area || wrap(value, area.w / 6, 'Arial', 9).length > 1) {
      if (k === 'patient' || k === 'card') identity.push(labels[k] + ': ' + (value || '____________'))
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
  const notice =
    (missing.length ? 'Не будут напечатаны в шапке: ' + missing.join(', ') + '.' : '') +
    (identity.length ? ' Недостающие поля пациента вынесены под бланк.' : '')
  // Scale image and overlay together. Keep identification outside the full
  // photograph, including any footer that could be printed below the grid.
  const footer = wrap(identity.join('     ·     '), 236, 'Arial', 10, true)
  if (footer.length > 2)
    throw Error('ФИО и номер карты не помещаются под бланком. Сократите запись перед печатью.')
  const percent = footer.length > 1 ? 91 : 94
  const pages: ReactNode[] = []
  const width = xs[1] - xs[0] - 22
  const narrow = Math.min(...xs.slice(2).map((x, i) => x - xs[i + 1]))
  const perLine = Math.floor((narrow - 8) / 22)
  const entries = sheet.rows.map((row, index) => ({
    index,
    graph: schedule(sheet, row),
    stacked: isTimed(row) && narrow < 68,
    lines: wrap(index + 1 + '. ' + lineText(sheet, row, signature), width / 6, 'Arial', 9),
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
        <div
          key={pages.length}
          style={{
            position: 'absolute',
            top: '1%',
            left: (100 - percent) / 2 + '%',
            width: percent + '%',
            height: percent + '%',
          }}
        >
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
    for (const { index, lines, graph, stacked } of entries) {
      const planned = markLines(graph, days, perLine)
      const count = Math.max(...planned.map((c) => c.length))
      let offset = 0,
        marks = 0
      const spacing = stacked ? 42 : 24
      function capacity(index: number, step: number) {
        return Math.floor((ys[index + 1] - ys[index] - 6) / step)
      }
      if (count && !ys.slice(1, -1).some((_, i) => capacity(i + 1, spacing) > 0)) {
        throw Error(
          'В этой сетке недостаточно места для часов и отметки. Выберите более крупную сетку или обычный бланк.',
        )
      }
      const fits = (from: number) => {
        let text = 0,
          checks = 0
        for (let j = from; j < ys.length - 1; j++) {
          text += capacity(j, 24)
          checks += capacity(j, spacing)
        }
        return text >= lines.length && checks >= count
      }
      if (slot > 1 && !fits(slot) && fits(1)) finish()
      while (offset < lines.length || marks < count) {
        if (slot === ys.length - 1) finish()
        const y = (ys[slot] + ys[slot + 1]) / 2
        const fragment = lines.slice(offset, offset + capacity(slot, 24))
        const n = Math.min(count - marks, capacity(slot, spacing))
        const boxes: ReactNode[] = []
        planned.forEach((cell, i) => {
          const center = (xs[i + 1] + xs[i + 2]) / 2
          const items = cell.slice(marks, marks + n)
          items.forEach((line, j) => {
            const cy = y + (j - (items.length - 1) / 2) * spacing
            line.forEach((label, k) => {
              const cx = center + (k - (line.length - 1) / 2) * 22
              const key = [i, j, k].join('-')
              if (label === '____') {
                const half = (xs[i + 2] - xs[i + 1]) / 2 - 6
                boxes.push(
                  <line
                    key={key}
                    x1={cx - half}
                    x2={cx + half}
                    y1={cy + 8}
                    y2={cy + 8}
                    stroke="#192c46"
                    strokeWidth="1.5"
                  />,
                )
                return
              }
              boxes.push(
                <g key={key}>
                  {label && (
                    <text
                      x={cx - (stacked ? 0 : 11)}
                      y={cy + (stacked ? -3 : 5)}
                      fontSize="16"
                      textAnchor="middle"
                    >
                      {label}
                    </text>
                  )}
                  <rect
                    x={cx - 9 + (label && !stacked ? 22 : 0)}
                    y={cy - 9 + (label && stacked ? 10 : 0)}
                    width="18"
                    height="18"
                    fill="none"
                    stroke="#192c46"
                    strokeWidth="1.5"
                  />
                </g>,
              )
            })
          })
        })
        rows.push(
          <g key={slot}>
            {(fragment.length ? fragment : n ? [index + 1 + '. Продолжение'] : []).map((s, i) => (
              <text key={i} x={xs[0] + 11} y={y + 6 + (i - (Math.max(1, fragment.length) - 1) / 2) * 24}>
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
  return {
    notice,
    pages: pages.map((page, i) => (
      <div key={i}>
        {page}
        <div className="photo-identity">
          <span>{footer.join('\n')}</span>
          <span>
            Стр. {i + 1} / {pages.length}
          </span>
        </div>
      </div>
    )),
  }
}
