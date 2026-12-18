import { template, uid, dayOf, first, frequency, russian, type Order, type Row, type Sheet } from './model'

// A civil day is always 1440 labelled minutes. Never convert these to local
// instants: a DST transition must not move the doctor's wall-clock times.
export const DAY = 1440
export const isoDay = (d: number) => new Date(d * 86400000).toISOString().slice(0, 10)
export const day = (at: number) => Math.floor(at / DAY)
export const time = (at: number) => new Date(at * 60000).toISOString().slice(11, 16)
export const stamp = (at: number) => russian(isoDay(day(at))) + ' ' + time(at)
export const minute = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3))
export const at = (date: string, clock: string) => dayOf(date) * DAY + minute(clock)
export function duration(n: number) {
  return (
    [Math.floor(n / 60) ? Math.floor(n / 60) + ' ч' : '', n % 60 ? (n % 60) + ' мин' : '']
      .filter(Boolean)
      .join(' ') || '0 мин'
  )
}
export function regime(o: Order, separate = false) {
  const r = o.regimen
  if (!r) return frequency(o.times!)
  switch (r.kind) {
    case 'prn':
      return [
        'По требованию' + (r.maximum ? ', до ' + r.maximum + ' раз в сутки' : ''),
        r.condition,
        r.minimum && 'Минимальный интервал: ' + r.minimum,
      ]
        .filter(Boolean)
        .join(' · ')
    case 'once':
      return 'Однократно в ' + r.clock
    case 'event':
      return 'Однократно · ' + r.event
    case 'fixed':
      return (separate ? '' : frequency(o.times!) + ' · ') + r.clocks.join(', ')
    case 'interval':
      return (
        (separate ? '' : frequency(o.times!) + ' · ') +
        'интервал ' +
        duration(DAY / o.times!) +
        ' · с ' +
        r.clock
      )
  }
}
export function summary(o: Order) {
  return [o.route, regime(o), isOnce(o) ? '' : o.days + ' дн.'].filter(Boolean).join(' · ')
}
export const isOnce = (o: Order) => o.regimen?.kind === 'once' || o.regimen?.kind === 'event'
export const isTimed = (o: Order) => ['once', 'interval', 'fixed'].includes(o.regimen?.kind ?? '')
export function cancellation(row: Row, signature = true) {
  return row.cancelled === undefined
    ? ''
    : 'Отменено с ' + stamp(row.cancelled) + (signature ? ' · Подпись ____________' : '')
}
export function lineText(sheet: Sheet, row: Row, signature: boolean, separate: string[] = []) {
  const parts = [row.name]
  if (!separate.includes('route')) parts.push(row.route)
  if (row.regimen || !separate.includes('times'))
    parts.push((row.edits ? 'Исходно: ' : '') + regime(row, separate.includes('times')))
  if (isOnce(row)) parts.push(russian(isoDay(first(sheet, row))))
  if (!isOnce(row) && !separate.includes('days')) parts.push(row.days + ' дн.')
  if (row.startTime) parts.push('Начало в ' + row.startTime)
  if (row.edits && Object.keys(row.edits).length) parts.push('Время изменено, см. сетку')
  parts.push(cancellation(row, signature))
  return parts.filter(Boolean).join(' · ')
}
export type Dose = { base: number; at: number; outside: boolean }
export type Mark = string // HH:mm for planned time, empty for a checkbox, ____ for writing actual time
export type Schedule = { start: number; end: number; events: Dose[]; cells: Map<number, Mark[]> }
export function schedule(sheet: Sheet, row: Row): Schedule {
  const begin = first(sheet, row)
  const r = row.regimen
  const midnight = begin * DAY
  const start =
    midnight + (row.startTime ? minute(row.startTime) : r?.kind === 'interval' ? minute(r.clock) : 0)
  const end = (begin + row.days) * DAY
  const cutoff = row.cancelled ?? Infinity
  const events: Dose[] = []
  const cells = new Map<number, Mark[]>()
  function add(base: number) {
    if (base < start || base >= end) return
    const offset = base - midnight
    const current = midnight + (row.edits?.[offset] ?? offset)
    if (current < start || current <= (events.at(-1)?.at ?? -Infinity))
      throw Error('Время до старта, совпадение или нарушение порядка приёмов.')
    if (current >= cutoff) return
    const outside = current >= end
    events.push({ base, at: current, outside })
    if (!outside) {
      const d = day(current)
      if (!cells.has(d)) cells.set(d, [])
      cells.get(d)!.push(time(current))
    }
  }
  if (r?.kind === 'interval') {
    const step = DAY / row.times!
    if (!Number.isInteger(step)) throw Error('Интервал не выражается целыми минутами. Задайте часы.')
    for (let t = midnight + minute(r.clock); t < end; t += step) add(t)
  } else if (r?.kind === 'fixed') {
    const clocks = r.clocks.map(minute).sort((a, b) => a - b)
    for (let t = midnight; t < end; t += DAY) for (const clock of clocks) add(t + clock)
  } else if (r?.kind === 'once') add(midnight + minute(r.clock))
  else {
    for (let d = begin; d < begin + row.days && d <= day(cutoff); d++) {
      cells.set(d, r?.kind === 'prn' ? ['____'] : Array(row.times ?? 1).fill(''))
    }
  }
  return { start, end, events, cells }
}
export function shift(sheet: Sheet, row: Row, index: number, to: number, tail: boolean) {
  const before = schedule(sheet, row)
  if (row.cancelled !== undefined || !before.events[index]) throw Error('Нельзя перенести этот приём.')
  const origin = first(sheet, row) * DAY
  const delta = to - before.events[index].at
  if (!Number.isInteger(delta) || to < before.start || to >= before.end)
    throw Error('Выберите время в пределах курса, не раньше старта.')
  const edits = { ...row.edits }
  for (let i = index; i < (tail ? before.events.length : index + 1); i++) {
    const e = before.events[i]
    edits[e.base - origin] = e.at + delta - origin
  }
  const next = { ...row, edits, start: isoDay(first(sheet, row)) }
  const after = schedule(sheet, next)
  return { next, before, after }
}
export function cancel(sheet: Sheet, row: Row, instant: number): Row {
  return { ...row, start: isoDay(first(sheet, row)), cancelled: instant }
}

export function replacement(row: Row, instant: number): Row {
  const order = template(row)
  const r = order.regimen
  if (r?.kind === 'interval' || r?.kind === 'once') r.clock = time(instant)
  return {
    ...order,
    id: uid(),
    start: isoDay(day(instant)),
    startTime: r?.kind === 'fixed' ? time(instant) : undefined,
  }
}

// Geometry is chosen by the layout. Every renderer uses the same planned cells.
export function markLines(plan: Schedule, days: number[], perLine: number) {
  return days.map((d) => {
    const marks = plan.cells.get(d) ?? []
    const n = marks[0] === '' ? Math.max(1, perLine) : 1
    return Array.from({ length: Math.ceil(marks.length / n) }, (_, i) => marks.slice(i * n, i * n + n))
  })
}
